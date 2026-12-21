#!/usr/bin/env node
// Install the prebuilt skill without touching the target project's dependencies.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { skillRoot, codexDir, payload, verify, version } from './paths.mjs'
import { check } from '../core/document.mjs'
import { defaultFile } from './paths.mjs'

function same(a, b) {
  const entries = fs.readdirSync(a, { recursive: true, withFileTypes: true })
  return entries.every((e) => {
    if (e.isDirectory() || e.name === '.DS_Store') return true
    const f = path.join(e.parentPath, e.name)
    const other = path.join(b, path.relative(a, f))
    return (
      e.isFile() &&
      fs.existsSync(other) &&
      fs.lstatSync(other).isFile() &&
      fs.readFileSync(f).equals(fs.readFileSync(other))
    )
  })
}

function install(home, upgrade) {
  const skills = path.join(home, 'skills'),
    dest = path.join(skills, 'thinkshaper')
  verify(skillRoot)
  fs.mkdirSync(skills, { recursive: true })
  let backup
  const stat = fs.lstatSync(dest, { throwIfNoEntry: false })
  if (stat) {
    const existing = fs.realpathSync(dest)
    if (existing === fs.realpathSync(skillRoot) || same(skillRoot, existing)) {
      verify(existing)
      return { status: 'reused', installed: dest }
    }
    check(!stat.isSymbolicLink(), '安装位置是开发链接，请从原始仓库更新 ' + dest)
    check(upgrade, '已安装不同的版本，未做覆盖。需要升级时使用 --upgrade，原版本会备份。')
    check(
      stat.isDirectory() &&
        /^name:\s*thinkshaper\s*$/m.test(fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8')),
      '安装目录已有其他内容',
    )
    backup = path.join(home, 'backups', 'thinkshaper-' + Date.now())
    fs.mkdirSync(path.dirname(backup), { recursive: true })
  }
  const tmp = fs.mkdtempSync(path.join(home, '.thinkshaper-stage-'))
  try {
    for (const part of payload)
      fs.cpSync(path.join(skillRoot, part), path.join(tmp, part), {
        recursive: true,
        filter: (f) => {
          check(!fs.lstatSync(f).isSymbolicLink(), '安装包不能包含符号链接')
          return path.basename(f) !== '.DS_Store'
        },
      })
    verify(tmp)
    if (backup) fs.renameSync(dest, backup)
    try {
      fs.renameSync(tmp, dest)
    } catch (error) {
      if (backup && !fs.existsSync(dest)) fs.renameSync(backup, dest)
      throw error
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  return { status: backup ? 'upgraded' : 'installed', installed: dest, backup }
}

try {
  const { values: o } = parseArgs({
    options: {
      project: { type: 'string' },
      file: { type: 'string' },
      session: { type: 'string' },
      title: { type: 'string' },
      open: { type: 'boolean' },
      upgrade: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (o.help) {
    console.log(
      'node scripts/install.mjs [--project ABSOLUTE_PROJECT_PATH [--file NAME.thinkshaper] [--open]] [--upgrade]',
    )
  } else {
    check(
      (!o.open && !o.file) || o.project,
      '请用 --project 指定用户的目标项目，避免在安装目录创建画布',
    )
    let file
    if (o.project) {
      check(path.isAbsolute(o.project), '--project 需要绝对路径')
      const root = fs.realpathSync(o.project)
      check(fs.statSync(root).isDirectory(), '目标项目必须是目录')
      file = o.file ? path.resolve(root, o.file) : defaultFile(root)
      check(
        path.dirname(file) === root && file.endsWith('.thinkshaper'),
        '请选择项目根目录下的 .thinkshaper 文件',
      )
      check(
        !root.startsWith(fs.realpathSync(skillRoot) + path.sep) &&
          root !== fs.realpathSync(skillRoot),
        '请选择实际项目，不能在 Skill 中创建画布',
      )
    }
    const result = install(codexDir(), o.upgrade)
    const cli = path.join(result.installed, 'scripts', 'thinkshaper.mjs')
    const { run } = await import(pathToFileURL(cli).href)
    const opts = { file, title: o.title, session: o.session }
    const locations = file ? await run('doctor', opts) : undefined
    const opened = o.open ? await run('open', opts) : undefined
    const panel = opened && {
      url: opened.url,
      reused: opened.reused,
      connected: opened.panelConnected,
    }
    console.log(
      JSON.stringify({
        ...result,
        version: version(),
        cli,
        locations: opened?.locations || locations,
        panel,
      }),
    )
  }
} catch (e) {
  console.error(JSON.stringify({ error: e.message }))
  process.exitCode = 1
}
