import { build } from 'vite'
import { rolldown } from 'rolldown'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const here = path.dirname(fileURLToPath(import.meta.url))
const outDir = path.resolve(here, '../plugins/thinkshaper/skills/thinkshaper/web')
await build({
  configFile: false,
  root: path.resolve(here, '../src/editor'),
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir,
    emptyOutDir: true,
    license: true,
    lib: {
      entry: path.join(here, '../src/editor/app/main.tsx'),
      name: 'ThinkShaper',
      formats: ['iife'],
      fileName: () => 'app.js',
      cssFileName: 'app',
    },
  },
})
fs.renameSync(path.join(outDir, '.vite/license.md'), path.join(outDir, 'THIRD-PARTY-LICENSES.md'))
fs.rmdirSync(path.join(outDir, '.vite'))
fs.copyFileSync(path.join(here, '../public/icon.svg'), path.join(outDir, 'icon.svg'))
fs.copyFileSync(path.join(here, '../src/editor/index.html'), path.join(outDir, 'index.html'))
fs.copyFileSync(path.join(here, '../LICENSE'), path.join(outDir, '../LICENSE'))

// The four entry points share ESM chunks. Keep them in one directory so
// import.meta.url resolves workers, the web root and the install manifest.
const scripts = path.resolve(outDir, '../scripts')
fs.rmSync(scripts, { recursive: true, force: true })
const cli = await rolldown({
  input: Object.fromEntries(
    ['thinkshaper', 'server', 'install', 'formats-worker'].map((name) => [
      name,
      path.resolve(here, '../src/cli/' + name + '.mjs'),
    ]),
  ),
  platform: 'node',
  external: ['./formats.cjs'],
  preserveEntrySignatures: 'strict',
})
try {
  await cli.write({
    dir: scripts,
    format: 'esm',
    entryFileNames: '[name].mjs',
    chunkFileNames: 'shared-[hash].mjs',
    minify: true,
  })
} finally {
  await cli.close()
}
for (const cmd of ['install', 'thinkshaper']) fs.chmodSync(path.join(scripts, cmd + '.mjs'), 0o755)

// The desktop host and portable skill load this optional adapter in a worker.
// Keep XML/ZIP/plist code out of both the browser and the normal CLI startup.
await build({
  configFile: false,
  root: path.resolve(here, '../src/editor'),
  publicDir: false,
  build: {
    outDir: path.resolve(outDir, '../scripts'),
    emptyOutDir: false,
    target: 'node22',
    license: true,
    minify: true,
    lib: {
      entry: path.join(here, '../src/formats/convert.mjs'),
      formats: ['cjs'],
      fileName: () => 'formats.cjs',
    },
    rollupOptions: {
      external: [
        'node:zlib',
        'node:crypto',
        'fs',
        'node:fs',
        'stream',
        'node:stream',
        'buffer',
        'node:buffer',
        'util',
        'node:util',
      ],
    },
  },
})
const license = path.resolve(outDir, '../scripts/.vite/license.md')
fs.appendFileSync(
  path.join(outDir, 'THIRD-PARTY-LICENSES.md'),
  '\n' + fs.readFileSync(license, 'utf8'),
)
fs.rmSync(license)
fs.rmdirSync(path.dirname(license))

const pdf = path.join(here, '../node_modules/pdfjs-dist')
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs'])
  fs.copyFileSync(path.join(pdf, 'build', f), path.join(outDir, f))
fs.appendFileSync(
  path.join(outDir, 'THIRD-PARTY-LICENSES.md'),
  '\n## pdfjs-dist\n' + fs.readFileSync(path.join(pdf, 'LICENSE'), 'utf8'),
)

// Third-party license files may ship with mixed line endings.
const notices = path.join(outDir, 'THIRD-PARTY-LICENSES.md')
fs.writeFileSync(notices, fs.readFileSync(notices, 'utf8').replace(/\r\n/g, '\n'))
