import { strToU8, zipSync, type Zippable } from 'fflate'
import { download, type BoardSession } from './boards'
import { entries } from './files'
import type { Editor } from './canvas/canvas-engine'
export async function exportBoard(
  editor: Editor,
  session: BoardSession,
  format: 'json' | 'zip' | 'png' | 'svg',
) {
  const name = session.board.title.replace(/[\\/:]/g, '-') || '画布'
  const snapshot = {
    ...session.board,
    snapshot: editor.snapshot(),
    camera: editor.getCamera(),
  }
  if (format === 'json') {
    download(
      new Blob([JSON.stringify(snapshot)], { type: 'application/json' }),
      name + '.thinkshaper',
    )
    return
  }
  if (format === 'zip') {
    const files: Zippable = Object.create(null)
    for (const item of entries(editor)) {
      const path = item.path
        .split('/')
        .map((s) => (s === '.' || s === '..' ? '_' + s : s))
        .join('/')
      if (item.kind === 'folder') {
        files[path + '/'] = new Uint8Array()
        continue
      }
      files[path] = item.data
        ? new Uint8Array(await (await fetch(item.data)).arrayBuffer())
        : strToU8(item.text)
    }
    const zip = zipSync(files, { level: 2 })
    download(
      new Blob([Uint8Array.from(zip).buffer], { type: 'application/zip' }),
      name + '.zip',
    )
    return
  }
  const ids = editor.getCurrentPageShapes().map((s) => s.id)
  if (!ids.length) throw Error('画布为空，请先添加内容')
  const { blob } = await editor.toImage(ids, {
    format,
    compose: true,
    background: true,
  })
  download(blob, name + '.' + format)
}
