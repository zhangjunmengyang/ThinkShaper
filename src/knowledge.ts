export type MediaKind = 'audio' | 'video' | 'image'
export function mediaKind(type: string, name: string): MediaKind | undefined {
  const prefix = type.split('/')[0]
  if (prefix === 'image' || prefix === 'audio' || prefix === 'video')
    return prefix
  if (/\.(mp3|wav|aac|m4a|flac|ogg|aif|aiff)$/i.test(name)) return 'audio'
  if (/\.(mp4|mov|mkv|webm|m4v)$/i.test(name)) return 'video'
  if (/\.(png|jpe?g|webp|bmp|tiff?|heic)$/i.test(name)) return 'image'
}
export async function processMedia(
  file: Blob,
  name: string,
  mode: 'extract' | 'compile',
  signal?: AbortSignal,
) {
  const kind = mediaKind(file.type, name)
  if (!kind) throw Error('请选择图片、音频或视频')
  const query = new URLSearchParams({ kind, mode, title: name })
  const res = await fetch('/api/knowledge/extract?' + query, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
    signal,
  })
  const data = await res.json()
  if (!res.ok || !data.text) throw Error(data.error || '资料处理失败')
  return data as { text: string; bundle?: string }
}
