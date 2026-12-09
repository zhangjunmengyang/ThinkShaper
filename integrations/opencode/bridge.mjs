import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { basename, join, relative, resolve, isAbsolute, sep } from 'node:path'
import { open, realpath } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Type } from 'typebox'
import { handleCanvasMcp } from '../../server/agent/local-agents.mjs'
import { knowledgeTools } from '../../server/agent/canvas-tools.mjs'
import { modelHeaders, formats } from '../../server/agent/model-config.mjs'

// Only this Node service sees the real provider credentials. No arbitrary proxy targets.
async function gateway(req, res, model, path) {
  const [pathname] = path.split('?')
  const google = model.api === 'google-generative-ai'
  const expected = formats[model.api][1]
  if (
    req.method !== 'POST' ||
    (google
      ? ![':streamGenerateContent', ':generateContent'].includes(
          pathname.slice(('/models/' + model.id).length),
        ) || !pathname.startsWith('/models/' + model.id + ':')
      : pathname !== expected)
  )
    return res.writeHead(404).end()
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  const url =
    model.base + pathname + (google && pathname.endsWith(':streamGenerateContent') ? '?alt=sse' : '')
  const result = await fetch(url, {
    method: 'POST',
    body: req,
    duplex: 'half',
    headers: modelHeaders(model),
    redirect: 'error',
    signal: controller.signal,
  })
  res.writeHead(result.status, {
    'content-type': result.headers.get('content-type') || 'application/json',
  })
  if (result.body) await pipeline(Readable.fromWeb(result.body), res)
  else res.end()
}

export async function artifactFile(cwd, path) {
  const root = await realpath(cwd)
  const file = await realpath(resolve(root, path))
  const rel = relative(root, file)
  if (
    rel === '..' ||
    rel.startsWith('..' + sep) ||
    isAbsolute(rel) ||
    !/\.(png|jpe?g|webp|gif|avif|mp4|m4v|webm|mov|pdf|txt|md|csv|zip|docx|pptx|xlsx)$/i.test(file)
  )
    throw Error('只能添加本次工作目录中的图片、视频或文档')
  const handle = await open(file, 'r')
  try {
    const info = await handle.stat()
    if (!info.isFile() || !info.size || info.size > 32 * 1024 * 1024)
      throw Error('附件须为非空文件，最大 32 MB。可先压缩或拆分。')
    return { name: basename(file), bytes: await handle.readFile() }
  } finally {
    await handle.close()
  }
}

export async function createBridge({ cwd, model, library, workspace, attach }) {
  const prefix = '/' + randomUUID()
  const tools = [
    ...knowledgeTools(workspace, library),
    {
      name: 'canvas_attach',
      description:
        '将工作目录中已生成的图片、MP4 或文档作为真实附件放到画布上。path 是相对路径，单个文件最大 32 MB。',
      parameters: Type.Object({ path: Type.String() }, { additionalProperties: false }),
      async execute(_id, { path }) {
        const result = await attach(await artifactFile(cwd, path))
        return { content: [{ type: 'text', text: JSON.stringify(result) }] }
      },
    },
  ]
  const bridge = createServer((req, res) => {
    if (req.headers.origin || !req.url.startsWith(prefix + '/')) return res.writeHead(404).end()
    const path = req.url.slice(prefix.length)
    const task =
      path === '/mcp' ? handleCanvasMcp(req, res, workspace, tools) : gateway(req, res, model, path)
    task.catch(() => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
  })
  await new Promise((ready, reject) => bridge.once('error', reject).listen(0, '127.0.0.1', ready))
  const url = 'http://127.0.0.1:' + bridge.address().port + prefix
  const baseURL = url + (model.api === 'anthropic-messages' ? '/v1' : '')
  return {
    provider: {
      name: 'ThinkShaper',
      npm: formats[model.api][0],
      options: { apiKey: 'local-bridge', baseURL },
      models: {
        [model.id]: {
          name: model.name,
          tool_call: true,
          limit: { context: model.contextWindow || 65536, output: model.maxTokens || 8192 },
        },
      },
    },
    mcp: { type: 'remote', url: url + '/mcp', oauth: false, timeout: 31 * 60 * 1000 },
    close() {
      bridge.close()
      bridge.closeAllConnections()
    },
  }
}
