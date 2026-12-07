import type { Board, Message } from './boards'

// Earlier boards stored one conversation without an id.
export const firstConversation = 'main'
export function conversationOf(message: Message) {
  const id = message.conversationId
  return typeof id === 'string' && id.length > 0 && id.length <= 128 ? id : firstConversation
}
export function chatDraftKey(boardId: string, id: string) {
  return 'thinkshaper-draft:' + boardId + (id === firstConversation ? '' : ':' + id)
}

function timestamp(time?: number) {
  return typeof time === 'number' && time > 0 && Number.isFinite(new Date(time).getTime()) ? time : 0
}

export function chatHistory(board: Board) {
  const rows = new Map<string, { id: string; title: string; updated: number }>()
  for (const [id, created] of Object.entries(board.conversationStarts || {}))
    rows.set(id, { id, title: '', updated: timestamp(created) })
  for (const message of board.messages) {
    const id = conversationOf(message)
    const row = rows.get(id) || { id, title: '', updated: 0 }
    if (!row.title && message.role === 'user') row.title = message.text.trim().replace(/\s+/g, ' ').slice(0, 80)
    row.updated = Math.max(row.updated, timestamp(message.time))
    rows.set(id, row)
  }
  return [...rows.values()].sort((a, b) => b.updated - a.updated)
}
