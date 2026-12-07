import { noteCovers } from './excalidraw-note-covers.mjs'
import { restoreElements } from '@excalidraw/excalidraw'
import { migrateLegacyRecords, pageRecords, sceneRecords } from './excalidraw-records.mjs'
import { nativeId, shapeElements } from './excalidraw-shapes.mjs'
import { migrateArrowBindings } from './excalidraw-bindings.mjs'
import { validateShape } from './canvas-record-schema.mjs'
import { layoutFixedCanvasText } from './canvas-fixed-text-layout.mjs'
import { compactDocumentCards } from './canvas-document-card-layout.mjs'
import { migrateMarkdownCard } from './note-document'

function validateFiles(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    throw new Error('Invalid canvas assets')
  }
  for (const [id, file] of Object.entries(files)) {
    if (
      id !== file.id ||
      typeof file.mimeType !== 'string' ||
      typeof file.dataURL !== 'string' ||
      !/^(data:image\/|https?:\/\/)/i.test(file.dataURL)
    ) {
      throw new Error('Invalid canvas image')
    }
  }
  return files
}
function migrateCard(record) {
  const data = record.meta.attachment?.data
  if (record.type === 'video' && !record.meta.documentCard) {
    return { ...record, meta: { ...record.meta, documentCard: true } }
  }
  if (record.type === 'embed' && data?.startsWith('data:video/')) {
    return { ...record, type: 'video', props: { ...record.props, h: record.props.w * 9 / 16 + 32 } }
  }
  return migrateMarkdownCard(record)
}
function nativeSnapshot(snapshot, palette) {
  const saved = snapshot.excalidraw
  if (
    saved.version !== 1 ||
    !Array.isArray(saved.pages) ||
    !saved.pages.length ||
    !saved.scenes ||
    !saved.pages.some((page) => page.id === saved.pageId)
  ) {
    throw new Error('Invalid canvas pages')
  }
  const scenes = {},
    ids = new Set()
  for (const page of saved.pages) {
    if (typeof page.id !== 'string' || typeof page.name !== 'string' || ids.has(page.id)) {
      throw new Error('Invalid canvas page')
    }
    ids.add(page.id)
    const scene = saved.scenes[page.id],
      elementIds = new Set()
    if (!scene || !Array.isArray(scene.elements) || !Array.isArray(scene.groups)) {
      throw new Error('Invalid canvas scene')
    }
    for (const e of scene.elements) {
      if (
        typeof e.id !== 'string' ||
        elementIds.has(e.id) ||
        !['x', 'y', 'width', 'height', 'angle'].every((key) => Number.isFinite(e[key]))
      ) {
        throw new Error('Invalid canvas element')
      }
      elementIds.add(e.id)
      if (e.customData?.rightoo?.shape) {
        validateShape(e.customData.rightoo.shape)
      }
    }
    // Older boards used an embeddable link to host the topic tree.
    const frameIds = new Map(scene.elements.filter(e => e.type === 'frame').map(e => [nativeId(e.id), e.id]))
    const normalized = scene.elements.map(e => {
      const frameId = e.frameId && frameIds.get(nativeId(e.frameId))
      const element = frameId && e.frameId !== frameId ? { ...e, frameId } : e
      return element.customData?.rightoo?.shape?.type === 'mindmap'
        ? { ...element, type: 'rectangle', link: null, strokeColor: 'transparent', backgroundColor: 'transparent' }
        : element
    })
    const elements = restoreElements(normalized, null, {
      repairBindings: false,
      refreshDimensions: false
    })
    if (elements.length !== scene.elements.length) {
      throw new Error('Canvas contains an unsupported element')
    }
    const groups = scene.groups.map(validateShape)
    const records = sceneRecords(elements, groups, page.id)
    const replacements = new Map()
    for (const element of elements) {
      if (element.isDeleted || element.type !== 'embeddable') continue
      const record = records.get(nativeId(element.id))
      if (!record) continue
      const note = migrateCard(record)
      if (note !== record) replacements.set(element.id, shapeElements(note, records, palette, elements))
    }
    const migrated = replacements.size ? elements.flatMap(el => replacements.get(el.id) || el) : elements
    scenes[page.id] = { elements: noteCovers(compactDocumentCards(layoutFixedCanvasText(migrated))), groups }
  }
  return {
    pages: saved.pages,
    pageId: saved.pageId,
    pageScenes: scenes,
    files: validateFiles(saved.files),
    legacySnapshot: snapshot.legacySnapshot
  }
}
export function prepareCanvasSnapshot(snapshot, palette) {
  if (snapshot.excalidraw) {
    return nativeSnapshot(snapshot, palette)
  }
  const old = migrateLegacyRecords(snapshot),
    files = {},
    pageScenes = {}
  for (const asset of old.assets) {
    if (asset.type === 'image') {
      files[asset.id] = {
        id: asset.id,
        dataURL: asset.props.src,
        mimeType: asset.props.mimeType || 'image/png',
        created: 0
      }
    }
    if (asset.type === 'video') {
      for (const shape of old.records.values()) {
        if (shape.props.assetId === asset.id) {
          shape.props.url = asset.props.src
        }
      }
    }
  }
  validateFiles(files)
  for (const page of old.pages) {
    const records = new Map(pageRecords(old.records, page.id).map((s) => [s.id, s]))
    const elements = [...records.values()].flatMap((s) => shapeElements(migrateCard(s), records, palette))
    for (const e of elements) {
      if (e.type === 'image' && !files[e.fileId]) {
        throw new Error('Canvas image asset is missing')
      }
    }
    pageScenes[page.id] = {
      elements: noteCovers(compactDocumentCards(migrateArrowBindings(elements, old.bindings))),
      groups: [...records.values()].filter((s) => s.type === 'group')
    }
  }
  return { pages: old.pages, pageId: old.pages[0].id, pageScenes, files, legacySnapshot: snapshot }
}
