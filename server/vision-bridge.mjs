// A2K speaks OpenAI image chat. Pi owns credentials and the native wire format
// of the configured model (including Anthropic-compatible MaaS gateways).
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { loadModels } from '../integrations/pi/model-config.mjs'

export async function openVisionBridge(dir, readBytes, signal) {
  const { runtime, models } = await loadModels(dir)
  const chosen = models.find((x) => x.model.input?.includes('image'))
  if (!chosen)
    throw Error(
      '请在 knowledge.json 配置视觉模型，或先添加支持图片的画布模型。',
    )
  const token = randomUUID()
  const server = createServer(async (req, res) => {
    if (
      req.method !== 'POST' ||
      req.url !== '/v1/chat/completions' ||
      req.headers.authorization !== 'Bearer ' + token
    ) {
      res.writeHead(403).end()
      return
    }
    try {
      const payload = JSON.parse(
        (await readBytes(req, 32 * 1024 * 1024)).toString(),
      )
      const content = payload.messages[0].content.map((part) => {
        if (part.type === 'text') return { type: 'text', text: part.text }
        const image = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s.exec(
          part.image_url?.url || '',
        )
        if (!image) throw Error('Unsupported frame')
        return { type: 'image', mimeType: image[1], data: image[2] }
      })
      const answer = await runtime.completeSimple(
        chosen.model,
        {
          messages: [{ role: 'user', content, timestamp: Date.now() }],
        },
        { signal, maxTokens: payload.max_tokens || 1800 },
      )
      if (answer.stopReason === 'error' || answer.stopReason === 'aborted')
        throw Error('模型未生成结果')
      const text = answer.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('')
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ choices: [{ message: { content: text } }] }))
    } catch {
      if (!res.destroyed) res.writeHead(502).end('视觉模型调用失败')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/v1',
    model: chosen.id,
    token,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}
