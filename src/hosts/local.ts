import type { Transport, Preview } from './protocol'
export function createLocal(client: string): Transport {
  const token = location.hash.slice(1) || sessionStorage.getItem('ts-key') || ''
  if (token) sessionStorage.setItem('ts-key', token)
  function leave() {
    void fetch('/leave', {
      method: 'POST',
      keepalive: true,
      headers: { Authorization: 'Bearer ' + token },
      body: JSON.stringify({ client }),
    }).catch(() => {})
  }
  async function request(route: string, args: object, signal?: AbortSignal) {
    const r = await fetch('/' + route, {
      method: 'POST',
      signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    })
    if (!r.ok) throw new Error((await r.json()).error)
    return r
  }
  async function listen(signal: AbortSignal, notify: () => void) {
    while (!signal.aborted) {
      let delay = 8000
      try {
        const stream = (await request('events', { client }, signal)).body!.getReader()
        while (!signal.aborted) {
          const chunk = await stream.read()
          if (chunk.done) break
          delay = 400
          notify()
        }
      } catch {
        /* Keep polling on hosts without file notifications. */
      }
      if (!signal.aborted) await new Promise((r) => setTimeout(r, delay))
    }
  }
  async function previewUpload(file: File): Promise<Preview> {
    if (file.size > 64 * 1024 * 1024) throw Error('请选择 64 MiB 以内的文件')
    const r = await fetch('/upload-map', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'X-Map-Name': encodeURIComponent(file.name),
        'Content-Type': 'application/octet-stream',
      },
      body: file,
    })
    const v = await r.json()
    if (!r.ok) throw Error(v.error)
    return v
  }

  return {
    selection: true,
    listen,
    leave,
    files: { request, previewUpload },
    async send(action, args) {
      return (await request(action, args)).json()
    },
  }
}
