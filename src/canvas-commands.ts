import { createShapeId, toRichText, type Editor } from './canvas/canvas-engine'
import { textFromRichText } from './canvas/canvas-geometry.mjs'
import { layoutMindMap, type Topic } from './canvas/canvas-mind-map'
export type Point = { x: number; y: number }
export function addNote(
  editor: Editor,
  point: Point,
  text = '',
  color = 'yellow',
  edit = true,
) {
  const id = createShapeId()
  editor.api.setActiveTool({ type: 'selection' })
  editor.createShape({
    id,
    type: 'note',
    x: point.x - 96,
    y: point.y - 70,
    props: {
      w: 192,
      h: 140,
      color,
      font: 'sans',
      size: 's',
      richText: toRichText(text),
    },
  })
  editor.select(id)
  if (edit) editor.setEditingShape(id)
  return id
}
export function addMap(
  editor: Editor,
  point: Point,
  title: string,
  branches: { title: string; children?: string[]; folded?: boolean }[],
) {
  const root = createShapeId(),
    id = createShapeId()
  const topics: Topic[] = [{ id: root, parent: null, title }]
  for (const branch of branches) {
    const key = createShapeId()
    topics.push({
      id: key,
      parent: root,
      title: branch.title,
      folded: branch.folded,
    })
    for (const child of branch.children ?? [])
      topics.push({ id: createShapeId(), parent: key, title: child })
  }
  const l = layoutMindMap(topics)
  editor.createShape({
    id,
    type: 'mindmap',
    x: point.x,
    y: point.y + l.top,
    props: { w: l.w, h: l.h, topics },
  })
  return id
}
export function focusShapes(editor: Editor, ids?: string[]) {
  const boxes = (
    ids?.length ? ids : editor.getCurrentPageShapes().map((s) => s.id)
  ).flatMap((id) => editor.getShapePageBounds(id) ?? [])
  if (!boxes.length) return
  const left = Math.min(...boxes.map((b) => b.x)),
    right = Math.max(...boxes.map((b) => b.maxX)),
    top = Math.min(...boxes.map((b) => b.y)),
    bottom = Math.max(...boxes.map((b) => b.maxY))
  const v = editor.getViewportScreenBounds(),
    panel = document.querySelector('.conversation')?.getBoundingClientRect()
  const inset = v.w > 720 ? (panel ? panel.right - v.x + 36 : 82) : 16
  const z = Math.min(
    1.35,
    Math.max(
      0.1,
      Math.min(
        (v.w - inset - 64) / Math.max(1, right - left),
        (v.h - 180) / Math.max(1, bottom - top),
      ),
    ),
  )
  editor.setCamera({
    x: (v.w + inset) / 2 / z - (left + right) / 2,
    y: v.h / 2 / z - (top + bottom) / 2,
    z,
  })
}
export function canvasContext(editor: Editor) {
  const chosen = editor.getSelectedShapeIds()
  const focused = document.querySelector(
    '[data-mind-map]:has([aria-selected="true"])',
  )
  const mapId = focused?.getAttribute('data-mind-map')
  const selected = chosen.length ? chosen : mapId ? [mapId] : []
  const shapes = selected.length
    ? selected.flatMap((id) => editor.getShape(id) ?? [])
    : editor.getCurrentPageShapes()
  return shapes
    .slice(0, 60)
    .map((s) => ({
      id: s.id,
      type: s.type,
      text: (s.type === 'mindmap'
        ? (s.props.topics as Topic[]).map((n) => n.title).join(' / ')
        : textFromRichText(
            s.props.richText as Parameters<typeof textFromRichText>[0],
          ) || String(s.props.name ?? s.meta.rightooSourceTitle ?? '')
      ).slice(0, 1800),
      selected: selected.includes(s.id),
    }))
}
export function sampleBoard(editor: Editor) {
  const p = editor.getViewportPageBounds().center
  editor.run(() => {
    addMap(editor, { x: p.x - 40, y: p.y }, '体验设计', [
      { title: '交互节奏', children: ['创建与展开', '拖动与吸附'] },
      { title: '空间布局', children: ['留白与分组', '画布导航'], folded: true },
      { title: '反馈细节', children: ['选中态', '撤销与恢复'], folded: true },
    ])
    addNote(
      editor,
      { x: p.x - 155, y: p.y - 120 },
      '拖动时，\n手感来自哪里？',
      'yellow',
      false,
    )
    addNote(
      editor,
      { x: p.x - 150, y: p.y + 105 },
      '松开时的反馈，\n也值得单独打磨。',
      'green',
      false,
    )
  })
  editor.select()
  focusShapes(editor)
  if (editor.getViewportScreenBounds().w < 650) {
    const map = editor.getCurrentPageShapes().find((s) => s.type === 'mindmap')
    if (map) {
      const v = editor.getViewportScreenBounds(),
        z = 0.88
      editor.setCamera({ x: 64 / z - map.x, y: v.h / 2 / z - p.y, z })
    }
  }
}
export const fileText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(Error('文件读取失败'))
    r.readAsDataURL(file)
  })
export async function attachFile(editor: Editor, file: File, point: Point) {
  if (file.size > 32 * 1024 * 1024) throw Error('单个附件最大 32 MB')
  const id = createShapeId(),
    data = await fileText(file)
  if (
    ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)
  ) {
    const image = new Image()
    image.src = data
    await image.decode()
    const asset =
      createShapeId() as import('@excalidraw/excalidraw/element/types').FileId
    editor.api.addFiles([
      {
        id: asset,
        mimeType: file.type as 'image/png',
        dataURL: data as import('@excalidraw/excalidraw/types').DataURL,
        created: Date.now(),
      },
    ])
    const w = Math.min(440, image.naturalWidth)
    editor.createShape({
      id,
      type: 'image',
      meta: { workspaceName: file.name, sourceName: file.name },
      x: point.x - w / 2,
      y: point.y - 60,
      props: {
        assetId: asset,
        w,
        h: (w * image.naturalHeight) / image.naturalWidth,
      },
    })
  } else {
    const text =
      /\.(md|txt|csv|log)$/i.test(file.name) || file.type.startsWith('text/')
        ? await file.text()
        : undefined
    editor.createShape({
      id,
      type: 'embed',
      x: point.x - 95,
      y: point.y - 42,
      props: { w: 190, h: 84 },
      meta: {
        documentCard: true,
        rightooSourceTitle: file.name,
        attachment: { name: file.name, data, text },
      },
    })
  }
  return id
}
