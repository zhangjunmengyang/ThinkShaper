// A renderer is selected by the indexed path, never by sniffing user data.
// Both the local server and the browser use this catalog. Unlisted files
// pass through the ordinary text size and binary checks.
const formats = /** @type {const} */ ([
  ['html', 'text/html', ['html', 'htm'], true],
  ['video', 'video/mp4', ['mp4'], true],
  ['video', 'video/webm', ['webm'], true],
  ['video', 'video/quicktime', ['mov'], true],
  ['audio', 'audio/mpeg', ['mp3'], true],
  ['audio', 'audio/wav', ['wav'], true],
  ['audio', 'audio/mp4', ['m4a'], true],
  ['image', 'image/jpeg', ['jpg', 'jpeg'], false],
  ['image', 'image/gif', ['gif'], false],
  ['image', 'image/png', ['png'], false],
  ['image', 'image/webp', ['webp'], false],
  ['image', 'image/avif', ['avif'], false],
  ['image', 'image/svg+xml', ['svg'], false],
  ['pdf', 'application/pdf', ['pdf'], false],
  ['text', 'text/plain', [], false],
])
/** @typedef {{renderer: (typeof formats)[number][0], mime: string, live:boolean}} Format */
/** @type {Map<string, Format>} */
const registry = new Map()
for (const [renderer, mime, suffixes, live] of formats) {
  const format = Object.freeze({ renderer, mime, live })
  for (const suffix of suffixes) {
    if (registry.has(suffix)) throw Error('Duplicate extension ' + suffix)
    registry.set(suffix, format)
  }
}
const fallback = /** @type {const} */ ({ renderer: 'text', mime: 'text/plain', live: false })
/** @param {string} [path] @returns {Format} */
export function resourceFormat(path = '') {
  const dot = path.lastIndexOf('.')
  return dot < 0 ? fallback : (registry.get(path.slice(dot + 1).toLowerCase()) ?? fallback)
}
export const isLive = (node) => node.kind === 'file' && resourceFormat(node.path).live
export const isWebPage = (node) => resourceFormat(node.path).renderer === 'html'
