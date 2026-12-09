// A2K submits image chat to this loopback adapter. Provider credentials remain in Node.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { resolveVisionModel, modelHeaders, formats } from './agent/model-config.mjs'

function inputParts(payload) {
  const content = payload.messages[0].content
  return content.map((part) => {
    if (part.type === 'text' && typeof part.text === 'string') return { text: part.text }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-zA-Z0-9+/=]+)$/.exec(
      part.image_url?.url || '',
    )
    if (!match) throw Error('Unsupported frame')
    return { mimeType: match[1], data: match[2], url: part.image_url.url }
  })
}

function visionRequest(model, payload) {
  const parts = inputParts(payload)
  const limit =
    Number.isSafeInteger(payload.max_tokens) && payload.max_tokens > 0 ? payload.max_tokens : 1800
  const maxTokens = Math.min(limit, model.maxTokens || limit)
  const path = formats[model.api][1]
  const id = model.id
  switch (model.api) {
    case 'google-generative-ai': {
      const images = parts.map(({ text, mimeType, data }) =>
        text !== undefined ? { text } : { inlineData: { mimeType, data } },
      )
      return {
        path: path + encodeURIComponent(id) + ':generateContent',
        body: {
          contents: [{ role: 'user', parts: images }],
          generationConfig: { maxOutputTokens: maxTokens },
        },
      }
    }
    case 'anthropic-messages': {
      const content = parts.map(({ text, mimeType, data }) =>
        text !== undefined
          ? { type: 'text', text }
          : { type: 'image', source: { type: 'base64', media_type: mimeType, data } },
      )
      return { path, body: { model: id, max_tokens: maxTokens, messages: [{ role: 'user', content }] } }
    }
    case 'openai-responses': {
      const content = parts.map(({ text, url }) =>
        text !== undefined ? { type: 'input_text', text } : { type: 'input_image', image_url: url },
      )
      return {
        path,
        body: {
          model: id,
          max_output_tokens: maxTokens,
          store: false,
          input: [{ role: 'user', content }],
        },
      }
    }
    case 'openai-completions': {
      const content = parts.map(({ text, url }) =>
        text !== undefined ? { type: 'text', text } : { type: 'image_url', image_url: { url } },
      )
      return { path, body: { model: id, max_tokens: maxTokens, messages: [{ role: 'user', content }] } }
    }
    default:
      throw Error('unsupported model')
  }
}

function responseText(api, reply) {
  switch (api) {
    case 'google-generative-ai':
      return reply.candidates?.[0]?.content?.parts
        ?.filter((p) => !p.thought)
        .map((p) => p.text)
        .join('')
    case 'anthropic-messages':
      return reply.content
        ?.filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('')
    case 'openai-responses':
      return reply.output
        ?.filter((p) => p.type === 'message')
        .flatMap((p) => p.content)
        .filter((p) => p.type === 'output_text')
        .map((p) => p.text)
        .join('')
    case 'openai-completions':
      return reply.choices?.[0]?.message?.content
  }
}

export async function openVisionBridge(dir, readBytes, signal) {
  const chosen = await resolveVisionModel(dir)
  const { model } = chosen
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
    const client = new AbortController()
    res.once('close', () => client.abort())
    try {
      const payload = JSON.parse(await readBytes(req, 32 * 1024 * 1024))
      const { path, body } = visionRequest(model, payload)
      const result = await fetch(model.base + path, {
        method: 'POST',
        headers: modelHeaders(model),
        body: JSON.stringify(body),
        redirect: 'error',
        signal: signal ? AbortSignal.any([client.signal, signal]) : client.signal,
      })
      if (!result.ok) {
        await result.body?.cancel()
        throw Error('Vision request failed')
      }
      const text = responseText(model.api, await result.json())
      if (typeof text !== 'string' || !text.trim()) throw Error('Empty result')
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
