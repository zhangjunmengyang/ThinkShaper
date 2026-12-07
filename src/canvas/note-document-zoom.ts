import type { Editor } from './canvas-engine'

// The canvas, sheet edges, and incoming document share one virtual camera.
// Only compositor animations change. The editor's saved viewport is untouched.
export function noteDocumentZoom(editor: Editor, panel: HTMLDialogElement, id: string, alreadyOpen: boolean) {
  const paper = editor.elements.find(e => !e.isDeleted && (e.id === id || 'shape:' + e.id === id))
  if (!paper || paper.customData?.rightoo?.shape.type !== 'note') return
  const width = panel.offsetWidth, height = panel.offsetHeight
  if (!width || !height || !paper.width || !paper.height) return
  const engine = editor.getContainer()
  const view = engine.getBoundingClientRect()
  const zoom = editor.getZoomLevel()
  const center = editor.pageToScreen({ x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 })
  const paperWidth = paper.width * zoom, paperHeight = paper.height * zoom
  const endScale = Math.max(1.12, width / paperWidth, height / paperHeight) * 1.015
  const angle = Math.atan2(Math.sin(paper.angle), Math.cos(paper.angle))
  const worldFrames: Keyframe[] = [], edges: Keyframe[] = [], pageFrames: Keyframe[] = []
  for (let i = 0; i <= 32; i++) {
    const t = i / 32
    const scale = endScale ** t
    const blend = (scale - 1) / (endScale - 1)
    const x = center.x + (width / 2 - center.x) * blend
    const y = center.y + (height / 2 - center.y) * blend
    worldFrames.push({offset:t, transformOrigin:'0 0', transform:
      `translate(${x-view.x}px,${y-view.y}px) rotate(${-angle*t}rad) scale(${scale}) translate(${view.x-center.x}px,${view.y-center.y}px)`})
    const w = paperWidth * scale / 2, h = paperHeight * scale / 2
    const cos = Math.cos(angle * (1 - t)), sin = Math.sin(angle * (1 - t))
    const points = [[-w,-h],[w,-h],[w,h],[-w,h]].map(([dx,dy]) =>
      (x + dx*cos - dy*sin) + 'px ' + (y + dx*sin + dy*cos) + 'px')
    edges.push({offset:t, clipPath:'polygon(' + points.join(',') + ')'})
    // The layout resolves into readable type as the camera arrives at the sheet.
    pageFrames.push({offset:t, transformOrigin:'50% 20%', transform:`scale(${.8 + .2*blend})`})
  }
  const tint = document.createElement('div')
  tint.className = 'note-camera-paper'
  tint.setAttribute('aria-hidden','true')
  Object.assign(tint.style,{top:panel.scrollTop + 'px', height:height + 'px', backgroundColor:paper.backgroundColor})
  panel.prepend(tint)
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 530
  const easing = 'cubic-bezier(.30,.05,.23,1)'
  let animations: Animation[] = [], generation = 0
  function clear() {
    for (const a of animations) a.cancel()
    animations = []
    delete panel.dataset.noteZoom
  }
  function animate(element: Element, frames: Keyframe[], timing = easing) {
    const a = element.animate(frames, {duration, easing:timing, fill:'both'})
    a.pause()
    animations.push(a)
  }
  async function move(opening: boolean) {
    const run = ++generation
    panel.dataset.spatialPhase = opening ? 'entering' : 'leaving'
    if (duration) {
      panel.dataset.noteZoom = ''
      if (!animations.length) {
        animate(engine,worldFrames)
        animate(panel,edges)
        // Show the actual native paper and its ink early in the journey. White
        // replaces the whole projected face as one surface, including on return.
        animate(panel,[{opacity:0},{opacity:0,offset:.14},{opacity:1,offset:.51},{opacity:1}],'linear')
        animate(tint,[{opacity:1},{opacity:1,offset:.20},{opacity:0,offset:.86},{opacity:0}],'linear')
        const page = panel.querySelector('.document-page')
        if (page) animate(page,pageFrames)
        for (const el of panel.querySelectorAll(':scope > .document-bar, :scope > .document-page'))
          animate(el,[{opacity:0},{opacity:0,offset:.47},{opacity:1,offset:.9},{opacity:1}],'linear')
        for (const a of animations) a.currentTime = alreadyOpen || !opening ? duration : 0
      }
      for (const a of animations) {
        a.playbackRate = opening ? 1 : -1
        a.play()
      }
      await Promise.all(animations.map(a => a.finished.catch(() => {})))
    }
    if (run === generation && opening) {
      clear()
      panel.dataset.spatialPhase = 'open'
    }
  }
  return {move, dispose() { generation++; clear(); tint.remove(); delete panel.dataset.spatialPhase }}
}
