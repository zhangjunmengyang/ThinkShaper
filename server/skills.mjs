import {
  readdir,
  readFile,
  mkdir,
  writeFile,
  rename,
  mkdtemp,
  rm,
  realpath,
  stat,
} from 'node:fs/promises'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const professionalRoot = fileURLToPath(
  new URL('../vendor/aiopc-skills/packages/', import.meta.url),
)
const catalog = JSON.parse(
  await readFile(
    new URL('../vendor/aiopc-skills/catalog.json', import.meta.url),
    'utf8',
  ),
)
const professionals = new Map(
  catalog.skills.map(({ name, title, description }) => [
    name,
    { name, title, description, builtin: true, group: 'professional' },
  ]),
)
const packaged = fileURLToPath(new URL('../skills/', import.meta.url))
const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const validPath = (p) =>
  typeof p === 'string' &&
  p.length < 240 &&
  p
    .split('/')
    .every((s) => s && !s.startsWith('.') && !/[\\:\u0000-\u001f]/.test(s))

const markdown = (p) => validPath(p) && p.endsWith('.md')

function describe(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  if (!match) throw Error('SKILL.md 缺少名称和描述')
  const meta = parse(match[1])
  if (
    typeof meta?.name !== 'string' ||
    !validName.test(meta.name) ||
    meta.name.length > 64 ||
    typeof meta.description !== 'string' ||
    !meta.description.trim() ||
    meta.description.length > 1024
  )
    throw Error('技能需要小写英文标识 name 和简短的 description')
  const body = text.slice(match[0].length).trim()
  if (!body) throw Error('技能缺少使用说明')
  const title = body.match(/^#\s+(.+)$/m)?.[1] || meta.name
  return { name: meta.name, description: meta.description.trim(), title, body }
}
export function skillLibrary(config) {
  const userRoot = join(config, 'skills')
  async function list() {
    const rows = new Map(professionals)
    for (const dir of [packaged, userRoot]) {
      const dirs = await readdir(dir, { withFileTypes: true }).catch((e) => {
        if (e.code === 'ENOENT') return []
        throw e
      })
      for (const item of dirs) {
        if (
          !item.isDirectory() ||
          !validName.test(item.name) ||
          rows.has(item.name)
        )
          continue
        const root = join(dir, item.name)
        try {
          const { body, ...info } = describe(await read(root, 'SKILL.md'))
          if (info.name === item.name)
            rows.set(item.name, {
              ...info,
              builtin: dir === packaged,
              group: dir === packaged ? 'canvas' : 'custom',
            })
        } catch {
          /* Ignore incomplete folders added outside the application. */
        }
      }
    }
    return [...rows.values()]
  }
  async function read(root, file, professional = false) {
    if (!(professional ? validPath(file) : markdown(file)))
      throw Error('无效的技能文件路径')
    const target = await realpath(join(root, file))
    if (
      !target.startsWith((await realpath(root)) + sep) ||
      (await stat(target)).size > (professional ? 1024 : 128) * 1024
    )
      throw Error('技能文件无效或过大')
    return readFile(target, 'utf8')
  }
  async function get(name, file = 'SKILL.md') {
    file = file.replace(/^(?:\.\/)+/, '') || './'
    const item = (await list()).find((s) => s.name === name)
    if (!item) throw Error('找不到这个技能')
    const professional = item.group === 'professional'
    const root = join(
      professional ? professionalRoot : item.builtin ? packaged : userRoot,
      name,
    )
    if (file === './' || file.endsWith('/')) {
      const folder = file === './' ? '' : file.slice(0, -1)
      if (folder && !validPath(folder)) throw Error('无效的技能目录')
      const base = await realpath(root)
      const dir = await realpath(join(root, folder))
      if (dir !== base && !dir.startsWith(base + sep))
        throw Error('无效的技能目录')
      const entries = (await readdir(dir, { withFileTypes: true }))
        .filter(
          (e) => !e.name.startsWith('.') && (e.isDirectory() || e.isFile()),
        )
        .sort((a, b) => a.name.localeCompare(b.name, 'zh'))
      return entries
        .map((e) => e.name + (e.isDirectory() ? '/' : ''))
        .join('\n')
    }
    const text = await read(root, file, professional)
    return file === 'SKILL.md' ? describe(text).body : text
  }
  async function install(files) {
    if (
      !files ||
      !Object.hasOwn(files, 'SKILL.md') ||
      !Object.entries(files).every(
        ([k, v]) =>
          markdown(k) &&
          typeof v === 'string' &&
          Buffer.byteLength(v) <= 128 * 1024,
      )
    )
      throw Error('请选择含 SKILL.md 的 Markdown 技能包')
    const { name } = describe(files['SKILL.md'])
    if ((await list()).some((row) => row.name === name))
      throw Error('已存在同名技能')
    await mkdir(userRoot, { recursive: true, mode: 0o700 })
    const staging = await mkdtemp(join(userRoot, '.import-'))
    try {
      for (const [path, body] of Object.entries(files)) {
        const parts = path.split('/')
        await mkdir(join(staging, ...parts.slice(0, -1)), { recursive: true })
        await writeFile(join(staging, path), body, { mode: 0o600 })
      }
      await rename(staging, join(userRoot, name))
      return { name }
    } finally {
      await rm(staging, { recursive: true, force: true })
    }
  }
  return { list, get, install }
}
