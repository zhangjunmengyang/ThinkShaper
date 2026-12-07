import { exportToCanvas, exportToSvg, getCommonBounds } from '@excalidraw/excalidraw'
import { exportCanvasElements } from './canvas-export-elements.mjs'
import { composeCanvasExport } from './canvas-export-composition.mjs'
import { Box, pointBounds, shapeTransform } from './canvas-geometry.mjs'
import { localBounds, boundsCorners } from './excalidraw-records.mjs'
import { ownerId } from './excalidraw-shapes.mjs'
import { paintPaperShadows, addPaperShadowsToSvg } from './canvas-paper-material.mjs'
import { paintCanvasRegions, addCanvasRegionsToSvg } from './canvas-region-material.mjs'
import {
  noteHighlightPaths,
  paintNoteHighlights,
  addNoteHighlightsToSvg
} from './canvas-note-highlights.mjs'

export class ExcalidrawViewport {
  getCamera() {
    return { ...this.camera }
  }
  getZoomLevel() {
    return this.camera.z
  }
  setCamera(camera, { moving = false } = {}) {
    const rasterZoom = (this.rasterZoom ??= this.camera.z)
    const reuseRaster = moving && camera.z <= rasterZoom * 1.25
    if (!reuseRaster) {
      this.rasterZoom = camera.z
    }
    this.camera = { ...camera }
    this.api.updateScene({
      appState: {
        scrollX: camera.x,
        scrollY: camera.y,
        zoom: { value: camera.z },
        shouldCacheIgnoreZoom: reuseRaster
      }
    })
    this.notify('session')
  }
  stopCameraAnimation() {
    /* Camera animation is owned by CanvasDirector. */
  }
  finishCameraMotion() {
    this.rasterZoom = undefined
    if (this.api.getAppState().shouldCacheIgnoreZoom) {
      this.api.updateScene({ appState: { shouldCacheIgnoreZoom: false } })
    }
  }
  getViewportScreenBounds() {
    const r = this.container.getBoundingClientRect()
    return new Box(r.x, r.y, r.width, r.height)
  }
  getViewportPageBounds() {
    const r = this.getViewportScreenBounds(),
      c = this.camera
    return new Box(-c.x, -c.y, r.w / c.z, r.h / c.z)
  }
  updateViewportScreenBounds() {
    this.api.refresh()
  }
  pageToScreen(p) {
    const r = this.getViewportScreenBounds(),
      c = this.camera
    return { x: (p.x + c.x) * c.z + r.x, y: (p.y + c.y) * c.z + r.y }
  }
  screenToPage(p) {
    const r = this.getViewportScreenBounds(),
      c = this.camera
    return { x: (p.x - r.x) / c.z - c.x, y: (p.y - r.y) / c.z - c.y }
  }
  getShapePageTransform(value) {
    const s = this.getShape(value)
    return s ? shapeTransform(s, this.records) : null
  }
  getPointInShapeSpace(shape, point) {
    return this.getShapePageTransform(shape).invertPoint(point)
  }
  getShapeGeometry(value) {
    const s = this.getShape(value)
    return s ? { bounds: pointBounds(localBounds(s, this.records)) } : null
  }
  getShapePageBounds(value) {
    const s = this.getShape(value)
    return s ? pointBounds(boundsCorners(s, this.records)) : null
  }
  getCurrentPageBounds() {
    const boxes = this.getCurrentPageShapes()
      .filter((s) => s.type !== 'group')
      .map((s) => this.getShapePageBounds(s))
    return boxes.length ? Box.Common(boxes) : null
  }
  getShapeAtPoint(point) {
    return [...this.records.values()]
      .toReversed()
      .find((s) => this.getShapePageBounds(s)?.containsPoint(point))
  }
  zoomToFit() {
    this.api.scrollToContent(
      this.elements.filter((e) => !e.isDeleted),
      { fitToContent: true, animate: false }
    )
  }
  async toImage(ids, options = {}) {
    const included = this.getShapeAndDescendantIds(ids)
    const elements = this.elements.filter((e) => !e.isDeleted && included.has(ownerId(e)))
    if (!elements.length) {
      throw new Error('Canvas has no content to export')
    }
    const appState = {
      ...this.api.getAppState(),
      exportBackground: options.background !== false,
      exportWithDarkMode: false,
      viewBackgroundColor: this.palette().white
    }
    const [x, y, maxX, maxY] = getCommonBounds(elements)
    const composition = options.compose
      ? composeCanvasExport({
          bounds: { x, y, w: Math.max(1, maxX - x), h: Math.max(1, maxY - y) },
          density: options.density ?? 2
        })
      : null
    const bounds =
      composition?.bounds ||
      options.bounds ||
      new Box(x, y, maxX - x, maxY - y).expandBy(options.padding ?? 24)
    const scale = composition?.scale || options.scale || 1,
      width = Math.max(1, Math.ceil(bounds.w * scale)),
      height = Math.max(1, Math.ceil(bounds.h * scale))
    const files = { ...this.files }
    const args = {
      elements: exportCanvasElements(elements, this.container, this.palette(), files),
      files,
      appState: { ...appState, exportEmbedScene: false },
      exportPadding: 0
    }
    const clipFrames =
      appState.frameRendering?.enabled !== false && appState.frameRendering?.clip !== false
    const measure = document.createElement('canvas').getContext('2d')
    const highlights = measure ? noteHighlightPaths(elements, this.palette(), measure) : []
    if (options.format === 'svg') {
      const svg = await exportToSvg({
        ...args,
        appState: { ...appState, exportBackground: false, exportEmbedScene: false }
      })
      addPaperShadowsToSvg(svg, elements, {
        x,
        y,
        ink: this.palette().ink,
        clipFrames
      })
      if (appState.frameRendering?.enabled !== false) {
        addCanvasRegionsToSvg(svg, elements, { x, y, palette: this.palette() })
      }
      addNoteHighlightsToSvg(svg, highlights, elements, {
        x,
        y,
        clipFrames
      })
      svg.setAttribute('viewBox', `${bounds.x - x} ${bounds.y - y} ${bounds.w} ${bounds.h}`)
      if (options.background !== false) {
        const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
        for (const [key, value] of Object.entries({
          x: bounds.x - x,
          y: bounds.y - y,
          width: bounds.w,
          height: bounds.h,
          fill: appState.viewBackgroundColor
        })) {
          background.setAttribute(key, String(value))
        }
        svg.prepend(background)
      }
      svg.setAttribute('width', String(width))
      svg.setAttribute('height', String(height))
      return { blob: new Blob([svg.outerHTML], { type: 'image/svg+xml' }), width, height }
    }
    const source = await exportToCanvas({
      ...args,
      appState: { ...appState, exportBackground: false },
      getDimensions: (w, h) => ({
        width: Math.max(1, Math.ceil(w * scale)),
        height: Math.max(1, Math.ceil(h * scale)),
        scale
      })
    })
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('Canvas export is unavailable')
    }
    if (options.background !== false) {
      context.fillStyle = this.palette().white
      context.fillRect(0, 0, width, height)
    }
    if (appState.frameRendering?.enabled !== false) {
      paintCanvasRegions(context, elements, {
        x: -bounds.x * scale,
        y: -bounds.y * scale,
        scale,
        palette: this.palette()
      })
    }
    paintPaperShadows(context, elements, {
      includeDocuments: true,
      x: -bounds.x * scale,
      y: -bounds.y * scale,
      scale,
      ink: this.palette().ink,
      clipFrames
    })
    context.drawImage(source, (x - bounds.x) * scale, (y - bounds.y) * scale)
    context.globalCompositeOperation = 'multiply'
    paintNoteHighlights(context, highlights, elements, {
      x: -bounds.x * scale,
      y: -bounds.y * scale,
      scale,
      zoom: Infinity,
      clipFrames
    })
    context.globalCompositeOperation = 'source-over'
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(new Error('Canvas export failed'))),
        'image/png'
      )
    )
    return { blob, width, height }
  }
}
