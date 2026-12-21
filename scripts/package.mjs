import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'
import { blank } from '../src/core/document.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.dirname(here)
const release = path.join(root, 'release')
const source = path.join(root, 'plugins/thinkshaper/skills/thinkshaper')
const copy = (from, to) =>
  fs.cpSync(from, to, { recursive: true, filter: (f) => path.basename(f) !== '.DS_Store' })
fs.mkdirSync(release, { recursive: true })
const temp = fs.mkdtempSync(path.join(release, '.pack-'))
function zip(dir, folder, target) {
  const entries = {}
  for (const relative of fs.readdirSync(dir, { recursive: true })) {
    const f = path.join(dir, relative)
    if (fs.statSync(f).isFile() && path.basename(f) !== '.DS_Store')
      entries[folder + '/' + relative.split(path.sep).join('/')] = fs.readFileSync(f)
  }
  const bytes = zipSync(entries, { level: 9 })
  fs.writeFileSync(path.join(temp, target + '.zip'), bytes)
  console.log(target + '.zip', Math.round(bytes.length / 1024), 'KiB')
}
try {
  zip(source, 'thinkshaper', 'thinkshaper-skill')
  const editor = path.join(temp, 'thinkshaper-orca')
  copy(path.join(source, 'web'), path.join(editor, 'editor'))
  // The native buffer has no file access. Leave the lazy PDF renderer out.
  for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs'])
    fs.rmSync(path.join(editor, 'editor', file), { force: true })
  copy(path.join(source, 'LICENSE'), path.join(editor, 'LICENSE'))
  copy(path.join(root, 'hosts/orca/orca-plugin.json'), path.join(editor, 'orca-plugin.json'))
  fs.writeFileSync(
    path.join(editor, 'empty.thinkshaper'),
    JSON.stringify(blank('新项目'), null, 2) + '\n',
  )
  zip(editor, 'thinkshaper-orca', 'thinkshaper-orca')
  const demo = path.join(temp, 'thinkshaper-example')
  copy(path.join(root, 'examples'), demo)
  copy(path.join(root, 'LICENSE'), path.join(demo, 'LICENSE'))
  zip(demo, 'thinkshaper-example', 'thinkshaper-example')
  if (process.platform === 'darwin') {
    const app = path.join(temp, 'ThinkShaper File.app'),
      contents = path.join(app, 'Contents')
    fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true })
    for (const f of [
      'web',
      'scripts',
      'LICENSE',
      'package.json',
      'schema.json',
      'SKILL.md',
      'README.md',
      'INSTALL.md',
      'agents',
    ])
      copy(path.join(source, f), path.join(contents, 'Resources', f))
    copy(path.join(root, 'hosts/mac/Info.plist'), path.join(contents, 'Info.plist'))
    const icon = path.join(root, 'hosts/mac/ThinkShaper.icns')
    if (fs.existsSync(icon)) {
      copy(icon, path.join(contents, 'Resources/ThinkShaper.icns'))
      execFileSync('plutil', [
        '-insert',
        'CFBundleIconFile',
        '-string',
        'ThinkShaper.icns',
        path.join(contents, 'Info.plist'),
      ])
    }
    execFileSync(
      'xcrun',
      [
        'swiftc',
        '-O',
        path.join(root, 'hosts/mac/main.swift'),
        '-o',
        path.join(contents, 'MacOS', 'ThinkShaperFile'),
      ],
      { stdio: 'inherit' },
    )
    execFileSync('codesign', ['--force', '--sign', '-', app], { stdio: 'inherit' })
    execFileSync('codesign', ['--verify', '--strict', app])
    execFileSync('ditto', [
      '-c',
      '-k',
      '--keepParent',
      app,
      path.join(temp, 'thinkshaper-' + process.arch + '-mac.zip'),
    ])
  }
  for (const file of fs.readdirSync(temp)) {
    const dest = path.join(release, file)
    if (file.endsWith('.zip') || file.endsWith('.app') || file === 'thinkshaper-orca') {
      if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true })
      fs.renameSync(path.join(temp, file), dest)
    }
  }
  console.log(release)
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}
