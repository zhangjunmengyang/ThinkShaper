import { createNonSecureContextUuid as uuid } from './canvas/uuid'
export type Camera = { x: number; y: number; z: number }
export type Message = { role: 'user' | 'assistant'; text: string }
export type Board = {
  id: string
  title: string
  revision: number
  updated: number
  snapshot?: Record<string, unknown>
  camera?: Camera
  messages: Message[]
}
export const newBoard = (title = '未命名画布'): Board => ({
  id: uuid(),
  title,
  revision: 0,
  updated: Date.now(),
  messages: [],
})
type Summary = Pick<Board, 'id' | 'title' | 'updated'>
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('thinkshaper-boards', 1)
  req.onupgradeneeded = () => {
    for (const name of ['boards', 'index'])
      req.result.createObjectStore(name, { keyPath: 'id' })
  }
  req.onerror = () => reject(req.error)
  req.onsuccess = () => resolve(req.result)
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
  (await read<Summary[]>('index')).sort((a, b) => b.updated - a.updated)
export const getBoard = (id: string) => read<Board | undefined>('boards', id)
async function write(board: Board) {
  const database = await db
  return new Promise<void>((res, rej) => {
    const tx = database.transaction(['boards', 'index'], 'readwrite')
    const boards = tx.objectStore('boards')
    const req = boards.get(board.id)
    let conflict = false
    req.onsuccess = () => {
      if ((req.result?.revision ?? 0) !== board.revision - 1) {
        conflict = true
        tx.abort()
        return
      }
      boards.put(board)
      tx.objectStore('index').put({
        id: board.id,
        title: board.title,
        updated: board.updated,
      })
    }
    tx.oncomplete = () => res()
    tx.onabort = () =>
      rej(
        new Error(
          conflict
            ? '另一窗口已修改此画布。请先导出当前副本。'
            : '保存失败，请导出备份。',
        ),
      )
  })
}
export class BoardSession {
  board: Board
  private dirty = false
  private writing: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  status = '已保存'
  notify = () => {}
  constructor(board: Board) {
    this.board = board
  }
  change(
    patch: Partial<Pick<Board, 'title' | 'snapshot' | 'camera' | 'messages'>>,
  ) {
    this.board = { ...this.board, ...patch }
    this.dirty = true
    if (this.status !== '保存中') {
      this.status = '保存中'
      this.notify()
    }
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = undefined
        void this.flush().catch(() => {})
      }, 100)
  }
  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.writing) return this.writing
    if (!this.dirty) return Promise.resolve()
    this.writing = (async () => {
      try {
        while (this.dirty) {
          this.dirty = false
          const next = {
            ...this.board,
            revision: this.board.revision + 1,
            updated: Date.now(),
          }
          await write(next)
          this.board = {
            ...this.board,
            revision: next.revision,
            updated: next.updated,
          }
        }
        this.status = '已保存'
      } catch (e) {
        this.dirty = true
        this.status = e instanceof Error ? e.message : '保存失败'
        throw e
      } finally {
        this.writing = null
        this.notify()
      }
    })()
    return this.writing
  }
}
export async function initialBoard() {
  const active = localStorage.getItem('thinkshaper-active')
  if (active) {
    const board = await getBoard(active)
    if (board) return board
  }
  const list = await listBoards()
  return (list[0] && (await getBoard(list[0].id))) || newBoard('体验设计手记')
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
    ),
    snapshot,
    ...(camera &&
    [camera.x, camera.y, camera.z].every(Number.isFinite) &&
    camera.z > 0
      ? { camera }
      : {}),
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
