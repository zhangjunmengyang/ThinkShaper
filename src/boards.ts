import {
  boardFiles,
  fileChanges,
  mergeBoards,
  equivalent,
  type Conflict,
  type FileVersion,
} from './file-history'
import { createNonSecureContextUuid as uuid } from './canvas/uuid'
import { cleanDescription } from './files'
import {
  chatDraftKey,
  chatHistory,
  conversationOf,
  firstConversation,
} from './chat-history'
export type Camera = { x: number; y: number; z: number }
export type AgentStep = {
  id: string
  name: string
  target?: string
  detail?: string
  duration?: number
  state: 'running' | 'completed' | 'error' | 'cancelled'
}
export type Message = {
  steps?: AgentStep[]
  engine?: string
  role: 'user' | 'assistant'
  text: string
  model?: string
  conversationId?: string
  time?: number
}
export type ShapeProject = {
  id: string
  title: string
  description?: string
  created: number
}
export const projectIdOf = (board: { id: string; projectId?: string }) =>
  board.projectId || board.id
export type Board = {
  projectId?: string
  backgroundColor?: string
  sample?: boolean
  id: string
  title: string
  description?: string
  commitId?: string
  conflicts?: Conflict[]
  revision: number
  updated: number
  snapshot?: Record<string, unknown>
  camera?: Camera
  messages: Message[]
  conversationStarts?: Record<string, number>
}
export const newBoard = (title = '未命名画布页', description = ''): Board => ({
  id: uuid(),
  title,
  description: cleanDescription(description),
  revision: 0,
  updated: Date.now(),
  messages: [],
})
export type BoardSummary = Pick<
  Board,
  'id' | 'projectId' | 'title' | 'updated' | 'description'
>
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('thinkshaper-boards', 4)
  req.onupgradeneeded = () => {
    for (const name of ['boards', 'index'])
      if (!req.result.objectStoreNames.contains(name))
        req.result.createObjectStore(name, { keyPath: 'id' })
    const createLog = (name: string) => {
      const store = req.result.createObjectStore(name, {
        keyPath: ['boardId', 'revision', 'id', 'action'],
      })
      store.createIndex('board', 'boardId')
      store.createIndex('file', ['boardId', 'id'])
      return store
    }
    const fresh = !req.result.objectStoreNames.contains('changes')
    const journal = fresh
      ? createLog('changes')
      : req.transaction!.objectStore('changes')
    if (!req.result.objectStoreNames.contains('log')) {
      const log = createLog('log')
      const heads = req.result.createObjectStore('heads', {
        keyPath: ['boardId', 'id'],
      })
      heads.createIndex('board', 'boardId')
      if (!fresh) {
        const scan = journal.openCursor()
        scan.onsuccess = () => {
          const cursor = scan.result
          if (!cursor) return
          const { value, ...meta } = cursor.value
          log.put(meta)
          if (meta.action !== '冲突稿') heads.put(meta)
          cursor.continue()
        }
      }
    }
    const projects = req.result.createObjectStore('projects', { keyPath: 'id' })
    const scan = req.transaction!.objectStore('boards').openCursor()
    scan.onsuccess = () => {
      const cursor = scan.result
      if (!cursor) return
      const board: Board = cursor.value
      projects.put({
        id: board.id,
        title: board.title,
        description: board.description,
        created: board.updated,
      })
      cursor.continue()
    }
  }
  req.onerror = () => reject(req.error)
  req.onblocked = () =>
    window.dispatchEvent(new Event('thinkshaper-storage-blocked'))
  req.onsuccess = () => {
    req.result.onversionchange = () => req.result.close()
    resolve(req.result)
  }
})
async function read<T>(store: string, key?: string): Promise<T> {
  const database = await db
  return new Promise((res, rej) => {
    const os = database.transaction(store).objectStore(store)
    const r = key ? os.get(key) : os.getAll()
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}
export const listBoards = async () =>
  (await read<BoardSummary[]>('index')).sort((a, b) => b.updated - a.updated)
let publishedCatalog = ''
let publishing = Promise.resolve()
function publishClipCatalog(projects: ShapeProject[]) {
  // Web and WKWebView keep separate IndexedDB catalogs. Publish only the names needed by the clipper.
  const key = 'thinkshaper-clip-profile'
  let profile = localStorage.getItem(key)
  if (!profile) localStorage.setItem(key, (profile = uuid()))
  const body = JSON.stringify({
    profile, client: window.thinkshaperDesktopKey ? 'mac' : 'web',
    projects: projects.map(({ id, title }) => ({ id, title })),
  })
  publishing = publishing.then(async () => {
    if (publishedCatalog === body) return
    const r = await fetch('/api/collection/clip-catalog', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      signal: AbortSignal.timeout(5000),
    })
    if (r.ok) publishedCatalog = body
  }).catch(() => {})
}
export async function listProjects() {
  const projects = await read<ShapeProject[]>('projects')
  publishClipCatalog(projects)
  return projects
}
export const getBoard = (id: string) => read<Board | undefined>('boards', id)
export type FileMeta = Omit<FileVersion, 'value'>
export async function fileHead(
  boardId: string,
  id: string,
): Promise<FileMeta | undefined> {
  const database = await db
  return new Promise((resolve, reject) => {
    const r = database
      .transaction('heads')
      .objectStore('heads')
      .get([boardId, id])
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
export async function fileHistory(
  boardId: string,
  id?: string,
  heads = false,
): Promise<FileMeta[]> {
  const database = await db
  return new Promise((resolve, reject) => {
    const store = database
      .transaction(heads ? 'heads' : 'log')
      .objectStore(heads ? 'heads' : 'log')
    const req =
      id && !heads
        ? store.index('file').getAll([boardId, id])
        : store.index('board').getAll(boardId)
    req.onsuccess = () =>
      resolve(
        req.result.sort(
          (a, b) => b.revision - a.revision || a.path.localeCompare(b.path),
        ),
      )
    req.onerror = () => reject(req.error)
  })
}
export async function readFileVersion(
  row: FileMeta,
): Promise<FileVersion | undefined> {
  const database = await db
  return new Promise((resolve, reject) => {
    const r = database
      .transaction('changes')
      .objectStore('changes')
      .get([row.boardId, row.revision, row.id, row.action])
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
const channel =
  typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('thinkshaper-board-updates')
    : null
class StaleFile extends Error {
  constructor(readonly disk: Board) {
    super('文件已变化，请重新读取后再修改')
  }
}
async function write(
  base: Board,
  draft: Board,
  actor: string,
  commitId: string,
  protectedWrite = false,
  restores?: ReadonlyMap<string, number>,
) {
  const database = await db
  return new Promise<{ board: Board; merged: boolean }>((resolve, reject) => {
    const tx = database.transaction(
      ['boards', 'index', 'changes', 'log', 'heads', 'projects'],
      'readwrite',
    )
    const store = tx.objectStore('boards'),
      journal = tx.objectStore('changes')
    const record = (row: FileVersion) => {
      const { value, ...meta } = row
      journal.put(row)
      tx.objectStore('log').put(meta)
      if (meta.action !== '冲突稿') tx.objectStore('heads').put(meta)
    }
    const req = store.get(draft.id)
    let result: Board,
      merged = false,
      failure: unknown
    req.onsuccess = () => {
      try {
        const disk = req.result as Board | undefined
        merged = Boolean(disk && disk.revision !== base.revision)
        if (merged && protectedWrite && disk) {
          const current = boardFiles(disk),
            paths = new Map([...current].map(([id, f]) => [f.entry.path, id]))
          for (const row of fileChanges(base, draft, actor)) {
            if (
              row.value &&
              paths.has(row.path) &&
              paths.get(row.path) !== row.id
            )
              throw new StaleFile(disk)
            const test = tx.objectStore('heads').get([disk.id, row.id])
            test.onsuccess = () => {
              if (test.result?.revision > base.revision && !failure) {
                failure = new StaleFile(disk)
                tx.abort()
              }
            }
          }
        }
        const candidate = merged
          ? mergeBoards(base, draft, disk!, actor)
          : draft
        result = {
          ...candidate,
          revision: (disk?.revision ?? 0) + 1,
          updated: Date.now(),
          commitId,
        }
        // The first write after upgrading records the starting files, too.
        if (disk && !disk.commitId)
          for (const row of fileChanges(undefined, disk, '你')) record(row)
        for (const row of fileChanges(disk, result, actor)) {
          const restoredFrom = restores?.get(row.id)
          record(
            restoredFrom === undefined
              ? row
              : { ...row, action: '恢复', restoredFrom },
          )
        }
        for (const c of result.conflicts || [])
          if (!disk?.conflicts?.some((old) => old.key === c.key))
            record({
              boardId: result.id,
              revision: result.revision,
              id: c.fileId,
              action: '冲突稿',
              path: c.path,
              time: result.updated,
              actor: c.actor,
              value: c.draft,
            })
        if (!disk) {
          const owners = tx.objectStore('projects')
          const ownerId = projectIdOf(result)
          const check = owners.getKey(ownerId)
          check.onsuccess = () => {
            if (!check.result)
              owners.add({
                id: ownerId,
                title: result.title,
                created: result.updated,
              })
          }
        }
        store.put(result)
        tx.objectStore('index').put({
          id: result.id,
          projectId: projectIdOf(result),
          description: result.description,
          title: result.title,
          updated: result.updated,
          revision: result.revision,
        })
      } catch (e) {
        failure = e
        tx.abort()
      }
    }
    tx.oncomplete = () => {
      channel?.postMessage({ id: result.id, revision: result.revision })
      resolve({ board: result, merged })
    }
    tx.onabort = () =>
      reject(
        failure || tx.error || Error('无法保存到本机，请检查可用存储空间。'),
      )
  })
}
// Check and insert in the same transaction so two first-launch tabs share one starter.
async function insertProject(
  title: string,
  description: string,
  starter: boolean,
) {
  const database = await db
  return new Promise<{ project: ShapeProject; board: Board }>(
    (resolve, reject) => {
      const tx = database.transaction(
        ['projects', 'boards', 'index'],
        'readwrite',
      )
      const board = newBoard(starter ? title : '首页')
      board.projectId = board.id
      board.sample = starter
      const project: ShapeProject = {
        id: board.id,
        title: title.trim(),
        description: cleanDescription(description),
        created: board.updated,
      }
      let result = { project, board }
      const boards = tx.objectStore('boards')
      const insert = () => {
        tx.objectStore('projects').add(project)
        boards.add(board)
        tx.objectStore('index').add({
          id: board.id,
          projectId: project.id,
          title: board.title,
          updated: board.updated,
          revision: 0,
        })
      }
      if (starter) {
        const req = tx.objectStore('index').openKeyCursor()
        req.onsuccess = () => {
          if (!req.result) return insert()
          const existing = boards.get(req.result.primaryKey)
          existing.onsuccess = () => {
            const owner = tx
              .objectStore('projects')
              .get(projectIdOf(existing.result))
            owner.onsuccess = () => {
              result = { project: owner.result, board: existing.result }
            }
          }
        }
      } else insert()
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error)
    },
  )
}
export async function ensureStarterProject() {
  await insertProject('体验设计手记', '', true)
}
export async function createEmptyProject(title: string, description = '') {
  const { project } = await insertProject(title, description, false)
  await listProjects()
  return project
}
export async function saveProject(project: ShapeProject) {
  const database = await db
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction('projects', 'readwrite')
    tx.objectStore('projects').put(project)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
export async function persistNewCanvas(board: Board, projectId: string) {
  const draft = { ...board, projectId, revision: 0 }
  return (await write(draft, draft, '你', uuid())).board
}
const recoveryKey = (id: string) => 'thinkshaper-recovery:' + id
export class BoardSession {
  board: Board
  activeConversation: string
  selectConversation(id: string) {
    this.activeConversation = id
    const key = 'thinkshaper-chat:' + this.board.id
    sessionStorage.setItem(key, id)
    localStorage.setItem(key, id)
    this.notify()
  }
  newConversation() {
    const current = this.activeConversation
    const hasMessages = this.board.messages.some(
      (m) => conversationOf(m) === current,
    )
    if (
      !hasMessages &&
      !sessionStorage.getItem(chatDraftKey(this.board.id, current))
    )
      return
    const id = uuid()
    const starts = this.board.conversationStarts || {}
    this.change({
      conversationStarts: {
        ...starts,
        [current]: starts[current] ?? (hasMessages ? 0 : Date.now()),
        [id]: Date.now(),
      },
    })
    this.selectConversation(id)
  }
  appendMessage(conversationId: string, message: Message) {
    this.change({
      messages: [
        ...this.board.messages,
        { ...message, conversationId, time: Date.now() },
      ],
    })
  }
  private base: Board
  private dirty = false
  private writing: Promise<void> | null = null
  private commitId?: string
  private fileActions: Promise<void> = Promise.resolve()
  private timer?: ReturnType<typeof setTimeout>
  private startedAt = 0
  status = '已保存'
  notify = (_change: 'content' | 'revision' = 'content') => {}
  reportError = (_message: string) => {}
  private cameraTimer?: ReturnType<typeof setTimeout>
  private persistCamera() {
    clearTimeout(this.cameraTimer)
    this.cameraTimer = undefined
    try {
      sessionStorage.setItem(
        'thinkshaper-camera:' + this.board.id,
        JSON.stringify(this.board.camera),
      )
    } catch {}
  }
  replace = (_board: Board) => {}
  constructor(board: Board) {
    this.board = this.base = board
    const key = 'thinkshaper-chat:' + board.id
    const remembered = sessionStorage.getItem(key) || localStorage.getItem(key)
    const history = chatHistory(board)
    this.activeConversation =
      history.find((row) => row.id === remembered)?.id ||
      history[0]?.id ||
      firstConversation
    try {
      const camera = JSON.parse(
        sessionStorage.getItem('thinkshaper-camera:' + board.id) || 'null',
      )
      if (
        camera &&
        [camera.x, camera.y, camera.z].every(Number.isFinite) &&
        camera.z > 0
      )
        this.board = { ...board, camera }
    } catch {}
  }
  listen() {
    const changed = (e: MessageEvent) => {
      if (e.data?.id === this.board.id && e.data.revision > this.base.revision)
        void this.refresh().catch(() => {})
    }
    channel?.addEventListener('message', changed)
    return () => channel?.removeEventListener('message', changed)
  }
  async refresh() {
    if (this.dirty || this.writing) await this.flush()
    const index = await read<{ revision?: number } | undefined>(
      'index',
      this.board.id,
    )
    if (!index || index.revision === this.base.revision) return
    const disk = await getBoard(this.board.id)
    if (
      !this.dirty &&
      !this.writing &&
      disk &&
      disk.revision > this.base.revision
    ) {
      const sceneChanged = !equivalent(this.base.snapshot, disk.snapshot)
      this.base = disk
      this.board = { ...disk, camera: this.board.camera }
      if (sceneChanged) this.replace(this.board)
      this.notify()
    }
  }
  rememberCamera(camera: Camera) {
    const old = this.board.camera
    if (old && old.x === camera.x && old.y === camera.y && old.z === camera.z)
      return
    this.board = { ...this.board, camera }
    clearTimeout(this.cameraTimer)
    this.cameraTimer = setTimeout(() => this.persistCamera(), 200)
  }
  checkpoint() {
    if (this.cameraTimer) this.persistCamera()
    if (this.dirty || this.writing) {
      try {
        sessionStorage.setItem(
          recoveryKey(this.board.id),
          JSON.stringify({
            draft: this.board,
            baseRevision: this.base.revision,
            inFlight: this.commitId,
          }),
        )
      } catch {}
    }
    return this.flush()
  }
  change(
    patch: Partial<
      Pick<
        Board,
        | 'title'
        | 'backgroundColor'
        | 'description'
        | 'snapshot'
        | 'camera'
        | 'messages'
        | 'conversationStarts'
        | 'conflicts'
      >
    >,
  ) {
    if (
      !Object.entries(patch).some(
        ([k, v]) => this.board[k as keyof Board] !== v,
      )
    )
      return
    this.board = { ...this.board, ...patch }
    this.dirty = true
    if (!this.startedAt) this.startedAt = performance.now()
    this.status = '保存中'
    if (
      'messages' in patch ||
      'conversationStarts' in patch ||
      'title' in patch ||
      'backgroundColor' in patch ||
      'conflicts' in patch ||
      'description' in patch
    )
      this.notify()
    clearTimeout(this.timer)
    this.timer = setTimeout(
      () => void this.flush().catch(() => {}),
      Math.max(0, Math.min(350, 2000 - (performance.now() - this.startedAt))),
    )
  }
  queueFileAction<T>(work: () => Promise<T>): Promise<T> {
    const result = this.fileActions.then(work)
    this.fileActions = result.then(
      () => {},
      () => {},
    )
    return result
  }
  flush(
    actor = '你',
    protectedWrite = false,
    restores?: ReadonlyMap<string, number>,
  ): Promise<void> {
    clearTimeout(this.timer)
    this.startedAt = 0
    if (this.writing) return this.writing
    if (!this.dirty) return Promise.resolve()
    this.writing = (async () => {
      try {
        while (this.dirty) {
          const draft = this.board
          this.dirty = false
          this.commitId = uuid()
          let saved: Board, merged: boolean
          try {
            ;({ board: saved, merged } = await write(
              this.base,
              draft,
              actor,
              this.commitId,
              protectedWrite,
              restores,
            ))
          } catch (e) {
            if (e instanceof StaleFile) {
              const current = this.board
              this.base = e.disk
              this.board = {
                ...(this.dirty
                  ? mergeBoards(draft, current, e.disk, '你')
                  : e.disk),
                camera: current.camera,
              }
              this.replace(this.board)
              this.notify()
            }
            throw e
          }
          // Input received while the first transaction was saving belongs to the next human edit.
          actor = '你'
          protectedWrite = false
          restores = undefined
          const camera = this.board.camera
          this.base = saved
          this.board = this.dirty
            ? {
                ...(merged
                  ? mergeBoards(draft, this.board, saved, '你')
                  : this.board),
                revision: saved.revision,
                commitId: saved.commitId,
                updated: saved.updated,
                camera,
              }
            : { ...saved, camera }
          if (merged) {
            this.replace(this.board)
            this.notify()
          }
        }
        this.status = '已保存'
        try {
          sessionStorage.removeItem(recoveryKey(this.board.id))
        } catch {}
      } catch (e) {
        if (e instanceof StaleFile)
          this.status = this.dirty ? '保存中' : '已保存'
        else {
          this.dirty = true
          this.status = e instanceof Error ? e.message : '保存失败'
          this.reportError(this.status)
        }
        throw e
      } finally {
        this.writing = null
        this.commitId = undefined
        this.notify('revision')
      }
    })()
    return this.writing
  }
}
export async function initialBoard(preferred?: string) {
  const active =
    preferred ||
    sessionStorage.getItem('thinkshaper-active') ||
    localStorage.getItem('thinkshaper-active')
  if (active) {
    const saved = await getBoard(active)
    let backup
    try {
      backup = JSON.parse(sessionStorage.getItem(recoveryKey(active)) || 'null')
    } catch {}
    const draft = backup?.draft as Board | undefined
    if (draft?.id === active) {
      let result = saved
      if (
        !saved ||
        !equivalent(
          [
            draft.title,
            draft.backgroundColor,
            draft.description,
            draft.messages,
            draft.conversationStarts,
            draft.snapshot,
            draft.conflicts,
          ],
          [
            saved.title,
            saved.backgroundColor,
            saved.description,
            saved.messages,
            saved.conversationStarts,
            saved.snapshot,
            saved.conflicts,
          ],
        )
      ) {
        if (
          (saved?.revision ?? 0) === backup.baseRevision ||
          (backup.inFlight && saved?.commitId === backup.inFlight)
        ) {
          result = (await write(saved || draft, draft, '你', uuid())).board
        } else {
          const fork = {
            ...draft,
            projectId: projectIdOf(draft),
            id: uuid(),
            revision: 0,
            title: draft.title + '（恢复副本）',
          }
          result = (await write(fork, fork, '你', uuid())).board
        }
      }
      sessionStorage.removeItem(recoveryKey(active))
      if (result) return result
    }
    if (saved) return saved
    if (preferred) throw Error('找不到这一页')
  }
  const list = await listBoards()
  return (
    (list[0] && (await getBoard(list[0].id))) ||
    (await insertProject('体验设计手记', '', true)).board
  )
}
export function readBoardFile(text: string, name: string): Board {
  const raw = JSON.parse(text)
  const snapshot = raw.snapshot ?? (raw.excalidraw || raw.store ? raw : null)
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    (!snapshot.excalidraw && !snapshot.store)
  )
    throw Error('无法识别画布文件格式')
  const camera = raw.camera ?? raw.view?.camera
  return {
    ...newBoard(
      typeof raw.title === 'string'
        ? raw.title
        : name.replace(/\.(thinkshaper|json)$/i, ''),
      cleanDescription(raw.description),
    ),
    snapshot,
    ...(typeof raw.backgroundColor === 'string' && /^#[0-9a-f]{6}$/i.test(raw.backgroundColor)
      ? { backgroundColor: raw.backgroundColor.toLowerCase() }
      : {}),
    ...(camera &&
    [camera.x, camera.y, camera.z].every(Number.isFinite) &&
    camera.z > 0
      ? { camera }
      : {}),
    conversationStarts: Object.fromEntries(
      Object.entries(raw.conversationStarts || {}).filter(
        ([id, time]) =>
          id.length > 0 &&
          id.length <= 128 &&
          typeof time === 'number' &&
          Number.isFinite(time),
      ),
    ) as Record<string, number>,
    messages: Array.isArray(raw.messages)
      ? raw.messages.filter(
          (m: Message) =>
            m &&
            ['user', 'assistant'].includes(m.role) &&
            typeof m.text === 'string',
        )
      : [],
  }
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

type VersionInfo = { id: string; boardId: string; label: string; time: number }
const versionsDB = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('thinkshaper-versions', 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore('content')
    const index = req.result.createObjectStore('index', { keyPath: 'id' })
    index.createIndex('board', 'boardId')
  }
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
export async function listVersions(boardId: string): Promise<VersionInfo[]> {
  const db = await versionsDB
  return new Promise((resolve, reject) => {
    const req = db
      .transaction('index')
      .objectStore('index')
      .index('board')
      .getAll(boardId)
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.time - a.time))
    req.onerror = () => reject(req.error)
  })
}
export async function saveVersion(board: Board, label: string) {
  const db = await versionsDB,
    id = uuid()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['content', 'index'], 'readwrite')
    tx.objectStore('content').put(board, id)
    tx.objectStore('index').put({
      id,
      boardId: board.id,
      label,
      time: Date.now(),
    })
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
export async function getVersion(id: string): Promise<Board | undefined> {
  const db = await versionsDB
  return new Promise((resolve, reject) => {
    const req = db.transaction('content').objectStore('content').get(id)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
