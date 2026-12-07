import { noteDocumentParts } from './canvas/note-document'
import { centeredPlacement } from './canvas/region-placement'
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
  const note = noteDocumentParts(text)
  const { x, y, parentId } = centeredPlacement(editor, point, 192, 140)
  editor.createShape({
    id,
    meta: note.meta,
    type: 'note',
    x, y, parentId,
    props: {
      w: 192,
      h: 140,
      color,
      font: 'sans',
      size: 's',
      ...note.props,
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
export function canvasWorkArea(editor: Editor) {
  const view = editor.getViewportScreenBounds()
  const leftPanel = document
    .querySelector('.conversation,.outline')
    ?.getBoundingClientRect()
  const tools = document.querySelector('.canvas-tools')?.getBoundingClientRect()
  const nav = document.querySelector('.workspace-nav')?.getBoundingClientRect()
  const left =
    view.w > 720 ? (leftPanel?.right ?? nav?.right ?? view.x) + 16 : view.x + 16
  const right = (tools?.left ?? view.maxX) - 12
  return {
    left,
    right,
    centerX: (left + right) / 2,
    width: Math.max(1, right - left),
  }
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
    area = canvasWorkArea(editor)
  const z = Math.min(
    1.35,
    Math.max(
      0.1,
      Math.min(
        (area.width - 32) / Math.max(1, right - left),
        (v.h - 180) / Math.max(1, bottom - top),
      ),
    ),
  )
  editor.setCamera({
    x: (area.centerX - v.x) / z - (left + right) / 2,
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
  return shapes.slice(0, 60).map((s) => ({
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
      '# 拖动时，手感来自哪里？\n\n> 观察便签被拿起、移动和放下时的反馈。',
      'yellow',
      false,
    )
    addNote(
      editor,
      { x: p.x - 150, y: p.y + 105 },
      '# 松开时的反馈\n\n> 让人一眼看清便签最终落在哪里。',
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
        area = canvasWorkArea(editor)
      const firstLevel = layoutMindMap(
        map.props.topics as Topic[],
      ).boxes.filter((b) => b.depth <= 1)
      const width = Math.max(...firstLevel.map((b) => b.x + b.w)) + 18
      const z = Math.min(0.88, area.width / width)
      editor.setCamera({
        x: (area.centerX - v.x) / z - map.x - width / 2,
        y: v.h / 2 / z - p.y,
        z,
      })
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
const mediaTypes: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg',
}
function fittedMedia(width: number, height: number) {
  const scale = Math.min(1, 440 / width, 320 / height)
  return { w: width * scale, h: height * scale }
}
async function videoSize(file: File): Promise<{w: number; h: number}> {
  const url = URL.createObjectURL(file)
  const probe = document.createElement('video')
  try {
    return await new Promise(resolve => {
      const done = () => {
        clearTimeout(timer)
        resolve(probe.videoWidth && probe.videoHeight
          ? fittedMedia(probe.videoWidth, probe.videoHeight) : { w: 384, h: 216 })
      }
      const timer = setTimeout(done, 2500)
      probe.onloadedmetadata = probe.onerror = done
      probe.preload = 'metadata'
      probe.src = url
    })
  } finally {
    probe.onloadedmetadata = probe.onerror = null
    probe.removeAttribute('src')
    probe.load()
    URL.revokeObjectURL(url)
  }
}
export async function attachFile(editor: Editor, file: File, point: Point) {
  if (file.size > 32 * 1024 * 1024) throw Error('单个附件最大 32 MB')
  const id = createShapeId()
  const inferred = mediaTypes[file.name.split('.').at(-1)?.toLowerCase() || '']
  const mime = (!file.type || file.type === 'application/octet-stream') && inferred ? inferred : file.type
  const typedFile = mime === file.type ? file : new File([file], file.name, { type: mime })
  const data = await fileText(typedFile)
  if (mime.startsWith('image/')) {
    const image = new Image()
    image.src = data
    try { await image.decode() } catch { throw Error('无法解码这张图片，请换用 PNG、JPEG 或 WebP') }
    const asset =
      createShapeId() as import('@excalidraw/excalidraw/element/types').FileId
    editor.api.addFiles([
      {
        id: asset,
        mimeType: mime as 'image/png',
        dataURL: data as import('@excalidraw/excalidraw/types').DataURL,
        created: Date.now(),
      },
    ])
    const { w, h } = fittedMedia(image.naturalWidth, image.naturalHeight)
    const { x, y, parentId } = centeredPlacement(editor, point, w, h)
    editor.createShape({
      id,
      type: 'image',
      meta: { workspaceName: file.name, sourceName: file.name },
      x, y, parentId,
      props: {
        assetId: asset,
        w,
        h,
      },
    })
  } else if (mime.startsWith('video/')) {
    const { w, h } = await videoSize(typedFile)
    const { x, y, parentId } = centeredPlacement(editor, point, w, h + 32)
    editor.createShape({
      id, type: 'video', x, y, parentId,
      props: { w, h: h + 32 },
      meta: { documentCard: true, rightooSourceTitle: file.name, attachment: { name: file.name, data } },
    })
  } else {
    const text =
      /\.(md|txt|csv|log)$/i.test(file.name) || file.type.startsWith('text/')
        ? await file.text()
        : undefined
    const { x, y, parentId } = centeredPlacement(editor, point, 190, 84)
    editor.createShape({
      id, type: 'embed', x, y, parentId,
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

export function placeDrawing(
  editor: Editor,
  kind: 'text' | 'rectangle' | 'arrow' | 'frame',
  at: Point,
) {
  if (editor.getInstanceState().isReadonly) return
  const id = createShapeId()
  const width = kind === 'frame' ? 320 : kind === 'arrow' ? 100 : 160
  const height =
    kind === 'frame'
      ? 200
      : kind === 'rectangle'
        ? 100
        : kind === 'arrow'
          ? 36
          : 28
  const type = kind === 'rectangle' ? 'geo' : kind
  const { x, y, parentId, w, h } = centeredPlacement(editor, at, width, height, kind === 'frame')
  const props =
    kind === 'arrow'
      ? { start: { x: 0, y: h }, end: { x: w, y: 0 }, dash: 'solid' }
      : kind === 'text'
        ? { w, size: 's', font: 'sans', richText: toRichText('文字') }
        : kind === 'frame' ? { w, h, name: '区域' } : { w, h, dash: 'solid' }
  editor.api.setActiveTool({ type: 'selection' })
  editor.createShape({ id, type, x, y, parentId, props })
  editor.select(id)
  if (kind === 'text') editor.setEditingShape(id)
}
