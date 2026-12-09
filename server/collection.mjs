import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { requestBytes } from './knowledge.mjs'
import { clipCatalog, clipInfo, saveBrowserClip, unpackClip, webCaptureMime } from './browser-clip.mjs'
import { readLink, sourceURL } from './read-link.mjs'

const meta =
  'id, seq, kind, scope, title, url, filename, mime, size, created, revision, substr(note,1,250) AS excerpt, length(knowledge)>0 AS processed'
const short = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '')
function textField(value, limit) {
  if (typeof value !== 'string' || value.length > limit)
    throw Error('内容过长或格式不正确')
  return value.trim()
}
function captureScope(value) {
  if (
    value === 'inbox' ||
    (typeof value === 'string' &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))
  )
    return value
  throw Error('请选择保存位置')
}
const memoImage = /^image\/(png|jpeg|gif|webp|avif)$/
function memoTags(note) {
  return [
    ...new Set(
      Array.from(
        note.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*)/gu),
        (m) => m[1],
      ),
    ),
  ]
}
function thoughtActivity(store, scope, zone) {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: zone })
  const tags = new Map(),
    days = new Map()
  let count = 0
  for (const row of store
    .prepare(
      "SELECT created,note FROM captures WHERE kind='thought' AND scope=?",
    )
    .iterate(scope)) {
    count++
    const day = format.format(row.created)
    days.set(day, (days.get(day) || 0) + 1)
    for (const tag of memoTags(row.note))
      tags.set(tag, (tags.get(tag) || 0) + 1)
  }
  return {
    count,
    days: Object.fromEntries(days),
    tags: [...tags].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'),
    ),
  }
}
const bodyLimit = 8 * 1024 * 1024
const jsonBody = async (req) =>
  JSON.parse((await requestBytes(req, bodyLimit)).toString('utf8'))
export function captureService(dir) {
  let db
  function database() {
    if (db) return db
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    db = new DatabaseSync(join(dir, 'collection.sqlite'))
    db.function('memo_has_tag', { deterministic: true }, (note, tag) =>
      Number(memoTags(note).includes(tag)),
    )
    db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS captures (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,
        title TEXT NOT NULL, note TEXT NOT NULL, url TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL,
        size INTEGER NOT NULL DEFAULT 0, original BLOB, originalText TEXT NOT NULL, knowledge TEXT NOT NULL DEFAULT '',
        bundle TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1);
      CREATE INDEX IF NOT EXISTS capture_feed ON captures(kind,seq DESC)`)
    db.exec('BEGIN IMMEDIATE')
    try {
      if (
        !db
          .prepare('PRAGMA table_info(captures)')
          .all()
          .some((col) => col.name === 'scope')
      ) {
        db.exec(
          "ALTER TABLE captures ADD COLUMN scope TEXT NOT NULL DEFAULT 'inbox'",
        )
      }
      db.exec(
        'CREATE INDEX IF NOT EXISTS capture_scope ON captures(scope,kind,seq DESC)',
      )
      if (!db.prepare('PRAGMA table_info(captures)').all().some(col => col.name === 'webKey'))
        db.exec('ALTER TABLE captures ADD COLUMN webKey TEXT')
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS web_capture_scope ON captures(scope,webKey) WHERE webKey IS NOT NULL;
        CREATE TABLE IF NOT EXISTS clip_images (capture TEXT NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
          id TEXT NOT NULL,address TEXT NOT NULL,mime TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(capture,id));
        CREATE TABLE IF NOT EXISTS clip_projects (profile TEXT, id TEXT, title TEXT, client TEXT, PRIMARY KEY(profile,id));`)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      db.close()
      db = undefined
      throw error
    }
    return db
  }
  return {
    close: () => db?.close(),
    async handle(req, res, path, params) {
      const store = database()
      const respond = (value, status = 200) => {
        res
          .writeHead(status, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          })
          .end(JSON.stringify(value))
      }
      const detail = (id) =>
        store
          .prepare(
            'SELECT ' +
              meta +
              ',note,originalText,knowledge,bundle FROM captures WHERE id=?',
          )
          .get(id)
      const stale = () =>
        respond({ error: '这条记录已在其他窗口更新，请重新打开后再试。' }, 409)
      if (req.method === 'POST' && path === '/api/collection/clip-catalog') {
        clipCatalog(store, await jsonBody(req))
        return respond({ ok: true })
      }
      if (req.method === 'POST' && path === '/api/clipper/destinations')
        return respond({ projects: store.prepare('SELECT DISTINCT id,title,client FROM clip_projects ORDER BY client,title,id').all() })
      if (req.method === 'POST' && path === '/api/clipper/captures') {
        const scope = captureScope(params.get('scope'))
        const payload = req.headers['content-type']?.startsWith('multipart/form-data;')
          ? await unpackClip(await new Response(await requestBytes(req, 50 * 1024 * 1024), { headers: { 'Content-Type': req.headers['content-type'] } }).formData())
          : { packet: await jsonBody(req) }
        const result = saveBrowserClip(store, scope, payload.packet, payload.files)
        return respond(result, result.status === 'accepted' ? 201 : 200)
      }
      if (path === '/api/collection') {
        const kind = params.get('kind')
        const scope = captureScope(params.get('scope'))
        if (!['thought', 'find'].includes(kind)) throw Error('未知的资料类型')
        if (req.method === 'GET') {
          if (params.get('view') === 'count')
            return respond(
              store
                .prepare(
                  'SELECT count(*) AS count FROM captures WHERE kind=? AND scope=?',
                )
                .get(kind, scope),
            )
          const before = Number(params.get('before')) || Number.MAX_SAFE_INTEGER
          const search = short(params.get('q'), 200)
          if (kind === 'thought' && params.get('view') === 'activity')
            return respond(
              thoughtActivity(store, scope, params.get('zone') || 'UTC'),
            )
          if (kind === 'thought' && params.get('view') === 'timeline') {
            const tag = short(params.get('tag'), 30000)
            const rows = store
              .prepare(
                'SELECT ' +
                  meta +
                  ",note FROM captures WHERE kind='thought' AND scope=? AND seq<? AND created>=? AND created<? AND (?='' OR instr(lower(note||char(10)||filename),lower(?))>0) AND (?='' OR memo_has_tag(note,?)) ORDER BY seq DESC LIMIT 25",
              )
              .all(
                scope,
                before,
                Number(params.get('start')) || 0,
                Number(params.get('end')) || Number.MAX_SAFE_INTEGER,
                search,
                search,
                tag,
                tag,
              )
            return respond({
              items: rows.slice(0, 24),
              next: rows.length > 24 ? rows[23].seq : null,
            })
          }
          const rows = store
            .prepare(
              'SELECT ' +
                meta +
                ' FROM captures WHERE kind=? AND scope=? AND seq<? AND (length(?)=0 OR instr(lower(title||char(10)||note||char(10)||url||char(10)||originalText||char(10)||knowledge),lower(?))>0) ORDER BY seq DESC LIMIT 41',
            )
            .all(kind, scope, before, search, search)
          return respond({
            items: rows.slice(0, 40),
            next: rows.length > 40 ? rows[39].seq : null,
          })
        }
        if (req.method === 'POST') {
          let input,
            original = null
          if (req.headers['content-type']?.startsWith('multipart/form-data;')) {
            const bytes = await requestBytes(req, 33 * 1024 * 1024)
            const form = await new Response(bytes, {
              headers: { 'Content-Type': req.headers['content-type'] },
            }).formData()
            const file = form.get('file')
            if (!file?.name || file.size > 32 * 1024 * 1024)
              throw Error('请选择 32 MB 以内的文件')
            if (kind === 'thought' && !memoImage.test(file.type))
              throw Error('闪念支持 PNG、JPEG、GIF、WebP 或 AVIF 图片')
            original = Buffer.from(await file.arrayBuffer())
            input = {
              filename: short(file.name, 250),
              mime: short(file.type, 120),
              title: form.get('title'),
              note: form.get('note'),
            }
          } else input = await jsonBody(req)
          const url = input.url
            ? sourceURL(textField(input.url, 8192)).href
            : ''
          const note = textField(input.note ?? '', 30000),
            raw = textField(input.originalText ?? '', 1000000)
          if (
            kind === 'thought' ? !(note || original) : !(url || raw || original)
          )
            throw Error('请输入内容或选择文件')
          const filename = original ? input.filename : ''
          const title =
            short(input.title, 240) ||
            short(
              filename ||
                raw.split('\n')[0] ||
                (url && new URL(url).hostname) ||
                note.split('\n')[0],
              150,
            )
          const id = randomUUID()
          store
            .prepare(
              'INSERT INTO captures(id,kind,scope,title,note,url,filename,mime,size,original,originalText,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
            )
            .run(
              id,
              kind,
              scope,
              title,
              note,
              url,
              filename,
              original ? input.mime : '',
              original?.length ?? 0,
              original,
              raw,
              Date.now(),
            )
          return respond(detail(id), 201)
        }
      }
      const asset = /^\/api\/collection\/([a-f\d-]{36})\/images\/([a-f0-9]{16})$/.exec(path)
      if (asset && req.method === 'GET') {
        const file = store.prepare('SELECT i.mime,i.bytes FROM clip_images i JOIN captures c ON c.id=i.capture WHERE c.scope=? AND c.id=? AND i.id=?')
          .get(captureScope(params.get('scope')), asset[1], asset[2])
        if (!file) return respond({ error: '找不到这张剪藏图片' }, 404)
        res.writeHead(200, { 'Content-Type': file.mime, 'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
          'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'private, no-cache' }).end(Buffer.from(file.bytes))
        return
      }
      const match =
        /^\/api\/collection\/([a-f\d-]{36})(?:\/(original|preview|read-link))?$/.exec(
          path,
        )
      if (!match) return respond({ error: '找不到记录' }, 404)
      const [, id, op] = match
      const row = detail(id)
      if (!row || row.scope !== captureScope(params.get('scope')))
        return respond({ error: '这个位置没有这条记录' }, 404)
      const view = entry => entry.mime === webCaptureMime
        ? clipInfo(store, entry, store.prepare('SELECT original FROM captures WHERE id=?').get(entry.id).original) : entry
      if (req.method === 'GET' && !op) return respond(view(row))
      if (
        req.method === 'GET' &&
        (op === 'original' || op === 'preview') &&
        (row.filename || row.mime === webCaptureMime)
      ) {
        const inline = op === 'preview'
        if (inline && !memoImage.test(row.mime))
          return respond({ error: '不支持预览此类型' }, 415)
        const { original } = store
          .prepare('SELECT original FROM captures WHERE id=?')
          .get(id)
        res
          .writeHead(200, {
            'Content-Type': inline ? row.mime : 'application/octet-stream',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'X-Content-Type-Options': 'nosniff',
            'Content-Disposition':
              (inline ? 'inline' : 'attachment') +
              "; filename*=UTF-8''" +
              encodeURIComponent(row.filename || 'web-capture.json'),
          })
          .end(Buffer.from(original))
        return
      }
      const input = await jsonBody(req)
      if (row.revision !== input.revision) return stale()
      if (req.method === 'DELETE' && !op) {
        if (
          !store
            .prepare('DELETE FROM captures WHERE id=? AND revision=?')
            .run(id, row.revision).changes
        )
          return stale()
        return respond({ id })
      }
      if (
        (req.method === 'PATCH' && !op) ||
        (req.method === 'POST' && op === 'read-link' && row.url)
      ) {
        let changes = input
        if (op === 'read-link') {
          const parsed = await readLink(row.url)
          changes = {
            knowledge: parsed.knowledge,
            title:
              row.title === new URL(row.url).hostname
                ? parsed.title
                : row.title,
          }
        }
        const note = textField(changes.note ?? row.note, 30000),
          knowledge = textField(changes.knowledge ?? row.knowledge, 2000000)
        if (!note && !row.filename && row.kind === 'thought')
          throw Error('闪念不能为空')
        const title =
          row.kind === 'thought'
            ? short(note.split('\n')[0], 150) || row.filename
            : short(changes.title, 240) || row.title
        const bundle = changes.bundle ?? row.bundle
        if (bundle && !/^[a-f\d-]{36}$/.test(bundle))
          throw Error('知识包标识无效')
        const written = store
          .prepare(
            'UPDATE captures SET scope=?,title=?,note=?,knowledge=?,bundle=?,revision=revision+1 WHERE id=? AND revision=?',
          )
          .run(
            captureScope(changes.scope ?? row.scope),
            title,
            note,
            knowledge,
            bundle,
            id,
            row.revision,
          )
        return written.changes ? respond(view(detail(id))) : stale()
      }
      return respond({ error: '不支持的操作' }, 405)
    },
  }
}
