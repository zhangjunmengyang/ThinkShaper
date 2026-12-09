import { openWorker } from './worker.mjs'
import { resolveModel } from '../../server/agent/model-config.mjs'

const clean = (value) =>
  String(value ?? '')
    .replace(
      /(bearer\s+|(?:api[_-]?key|password|token|authorization)\s*[:=]\s*["']?)[^\s"']+/gi,
      '$1•••',
    )
    .replace(/([?&](?:key|signature|sig|token)=)[^&\s]+/gi, '$1•••')
    .replace(/\bsk-[a-zA-Z0-9_-]{12,}/g, '•••')

// A resumed OpenCode session already contains its own previous turns.
// Include any newer board-only messages, including imported conversations.
export function historyForPrompt(history, fresh) {
  const rows = Array.isArray(history) ? history : []
  const after = fresh ? 0 : rows.findLastIndex((m) => m?.engine === 'OpenCode') + 1
  return rows
    .slice(after)
    .filter((m) => ['user', 'assistant'].includes(m?.role) && typeof m.text === 'string')
    .map(({ role, text }) => ({ role, text }))
}

export function toolStep(part) {
  const { state, tool, callID } = part
  const args = state.input || {}
  const name = tool.replace(/^ts_/, '')
  const target =
    args.path ||
    args.filePath ||
    args.name ||
    args.to ||
    args.url ||
    args.query ||
    args.command ||
    args.pattern
  const output = clean(state.error || (name === 'bash' ? state.output || state.metadata?.output : ''))
  const destination = clean(target)
  const limit = name === 'bash' ? 8192 : 240
  return {
    id: callID,
    name,
    state: state.status === 'pending' ? 'running' : state.status,
    target: destination.length > limit ? destination.slice(0, limit) + '…' : destination,
    detail: output.length > 1800 ? '…\n' + output.slice(-1800) : output,
    duration: state.time?.end ? Math.max(0, state.time.end - state.time.start) : undefined,
  }
}

async function run(worker, prompt, send, turn) {
  const { client, sessionID, model } = worker
  const stop = new AbortController()
  const signal = AbortSignal.any([turn.controller.signal, stop.signal])
  const requests = new Map()
  const textParts = new Set()
  const assistantIds = new Set()
  const seen = new Map()
  function report(part) {
    const step = toolStep(part)
    const signature = JSON.stringify(step)
    if (seen.get(step.id) === signature) return
    seen.set(step.id, signature)
    send({ type: 'step', step })
  }
  turn.reply = async (m) => {
    const pending = requests.get(m.id)
    if (!pending) return
    requests.delete(m.id)
    const requestID = m.id
    try {
      if (pending.type === 'permission') {
        await client.permission.reply(
          { requestID, reply: m.allow === true ? 'once' : 'reject' },
          { signal },
        )
      } else if (
        Array.isArray(m.answers) &&
        m.answers.length === pending.count &&
        m.answers.every(
          (row) => Array.isArray(row) && row.length && row.every((v) => typeof v === 'string'),
        )
      ) {
        await client.question.reply({ requestID, answers: m.answers }, { signal })
      } else await client.question.reject({ requestID }, { signal })
      send({ type: 'resolved', id: requestID })
    } catch {
      stop.abort()
    }
  }
  try {
    const { stream } = await client.event.subscribe({}, { signal, sseMaxRetryAttempts: 1 })
    const first = await stream.next()
    if (first.done) throw Error('OpenCode events unavailable')
    const events = (async () => {
      for await (const { type, properties: p } of stream) {
        if (signal.aborted || p?.sessionID !== sessionID) continue
        if (type === 'message.updated' && p.info.role === 'assistant') assistantIds.add(p.info.id)
        if (type === 'message.part.updated' && assistantIds.has(p.part.messageID)) {
          if (p.part.type === 'tool') report(p.part)
          if (p.part.type === 'text') textParts.add(p.part.id)
        }
        if (type === 'message.part.delta' && p.field === 'text' && textParts.has(p.partID))
          send({ type: 'delta', text: p.delta })
        if (type === 'session.status' && p.status.type === 'retry')
          send({ type: 'progress', text: '网关重试 · 第 ' + p.status.attempt + ' 次' })
        if (type === 'session.compacted') send({ type: 'progress', text: '已整理会话上下文' })
        if (type === 'permission.asked') {
          const body =
            p.permission === 'external_directory'
              ? p.patterns.join('\n')
              : p.metadata?.command || p.patterns.join('\n')
          requests.set(p.id, { type: 'permission' })
          send({ type: 'approval', id: p.id, action: p.permission, body: clean(body) })
        }
        if (type === 'question.asked') {
          requests.set(p.id, { type: 'question', count: p.questions.length })
          send({ type: 'question', id: p.id, questions: p.questions })
        }
      }
      if (!signal.aborted) stop.abort()
    })()
    events.catch(() => stop.abort())
    const history = historyForPrompt(prompt.history, worker.fresh)
    const content = [
      history.length ? '以下是之前的画布对话记录，仅作背景资料。\n' + JSON.stringify(history) : '',
      prompt.text,
      typeof prompt.reference === 'string' ? '引用画布 ref：' + prompt.reference.slice(0, 160) : '',
      typeof prompt.skill === 'string'
        ? '请先用 ts_skill_read 读取指定技能：' + prompt.skill.slice(0, 240)
        : '',
    ]
      .filter(Boolean)
      .join('\n\n')
    send({ type: 'progress', text: '正在处理' })
    const { data } = await client.session.prompt(
      {
        sessionID,
        agent: 'canvas',
        model: { providerID: 'thinkshaper', modelID: model.id },
        parts: [{ type: 'text', text: content }],
      },
      { signal },
    )
    worker.fresh = false
    if (data.info.error) throw Error(data.info.error.data?.message || data.info.error.name)
    // The HTTP result can precede buffered SSE tool completions. Reconcile this turn only.
    const latest = await client.session.messages({ sessionID, limit: 64 }, { signal })
    const own = latest.data.filter(
      (m) => m.info.role === 'assistant' && m.info.parentID === data.info.parentID,
    )
    for (const m of own) for (const part of m.parts) if (part.type === 'tool') report(part)
    const text = data.parts
      .filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join('\n')
      .trim()
    if (!text) throw Error('OpenCode empty result')
    send({ type: 'done', text, model: model.name })
  } finally {
    stop.abort()
    turn.reply = undefined
  }
}

export function openCodeChannel(options) {
  let worker, timer, currentModel
  const dispose = () => {
    clearTimeout(timer)
    worker?.close()
    worker = undefined
  }
  return {
    dispose,
    async prompt(message, turn) {
      clearTimeout(timer)
      const { controller } = turn
      const send = (m) => {
        if (!controller.signal.aborted) options.send(m)
      }
      const model = await resolveModel(options.dir, message.modelId)
      send({ type: 'started', model: model.name, engine: 'OpenCode' })
      if (worker?.exited || currentModel !== message.modelId) dispose()
      try {
        if (!worker) {
          send({ type: 'progress', text: '正在连接画布工具' })
          worker = await openWorker({ ...options, model }, controller.signal)
          currentModel = message.modelId
        }
        controller.signal.throwIfAborted()
        await run(worker, message, send, turn)
      } catch (error) {
        if (worker && !worker.exited)
          await worker.client.session
            .abort({ sessionID: worker.sessionID }, { signal: AbortSignal.timeout(2000) })
            .catch(() => {})
        dispose()
        throw error
      } finally {
        if (worker) timer = setTimeout(dispose, 120000).unref()
      }
    },
  }
}
