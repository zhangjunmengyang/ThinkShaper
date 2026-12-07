import { hasVisionModel } from '../integrations/pi/model-config.mjs'
import { openVisionBridge } from './vision-bridge.mjs'
import { spawn } from 'node:child_process'
import {
  copyFile,
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const root = fileURLToPath(new URL('../', import.meta.url))
const maximum = 32 * 1024 * 1024
export async function requestBytes(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw Error('请求超过大小上限')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  )
function worker(python, args, options, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const child = spawn(python, args, {
      ...options,
      detached: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let detail = '',
      timedOut = false
    child.stderr.on('data', (chunk) => {
      detail = (detail + chunk.toString()).slice(-2048)
    })
    const stop = () => {
      if (child.pid)
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {
          /* Already exited. */
        }
    }
    const timer = setTimeout(
      () => {
        timedOut = true
        stop()
      },
      30 * 60 * 1000,
    )
    signal.addEventListener('abort', stop, { once: true })
    const clean = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
    }
    child.once('error', (err) => {
      clean()
      reject(err)
    })
    child.once('close', (code) => {
      clean()
      if (code === 0) return resolve()
      const hint = detail
        .split('\n')
        .findLast(
          (line) =>
            line.startsWith('请') ||
            line.startsWith('没有') ||
            line.startsWith('本机') ||
            line.startsWith('媒体文件'),
        )
      reject(
        Error(
          timedOut
            ? '资料处理超时'
            : hint || '资料处理失败，请检查文件和识别模型配置。',
        ),
      )
    })
  })
}

export function knowledgeService(dir) {
  const runtime = join(dir, 'runtime')
  let working = false
  async function settings() {
    const file = await readFile(join(dir, 'knowledge.json'), 'utf8')
      .then(JSON.parse)
      .catch((e) => {
        if (e.code === 'ENOENT') return {}
        throw Error('knowledge.json 配置无效')
      })
    const env = { ...process.env }
    for (const key of [
      'A2K_ASR_URL',
      'A2K_ASR_MODEL',
      'A2K_ASR_KEY',
      'A2K_VISION_URL',
      'A2K_VISION_MODEL',
      'A2K_VISION_KEY',
      'A2K_VISION_MODE',
      'A2K_OCR_LANG',
    ]) {
      if (!env[key] && typeof file[key] === 'string') env[key] = file[key]
    }
    for (const role of ['ASR', 'VISION']) {
      if (
        Boolean(env['A2K_' + role + '_URL']) !==
        Boolean(env['A2K_' + role + '_MODEL'])
      )
        throw Error(role + ' 的 URL 与 MODEL 需要一起配置')
    }
    return env
  }
  async function status() {
    const env = await settings()
    return {
      installed: await exists(join(runtime, 'bin/python')),
      asr: env.A2K_ASR_URL ? 'service' : 'local',
      compile: Boolean(env.A2K_VISION_URL) || (await hasVisionModel(dir)),
      speechReady:
        Boolean(env.A2K_ASR_URL) ||
        (await exists(
          join(
            env.THINKSHAPER_WHISPER || join(runtime, 'whisper-tiny'),
            'model.bin',
          ),
        )),
      busy: working,
    }
  }
  async function processFile(req, res, search) {
    if (working) throw Error('已有资料正在处理，请稍后重试。')
    const kind = search.get('kind'),
      mode = search.get('mode') || 'extract'
    if (
      !['audio', 'image', 'video'].includes(kind) ||
      !['compile', 'extract'].includes(mode) ||
      (mode === 'compile' && kind !== 'video')
    )
      throw Error('不支持的资料类型')
    const env = await settings()
    const python = join(runtime, 'bin/python')
    if (!(await exists(python)))
      throw Error('资料处理环境未安装，请运行 npm run setup:knowledge。')
    if (working) throw Error('已有资料正在处理，请稍后重试。')
    working = true
    const controller = new AbortController()
    const abort = () => controller.abort()
    res.once('close', abort)
    let work, bridge
    try {
      const input = await requestBytes(req, maximum)
      if (!input.length) throw Error('原件为空')
      work = await mkdtemp(join(tmpdir(), 'thinkshaper-a2k-'))
      await writeFile(join(work, 'source'), input, { mode: 0o600 })
      if (mode === 'compile' && !env.A2K_VISION_URL) {
        bridge = await openVisionBridge(dir, requestBytes, controller.signal)
        Object.assign(env, {
          A2K_VISION_URL: bridge.url,
          A2K_VISION_MODEL: bridge.model,
          A2K_VISION_KEY: bridge.token,
          A2K_VISION_MODE: 'images',
        })
      }
      await worker(
        python,
        [join(root, 'server/knowledge/worker.py'), kind, mode],
        {
          cwd: work,
          env: {
            ...env,
            PYTHONNOUSERSITE: '1',
            PYTHONDONTWRITEBYTECODE: '1',
            PYTHONPATH: join(root, 'vendor/anything2knowledge/src'),
            PATH: [env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
              .filter(Boolean)
              .join(delimiter),
            THINKSHAPER_OCR: join(runtime, 'ocr'),
            THINKSHAPER_WHISPER:
              env.THINKSHAPER_WHISPER || join(runtime, 'whisper-tiny'),
            THINKSHAPER_TITLE: (search.get('title') || '视频笔记').slice(
              0,
              180,
            ),
          },
        },
        controller.signal,
      )
      controller.signal.throwIfAborted()
      const content = join(work, 'content.md')
      if ((await stat(content)).size > 2 * 1024 * 1024)
        throw Error('结果过长，请分段处理原件。')
      const text = await readFile(content, 'utf8')
      if (mode !== 'compile') return { text }
      const id = randomUUID(),
        bundles = join(dir, 'knowledge')
      await mkdir(bundles, { recursive: true, mode: 0o700 })
      const temporary = join(bundles, '.' + id + '.zip')
      try {
        await copyFile(join(work, 'knowledge.zip'), temporary)
        await rename(temporary, join(bundles, id + '.zip'))
      } finally {
        await rm(temporary, { force: true })
      }
      return { text, bundle: id }
    } finally {
      controller.abort()
      bridge?.close()
      working = false
      res.off('close', abort)
      if (work) await rm(work, { recursive: true, force: true })
    }
  }
  return { status, processFile }
}
