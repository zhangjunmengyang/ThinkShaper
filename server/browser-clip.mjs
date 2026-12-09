// 接收扩展已经清洗的网页素材，目录只保存各客户端公开给剪藏器的画布名称。
import { randomUUID } from 'node:crypto'
import { sourceURL } from './read-link.mjs'

export const clipOrigin = 'chrome-extension://klgjkdgkjnhadcbadipinjigihipclhb'
export const webCaptureMime = 'application/vnd.thinkshaper.web-capture+json'
const projectId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i

export function clipCatalog(db, { profile, client, projects }) {
  if (!projectId.test(profile) || !['web', 'mac'].includes(client) ||
      !Array.isArray(projects) || projects.some(p => !p || !projectId.test(p.id) ||
      typeof p.title !== 'string' || !p.title.trim() || p.title.length > 512)) throw Error('画布目录格式错误')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare('DELETE FROM clip_projects WHERE profile=?').run(profile)
    const add = db.prepare('INSERT INTO clip_projects(profile,id,title,client) VALUES(?,?,?,?)')
    for (const { id, title } of projects) add.run(profile, id, title, client)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function webText(packet) {
  const parts = [packet.content.body_markdown]
  if (packet.content.transcript?.text) parts.push('## 字幕\n\n' + packet.content.transcript.text)
  const links = packet.attachments.flatMap(a => {
    if (!a || a.kind === 'image' || typeof a.url !== 'string' || !/^https?:\/\//i.test(a.url)) return []
    const href = a.url.replaceAll('<','%3C').replaceAll('>','%3E').replace(/[\r\n]/g,'')
    const kind = ({ image:'图片', pdf:'PDF', audio:'音频', video:'视频', subtitle:'字幕' })[a.kind] || '附件'
    return ['- [' + kind + '](<' + href + '>)']
  })
  if (links.length) parts.push('## 附件\n\n' + links.join('\n'))
  return parts.filter(Boolean).join('\n\n')
}

// Match the SDK's public Markdown addresses even when a CDN signature has been redacted in the body.
function displayAddress(url) {
  return url.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]')
    .replace(/([?&](?:access_token|token|auth|key|sig|signature|session)=)[^&"'\s]{8,}/gi, '$1[REDACTED]')
}
function imageEntries(packet) {
  return packet.attachments.filter(a => a?.kind === 'image' && typeof a.url === 'string' &&
    /^https?:\/\//i.test(a.url) && /^[a-f0-9]{16}$/.test(a.id)).slice(0, 80)
}
export function clipInfo(db, row, original) {
  const packet = JSON.parse(Buffer.from(original).toString('utf8'))
  const saved = new Set(db.prepare('SELECT address FROM clip_images WHERE capture=?').all(row.id).map(i => i.address))
  const images = imageEntries(packet).map(a => {
    const url = displayAddress(a.url)
    return { url, local: saved.has(url) ? '/api/collection/' + row.id + '/images/' + a.id + '?scope=' + encodeURIComponent(row.scope) : undefined }
  })
  return { ...row, originalText: webText(packet), clip: { images, author: packet.page.author, site: packet.page.site, published: packet.page.published } }
}

function imageType(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'image/png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  const header = bytes.toString('ascii', 0, 32)
  if (/^GIF8[79]a/.test(header)) return 'image/gif'
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'image/webp'
  if (header.slice(4, 8) === 'ftyp' && /avif|avis/.test(header.slice(8))) return 'image/avif'
  if (/^(?:\s*<\?xml[^>]*\?>)?(?:\s*<!--[\s\S]*?-->)*\s*<svg(?:\s|>)/i.test(bytes.toString('utf8', 0, 2048))) return 'image/svg+xml'
}

export async function unpackClip(form) {
  const raw = form.get('packet')
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 8 * 1024 * 1024) throw Error('网页素材包格式不正确')
  const files = []
  for (const [id, file] of form) {
    if (typeof file === 'string' || !/^[a-f0-9]{16}$/.test(id) || file.size > 8 * 1024 * 1024) continue
    const bytes = Buffer.from(await file.arrayBuffer())
    const mime = imageType(bytes)
    if (mime) files.push({id, bytes, mime})
  }
  return { packet: JSON.parse(raw), files }
}

export function saveBrowserClip(db, scope, packet, files = []) {
  if (packet?.schema !== 'web_capture/0.1' || !packet.page || !packet.content ||
      typeof packet.capture_key !== 'string' || !packet.capture_key.startsWith('browser:web_page:') ||
      packet.capture_key.length > 256 || typeof packet.content.body_markdown !== 'string' ||
      !Array.isArray(packet.attachments)) throw Error('网页素材包格式不正确')
  const url = sourceURL(packet.url).href
  const title = String(packet.page.title || new URL(url).hostname).slice(0, 240)
  const original = Buffer.from(JSON.stringify(packet))
  db.exec('BEGIN IMMEDIATE')
  try {
    if (scope !== 'inbox' && !db.prepare('SELECT 1 FROM clip_projects WHERE id=?').get(scope)) throw Error('这张画布已不可用，请重新选择保存位置')
    let row = db.prepare('SELECT id FROM captures WHERE scope=? AND webKey=?').get(scope,packet.capture_key)
    const status = row ? 'duplicate' : 'accepted'
    if (!row) {
      row = { id: randomUUID() }
      db.prepare(`INSERT INTO captures(id,kind,scope,title,note,url,filename,mime,size,original,originalText,created,webKey)
        VALUES(?,'find',?,?,?,?,'',?,?,?,?,?,?)`).run(row.id, scope, title, '', url, webCaptureMime,
        original.length, original, webText(packet), Date.now(), packet.capture_key)
    }
    const images = imageEntries(packet)
    // A retry may obtain previously missing images. Preserve notes, ids, and already archived files.
    const previous = status === 'duplicate' && files.length
      ? JSON.parse(Buffer.from(db.prepare('SELECT original FROM captures WHERE id=?').get(row.id).original).toString())
      : packet
    const originalIds = new Map(imageEntries(previous).map(a => [displayAddress(a.url), a.id]))
    const addresses = new Map(images.map(a => [a.id, displayAddress(a.url)]))
    const insert = db.prepare('INSERT OR IGNORE INTO clip_images(capture,id,address,mime,bytes) VALUES(?,?,?,?,?)')
    for (const file of files) {
      const address = addresses.get(file.id)
      const id = originalIds.get(address)
      if (id) insert.run(row.id, id, address, file.mime, file.bytes)
    }
    const saved = db.prepare('SELECT count(*) AS n FROM clip_images WHERE capture=?').get(row.id).n
    db.exec('COMMIT')
    return { status, capture_key: packet.capture_key, location: row.id, images: { saved, total: images.length } }
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
