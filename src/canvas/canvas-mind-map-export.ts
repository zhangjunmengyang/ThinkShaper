import { branchPath, layoutMindMap, mindMapBranches, type Topic } from './canvas-mind-map'

// The file exists only in the export, so history and saved canvases retain the editable tree.
export function mindMapExportFile(id: string, topics: Topic[], palette: Record<string, string>) {
  const layout = layoutMindMap(topics)
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('width', String(layout.w))
  svg.setAttribute('height', String(layout.h))
  svg.setAttribute('viewBox', `0 ${layout.top} ${layout.w} ${layout.h}`)
  svg.setAttribute('font-family', 'Geist,system-ui,sans-serif')
  const add = (tag: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS(ns, tag)
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, String(value))
    }
    svg.append(el)
    return el
  }
  for (const box of layout.boxes) {
    if (box.hidden) {
      continue
    }
    const { topic, x, y, w, h, depth } = box
    const color = palette[`ink-${mindMapBranches[box.branch % 4]}`]
    const parent = topic.parent && layout.byId.get(topic.parent)
    if (parent) {
      add('path', {
        d: branchPath(parent.x + parent.w, parent.y, x, y),
        fill: 'none',
        stroke: color,
        'stroke-opacity': 0.72,
        'stroke-width': 2
      })
    }
    add('rect', {
      x,
      y: y - h / 2,
      width: w,
      height: h,
      rx: depth ? 16 : 12,
      fill: depth ? mixPaper(color) : palette.white,
      stroke: depth ? color : palette.ink,
      'stroke-opacity': depth ? 0.42 : 1
    })
    box.lines.forEach((line, i) => {
      add('text', {
        x: x + w / 2,
        y: y + (i - (box.lines.length - 1) / 2) * (depth ? 24 : 28),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': depth ? 16 : 20,
        'font-weight': depth ? 500 : 600,
        fill: palette.ink
      }).textContent = line
    })
  }
  const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(svg))
  const chunks = []
  for (let i = 0; i < bytes.length; i += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)))
  }
  return {
    id,
    mimeType: 'image/svg+xml',
    dataURL: `data:image/svg+xml;base64,${btoa(chunks.join(''))}`,
    created: 0
  }
}

function mixPaper(color: string) {
  if (!/^#[a-f0-9]{6}$/i.test(color)) return '#f3eff6'
  const channels = [1,3,5].map(i=>Math.round(255*.83+parseInt(color.slice(i,i+2),16)*.17))
  return 'rgb('+channels.join(',')+')'
}
