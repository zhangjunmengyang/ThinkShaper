import { noteCovers } from './excalidraw-note-covers.mjs'
import { arrangeScene, CaptureUpdateAction, hashElementsVersion, newElementWith } from '@excalidraw/excalidraw'
import { createShapeId } from './canvas-geometry.mjs'
import { completeShape, shapeUtils, validateShape } from './canvas-record-schema.mjs'
import { sceneRecords } from './excalidraw-records.mjs'
import { shapeElements, nativeId, ownerId } from './excalidraw-shapes.mjs'
import { canvasPalette } from './canvas-palette'
import { ExcalidrawTransactions } from './excalidraw-transactions.mjs'
import { prepareCanvasSnapshot } from './excalidraw-persistence.mjs'
import { moveBoundArrows } from './excalidraw-bindings.mjs'

export class ExcalidrawEditor extends ExcalidrawTransactions {
  constructor(api, container) {
    super()
    this.api = api
    this.container = container
    this.elements = []
    this.files = {}
    this.records = new Map()
    this.pages = [{ id: 'page:page', name: 'Canvas' }]
    this.pageId = 'page:page'
    this.pageScenes = {}
    this.groups = []
    this.listeners = new Set()
    this.changeHandlers = new Set()
    this.deleteHandlers = new Set()
    this.marks = new Map()
    this.camera = { x: 0, y: 0, z: 1 }
    this.selected = []
    this.readonly = false
    this.revision = 0
    this.batch = 0
    this.shapeUtils = shapeUtils
    this.store = {
      editor: this,
      schema: { types: { shape: { validate: validateShape } } },
      listen: (fn, options = {}) => {
        const item = { fn, scope: options.scope }
        this.listeners.add(item)
        return () => this.listeners.delete(item)
      }
    }
    this.sideEffects = {
      registerAfterChangeHandler: (_type, fn) => {
        this.changeHandlers.add(fn)
        return () => this.changeHandlers.delete(fn)
      },
      registerAfterDeleteHandler: (_type, fn) => {
        this.deleteHandlers.add(fn)
        return () => this.deleteHandlers.delete(fn)
      }
    }
    this.user = { updateUserPreferences: () => {} }
    this.fonts = { loadRequiredFontsForCurrentPage: () => document.fonts.ready }
  }
  notify(scope) {
    this.revision++
    for (const l of this.listeners) {
      if (!l.scope || l.scope === scope || l.scope === 'all') {
        l.fn()
      }
    }
  }
  receive(elements, state, files) {
    if (this.disposed) {
      return
    }
    const stamp = hashElementsVersion(elements)
    const documentChanged = stamp !== this.documentStamp
    if ((documentChanged || this.editing) && !state.editingTextElement) {
      const normalized = noteCovers(elements)
      if (normalized !== elements) {
        // The native editor may just have committed a multi-line paste. Publish
        // the title and body together before the workspace takes its snapshot.
        queueMicrotask(() => {
          if (this.disposed || this.api.getAppState().editingTextElement) return
          const live = this.api.getSceneElementsIncludingDeleted()
          const next = live === elements ? normalized : noteCovers(live)
          if (next !== live) this.api.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.EVENTUALLY })
        })
        return
      }
    }
    this.documentStamp = stamp
    const filesChanged = Object.entries(files).some(([id, file]) => {
      const old = this.files[id]
      return !old || old.dataURL !== file.dataURL || old.mimeType !== file.mimeType
    })
    this.elements = elements
    if (filesChanged) this.files = { ...this.files, ...files }
    const camera = { x: state.scrollX, y: state.scrollY, z: state.zoom.value }
    const selected = this.selectionSource === state.selectedElementIds && !documentChanged ? this.selected : elements
      .filter((e) => !e.isDeleted && !e.containerId && state.selectedElementIds[e.id])
      .map((e) => nativeId(e.id))
    this.selectionSource = state.selectedElementIds
    const sessionChanged =
      camera.x !== this.camera.x || camera.y !== this.camera.y || camera.z !== this.camera.z ||
      selected.length !== this.selected.length || selected.some((id, i) => id !== this.selected[i])
    this.camera = camera
    this.selected = selected
    this.editing = state.editingTextElement
      ? nativeId(state.editingTextElement.containerId || state.editingTextElement.id)
      : null
    if (documentChanged) {
      const before = this.records
      this.records = sceneRecords(elements, this.groups, this.pageId)
      for (const [id, previous] of before) {
        const next = this.records.get(id)
        if (!next) {
          this.deleteHandlers.forEach((fn) => fn(previous))
        } else if (this.changeHandlers.size && JSON.stringify(previous) !== JSON.stringify(next)) {
          this.changeHandlers.forEach((fn) => fn(previous, next))
        }
      }
      this.notify('document')
    }
    if (filesChanged && !documentChanged) {
      this.notify('document')
    }
    if (sessionChanged) {
      this.notify('session')
    }
  }
  palette() {
    return canvasPalette(this, 'light')
  }
  arrangeShape(id, action) {
    const shape = this.getShape(id)
    if (!shape || shape.isLocked || this.readonly) return
    const element = this.elements.find((e) => !e.containerId && ownerId(e) === id)
    if (!element) return
    const state = { ...this.api.getAppState(), selectedElementIds: { [element.id]: true } }
    const elements = arrangeScene[action](this.elements, state)
    this.api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
  }
  pickUp(elementId, nativeGesture) {
    const state = this.api.getAppState()
    if (this.readonly || state.viewModeEnabled || state.activeTool.type !== 'selection') return
    const scene = this.api.getSceneElementsIncludingDeleted()
    const raw = scene.find(e => e.id === elementId && !e.isDeleted)
    const hit = raw?.containerId ? scene.find(e => e.id === raw.containerId) : raw
    if (!hit || hit.locked || hit.type === 'frame') return
    const selection = nativeGesture && state.selectedElementIds[hit.id]
      ? state.selectedElementIds : { [hit.id]: true }
    const picked = new Set(scene.filter(e =>
      !e.isDeleted && !e.locked && e.type !== 'frame' && selection[e.id]
    ).map(e => e.id))
    const moves = e => !e.isDeleted && picked.has(e.containerId || e.id)

    // Regions are painted underneath the objects they contain. Keep membership
    // intact while lifting the actual paper, with its caption, above other ink.
    let behind = false
    let needsLift = false
    for (const element of scene) {
      if (moves(element)) behind = true
      else if (behind && !element.isDeleted && element.type !== 'frame') {
        needsLift = true
        break
      }
    }
    if (!needsLift) return
    const lifted = new Map()
    const rest = []
    for (const element of scene) {
      if (moves(element)) lifted.set(element.id, { ...element })
      else rest.push(element)
    }
    const ordered = rest.concat([...lifted.values()])
    arrangeScene.syncMovedIndices(ordered, lifted)
    this.api.updateScene({
      elements: ordered,
      captureUpdate: nativeGesture ? CaptureUpdateAction.EVENTUALLY : CaptureUpdateAction.IMMEDIATELY
    })
  }
  getContainer() {
    return this.container
  }
  getCurrentPageId() {
    return this.pageId
  }
  getPage(id) {
    return this.pages.find((p) => p.id === id)
  }
  getCurrentPageShapes() {
    return [...this.records.values()]
  }
  getCurrentPageShapeIds() {
    return new Set(this.records.keys())
  }
  getShape(value) {
    return this.records.get(typeof value === 'string' ? value : value?.id)
  }
  getSelectedShapeIds() {
    return [...this.selected]
  }
  getSelectedShapes() {
    return this.selected.map((id) => this.getShape(id)).filter(Boolean)
  }
  getEditingShapeId() {
    return this.editing
  }
  getInstanceState() {
    return { isReadonly: this.readonly }
  }
  updateInstanceState(state) {
    if (state.isReadonly !== undefined) {
      this.readonly = state.isReadonly
      this.api.updateScene({ appState: { viewModeEnabled: this.readonly } })
    }
  }
  getHighestIndexForParent() {
    return 'a1'
  }
  isShapeHidden(id) {
    return !this.records.has(id)
  }
  getShapeAndDescendantIds(ids) {
    const result = new Set(ids)
    for (let size = -1; size !== result.size;) {
      size = result.size
      for (const s of this.records.values()) {
        if (result.has(s.parentId)) {
          result.add(s.id)
        }
      }
    }
    return result
  }
  setCurrentPage(id) {
    if (id === this.pageId) {
      return
    }
    if (!this.getPage(id)) {
      throw new Error('Unknown canvas page')
    }
    this.pageScenes[this.pageId] = { elements: this.elements, groups: this.groups }
    this.pageId = id
    const page = this.pageScenes[id] || { elements: [], groups: [] }
    this.elements = page.elements
    this.groups = page.groups
    this.records = sceneRecords(this.elements, this.groups, id)
    this.commit(CaptureUpdateAction.NEVER)
    this.api.history.clear()
  }
  commit(
    captureUpdate = this.historyPending
      ? CaptureUpdateAction.EVENTUALLY
      : CaptureUpdateAction.IMMEDIATELY
  ) {
    if (this.batch) {
      return
    }
    this.groups = [...this.records.values()].filter((s) => s.type === 'group')
    if (captureUpdate === CaptureUpdateAction.IMMEDIATELY && this.historyBase) {
      // Commit the whole streamed operation; Excalidraw excludes uncommitted previews from explicit captures.
      this.api.updateScene({ elements: this.historyBase, captureUpdate: CaptureUpdateAction.NEVER })
      this.historyBase = null
    }
    this.api.updateScene({ elements: this.elements, captureUpdate })
    this.elements = this.api.getSceneElementsIncludingDeleted()
    this.documentStamp = hashElementsVersion(this.elements)
    this.notify('document')
  }
  run(fn) {
    this.batch++
    try {
      fn()
    } finally {
      this.batch--
      if (!this.batch) {
        this.commit()
      }
    }
  }
  createShape(partial) {
    return this.createShapes([partial])
  }
  createShapes(partials) {
    if (this.readonly) {
      throw new Error('Canvas is read only')
    }
    const changed = []
    for (const p of partials) {
      const s = completeShape({ id: createShapeId(), ...p }, this.pageId)
      if (this.records.has(s.id)) {
        throw new Error('Duplicate canvas object')
      }
      this.records.set(s.id, s)
      changed.push(s.id)
    }
    this.renderRecords(changed)
    this.commit()
    return this
  }
  updateShape(partial) {
    return this.updateShapes([partial])
  }
  updateShapes(partials) {
    if (this.readonly) {
      throw new Error('Canvas is read only')
    }
    const changed = new Set()
    for (const p of partials) {
      const previous = this.getShape(p.id)
      if (!previous) {
        throw new Error('Canvas object is missing')
      }
      const next = completeShape(p, this.pageId, previous)
      this.records.set(p.id, next)
      for (const id of this.getShapeAndDescendantIds([p.id])) {
        changed.add(id)
      }
      this.changeHandlers.forEach((fn) => fn(previous, next))
    }
    this.renderRecords([...changed])
    this.commit()
    return this
  }
  deleteShapes(ids) {
    if (this.readonly) {
      throw new Error('Canvas is read only')
    }
    const removed = this.getShapeAndDescendantIds(ids)
    for (const id of removed) {
      const shape = this.getShape(id)
      this.records.delete(id)
      if (shape) {
        this.deleteHandlers.forEach((fn) => fn(shape))
      }
    }
    this.elements = this.elements.map((e) =>
      removed.has(ownerId(e)) ? newElementWith(e, { isDeleted: true }) : e
    )
    this.commit()
  }
  renderRecords(ids) {
    const changed = new Set(ids),
      next = [],
      emitted = new Set()
    for (const old of this.elements) {
      const id = ownerId(old)
      if (!changed.has(id)) {
        next.push(old)
        continue
      }
      if (!emitted.has(id) && this.records.has(id)) {
        next.push(
          ...shapeElements(this.records.get(id), this.records, this.palette(), this.elements)
        )
        emitted.add(id)
      }
    }
    for (const id of ids) {
      if (!emitted.has(id) && this.records.has(id)) {
        next.push(
          ...shapeElements(this.records.get(id), this.records, this.palette(), this.elements)
        )
      }
    }
    this.elements = moveBoundArrows(next, this.elements)
    this.groups = [...this.records.values()].filter((shape) => shape.type === 'group')
    this.records = sceneRecords(this.elements, this.groups, this.pageId)
  }
  groupShapes(ids, options = {}) {
    const id = options.groupId || createShapeId(),
      parentId = this.getShape(ids[0])?.parentId || this.pageId
    this.records.set(id, completeShape({ id, type: 'group', parentId }, this.pageId))
    for (const child of ids) {
      const s = this.getShape(child)
      if (s) {
        this.records.set(child, { ...s, parentId: id })
      }
    }
    this.renderRecords(ids)
    this.commit()
  }
  select(...ids) {
    const groups = ids.filter((id) => this.getShape(id)?.type === 'group')
    const selected = new Set([...ids, ...this.getShapeAndDescendantIds(groups)])
    this.selected = [...selected].filter((id) => this.getShape(id)?.type !== 'group')
    this.api.updateScene({
      appState: {
        selectedElementIds: Object.fromEntries(
          this.elements
            .filter((e) => !e.isDeleted && selected.has(nativeId(e.id)))
            .map((e) => [e.id, true])
        ),
        selectedGroupIds: Object.fromEntries(
          [...new Set(this.elements.flatMap((e) => e.groupIds || []))]
            .filter((id) => groups.includes(nativeId(id)))
            .map((id) => [id, true])
        )
      }
    })
    this.notify('session')
  }
  setEditingShape(id) {
    this.select(id)
    this.api.setActiveTool({ type: 'selection' })
    // Excalidraw's public API exposes selection, but text editing starts through its canvas gesture.
    requestAnimationFrame(() => {
      const bounds = this.getShapePageBounds(id)
      if (!bounds || this.disposed) {
        return
      }
      const point = this.pageToScreen(bounds.center)
      this.container
        .querySelector('canvas.interactive')
        ?.dispatchEvent(
          new MouseEvent('dblclick', { bubbles: true, clientX: point.x, clientY: point.y })
        )
    })
  }
  load(snapshot) {
    const prepared = prepareCanvasSnapshot(snapshot, this.palette())
    this.historyBase = null
    this.historyPending = false
    Object.assign(this, prepared)
    const page = this.pageScenes[this.pageId]
    this.elements = page.elements
    this.groups = page.groups
    this.records = sceneRecords(this.elements, this.groups, this.pageId)
    this.api.addFiles(Object.values(this.files))
    this.api.updateFrameRendering({ clip: false })
    this.commit(CaptureUpdateAction.NEVER)
    this.api.history.clear()
  }
  snapshot() {
    const scenes = {
      ...this.pageScenes,
      [this.pageId]: { elements: this.elements, groups: this.groups }
    }
    return {
      excalidraw: { version: 1, pageId: this.pageId, pages: this.pages, scenes, files: this.files },
      ...(this.legacySnapshot ? { legacySnapshot: this.legacySnapshot } : {})
    }
  }
  dispose() {
    this.disposed = true
    this.listeners.clear()
  }
}
