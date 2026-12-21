import test from 'node:test'
import assert from 'node:assert/strict'
import { createNavigation } from '../../src/editor/canvas/navigation.ts'
import { indexEdges, visibleRows } from '../../src/editor/canvas/spatial-index.ts'
import { resourceFormat, isLive } from '../../src/core/resources.mjs'

test('A tall card crossing the viewport does not pull intervening short cards into the DOM', () => {
  const list = Array.from({ length: 10000 }, (_, id) => ({
    n: { id },
    b: { x: (id % 4) * 160, y: id * 10, w: 130, h: id === 0 ? 100000 : 80 },
  }))
  for (const top of [-30, 400, 75000, 99999]) {
    for (const buffer of [0, 130]) {
      const bounds = { left: 0, right: 310, top, bottom: top + 550 }
      const expected = list.filter(
        ({ b }) =>
          b.x <= bounds.right + buffer &&
          b.y <= bounds.bottom + buffer &&
          b.y + b.h >= top - buffer,
      )
      assert.deepEqual(visibleRows(list, 100000, bounds, buffer), expected)
    }
  }
})
test('A link is indexed at both ends and drawn only once', () => {
  const { attached, directed } = indexEdges([
    { id: 'a' },
    { id: 'b', from: 'a', links: [{ from: 'c', label: 'see' }] },
  ])
  assert.equal(attached.get('a')[0], attached.get('b')[0])
  assert.equal(attached.get('b')[1], attached.get('c')[0])
  assert.equal(attached.get('c')[0].label, 'see')
  assert.deepEqual(directed, new Set(['a|b', 'c|b']))
})
test('Navigation is scoped to an editor. Travelling back reuses the original card bounds once', () => {
  const rect = { width: 300 }
  const board = { id: 'root' },
    child = { id: 'child', parent: 'root' }
  const a = createNavigation(
    () => rect,
    () => false,
  )
  const b = createNavigation(
    () => rect,
    () => false,
  )
  a.cameras.set(board.id, { w: 300 })
  a.visit(board, child)
  assert.equal(b.cameras.size, 0)
  assert.equal(b.take(child.id), undefined)
  assert.deepEqual(a.take(child.id), { id: child.id, rect, back: false })
  assert.equal(a.take(child.id), undefined)
  a.visit(child, board)
  assert.deepEqual(a.take(board.id), { id: board.id, rect, back: true })
  b.visit(child, board)
  assert.equal(b.take(board.id), undefined)
  const quiet = createNavigation(
    () => rect,
    () => true,
  )
  quiet.visit(board, child)
  assert.equal(quiet.take(child.id), undefined)
})
test('Preview policy follows the final file extension and has a non-live fallback', () => {
  assert.deepEqual(resourceFormat('abc/示意.HTM'), {
    renderer: 'html',
    mime: 'text/html',
    live: true,
  })
  assert.equal(resourceFormat('a.jpg').mime, 'image/jpeg')
  assert.equal(resourceFormat('a.html.bak').renderer, 'text')
  assert.equal(isLive({ kind: 'file', path: 'a.webm' }), true)
  assert.equal(isLive({ kind: 'note', path: 'a.htm' }), false)
  assert.equal(isLive({ kind: 'file' }), false)
})
