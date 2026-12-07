import { noteCoverLabels } from './note-cover-labels.mjs'
import { paintPaperShadows, isPaperNote } from './canvas-paper-material.mjs'

export function isCanvasCard(element) {
  const shape = element.customData?.rightoo?.shape
  return !element.isDeleted && (shape?.type === 'mindmap' || shape?.meta?.documentCard)
}

export function scenePlanes(container) {
  let host = container.querySelector(':scope > .scene-planes')
  if (!host) {
    host = document.createElement('div')
    host.className = 'scene-planes'
    container.append(host)
  }
  return host
}

const scenes = new WeakMap()

function begin(canvas, elements, base, visible, redraw) {
  const container = canvas.closest('.excalidraw')
  if (!container) return
  let scene = scenes.get(container)
  if (!scene) {
    scene = { planes: new Map(), host: scenePlanes(container) }
    scenes.set(container, scene)
  }
  scene.redraw = redraw
  const slots = new Map(),
    used = new Set()
  let slot = -1,
    index = 0
  for (const element of elements.values()) {
    if (element.isDeleted) continue
    if (isCanvasCard(element)) slot = index * 2
    else if (slot >= 0 && !element.containerId) {
      slots.set(element.id, slot + 1)
    }
    index++
  }
  for (const element of visible) if (slots.has(element.id)) used.add(slots.get(element.id))
  for (const [id, context] of scene.planes) {
    if (!used.has(id)) {
      context.canvas.remove()
      scene.planes.delete(id)
    } else {
      context.resetTransform()
      context.clearRect(0, 0, context.canvas.width, context.canvas.height)
    }
  }
  const initialized = new Set()
  return (element) => {
    const key = slots.get(element.id)
    if (key === undefined) return base
    let context = scene.planes.get(key)
    if (!context) {
      const plane = document.createElement('canvas')
      plane.dataset.scenePlane = String(key)
      plane.style.zIndex = String(key)
      plane.setAttribute('aria-hidden', 'true')
      scene.host.append(plane)
      context = plane.getContext('2d')
      scene.planes.set(key, context)
    }
    if (!initialized.has(key)) {
      const target = context.canvas
      if (target.width !== canvas.width) target.width = canvas.width
      if (target.height !== canvas.height) target.height = canvas.height
      target.style.width = canvas.style.width
      target.style.height = canvas.style.height
      context.setTransform(base.getTransform())
      context.filter = base.filter
      initialized.add(key)
    }
    return context
  }
}

export function updateElevation(container, lift, ink) {
  const scene = scenes.get(container.querySelector('.excalidraw'))
  if (scene) {
    if (scene.ink === ink && scene.lift?.size === lift.size &&
        [...lift].every(([id, height]) => scene.lift.get(id) === height)) return
    scene.lift = lift
    scene.ink = ink
    scene.redraw()
  }
}

function paper(element, context, state) {
  if (!isPaperNote(element)) return
  const transform = context.getTransform(),
    scale = transform.a
  const scene = scenes.get(context.canvas.closest('.excalidraw'))
  paintPaperShadows(context, [element], {
    x: transform.e + scale * state.scrollX,
    y: transform.f + scale * state.scrollY,
    scale,
    ink: scene?.ink || '#292733',
    lift: scene?.lift,
    clipFrames: false
  })
}
// Draw interaction chrome once above the composite scene. The original canvas
// still handles native input beneath the interactive DOM topics.
const foregrounds = new WeakMap()
const visibleHandles = new WeakMap()
function foreground(input) {
  const host = input.closest('.excalidraw')
  if (!host) return input
  let canvas = foregrounds.get(input)
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.className = 'scene-interaction-overlay'
    canvas.setAttribute('aria-hidden','true')
    host.append(canvas)
    foregrounds.set(input, canvas)
  }
  if (canvas.width !== input.width) canvas.width = input.width
  if (canvas.height !== input.height) canvas.height = input.height
  visibleHandles.delete(canvas)
  return canvas
}
function handles(canvas, state, rects) {
  visibleHandles.set(canvas, {rects, x:state.scrollX, y:state.scrollY, z:state.zoom.value})
}
export function overHandle(host, event) {
  const canvas = host.querySelector('.scene-interaction-overlay')
  const handles = visibleHandles.get(canvas)
  if (!handles) return false
  const bounds = canvas.getBoundingClientRect()
  const x = (event.clientX-bounds.left)/handles.z-handles.x
  const y = (event.clientY-bounds.top)/handles.z-handles.y
  const tolerance = 2/handles.z
  return Object.values(handles.rects).some(r => r && x >= r[0]-tolerance && x <= r[0]+r[2]+tolerance && y >= r[1]-tolerance && y <= r[1]+r[3]+tolerance)
}
globalThis.__thinkshaperRender = { begin, paper, foreground, handles, noteCoverLabels }

// The native interaction canvas receives gestures over ink covering a DOM card.
export function routeOccludedPointer(host, event) {
  const world = event.target.closest?.('.map-world')
  if (!world) return
  const forward = () => {
    const target = host.querySelector('canvas.interactive')
    if (!target) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.type !== 'click') target.dispatchEvent(new event.constructor(event.type, event))
  }
  if (event.type === 'pointerdown' && overHandle(host, event)) return forward()
  for (const canvas of host.querySelectorAll('canvas[data-scene-plane]')) {
    if (Number(canvas.dataset.scenePlane) <= Number(world.style.zIndex)) continue
    const bounds = canvas.getBoundingClientRect()
    const x = Math.floor(((event.clientX - bounds.left) * canvas.width) / bounds.width)
    const y = Math.floor(((event.clientY - bounds.top) * canvas.height) / bounds.height)
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue
    if (canvas.getContext('2d').getImageData(x, y, 1, 1).data[3] < 36) continue
    return forward()
  }
}
