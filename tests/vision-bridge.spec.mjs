import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { requestBytes } from '../server/knowledge.mjs'
import { openVisionBridge } from '../server/vision-bridge.mjs'
import { listModels, hasVisionModel } from '../server/agent/model-config.mjs'

const image = 'data:image/png;base64,Zm9v'
const content = [
  { type: 'text', text: '描述画面' },
  { type: 'image_url', image_url: { url: image } },
]
const text = '一张画布'
const variants = [
  {
    api: 'openai-completions',
    path: '/chat/completions',
    auth: ['authorization', 'Bearer sample-key'],
    body: { model: 'test', max_tokens: 321, messages: [{ role: 'user', content }] },
    reply: { choices: [{ message: { content: text } }] },
  },
  {
    api: 'openai-responses',
    path: '/responses',
    auth: ['authorization', 'Bearer sample-key'],
    body: {
      model: 'test',
      max_output_tokens: 321,
      store: false,
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: '描述画面' },
            { type: 'input_image', image_url: image },
          ],
        },
      ],
    },
    reply: { output: [{ type: 'message', content: [{ type: 'output_text', text }] }] },
  },
  {
    api: 'anthropic-messages',
    path: '/v1/messages',
    auth: ['x-api-key', 'sample-key'],
    body: {
      model: 'test',
      max_tokens: 321,
      messages: [
        {
          role: 'user',
          content: [
            content[0],
            { type: 'image', source: { type: 'base64', data: 'Zm9v', media_type: 'image/png' } },
          ],
        },
      ],
    },
    reply: { content: [{ type: 'text', text }] },
  },
  {
    api: 'google-generative-ai',
    path: '/models/test:generateContent',
    auth: ['x-goog-api-key', 'sample-key'],
    body: {
      contents: [
        {
          role: 'user',
          parts: [{ text: '描述画面' }, { inlineData: { mimeType: 'image/png', data: 'Zm9v' } }],
        },
      ],
      generationConfig: { maxOutputTokens: 321 },
    },
    reply: { candidates: [{ content: { parts: [{ thought: true, text: 'internal' }, { text }] } }] },
  },
]
for (const v of variants)
  test('视觉分析通过本机网关发送图片和文本 · ' + v.api, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'thinkshaper-vision-'))
    const requests = []
    const gateway = createServer(async (req, res) => {
      const body = JSON.parse(await requestBytes(req, 8192))
      requests.push({ url: req.url, headers: req.headers, body })
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(v.reply))
    })
    let bridge
    try {
      gateway.listen(0, '127.0.0.1')
      await once(gateway, 'listening')
      const provider = {
        baseUrl: 'http://127.0.0.1:' + gateway.address().port,
        api: 'openai-completions',
        apiKey: 'sample-key',
        models: [
          { id: 'other', input: ['text'] },
          { id: 'test', name: '视觉', api: v.api, input: ['text', 'image'] },
        ],
      }
      await writeFile(
        join(dir, 'models.json'),
        JSON.stringify({
          providers: { local: provider },
          thinkshaperDefaults: { defaultProvider: 'local', defaultModel: 'test' },
        }),
      )
      expect(await listModels(dir)).toEqual({
        defaultModel: 'local/test',
        models: [
          { id: 'local/other', name: 'other' },
          { id: 'local/test', name: '视觉' },
        ],
      })
      expect(await hasVisionModel(dir)).toBe(true)
      bridge = await openVisionBridge(dir, requestBytes, new AbortController().signal)
      expect(bridge.model).toBe('local/test')
      const res = await fetch(bridge.url + '/chat/completions', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + bridge.token, 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content }], max_tokens: 321 }),
      })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ choices: [{ message: { content: text } }] })
      expect(requests).toHaveLength(1)
      expect(requests[0].url).toBe(v.path)
      expect(requests[0].headers[v.auth[0]]).toBe(v.auth[1])
      expect(requests[0].body).toEqual(v.body)
    } finally {
      bridge?.close()
      gateway.close()
      gateway.closeAllConnections()
      await rm(dir, { recursive: true, force: true })
    }
  })
