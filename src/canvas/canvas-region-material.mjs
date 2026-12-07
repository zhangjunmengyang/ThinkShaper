import { regionsBackToFront } from './nested-regions.mjs'

export function canvasRegions(elements, palette) {
  return regionsBackToFront(elements.filter((e) => e.type === 'frame' && !e.isDeleted && e.opacity > 0))
    .map((e) => ({
      ...e,
      fill:
        e.backgroundColor && e.backgroundColor !== 'transparent'
          ? e.backgroundColor
          : palette[
              `region-${e.customData?.rightoo?.shape?.props?.color?.replace('light-', '')}`
            ] || palette.region
    }))
}

export function paintCanvasRegions(context, elements, { x, y, scale, palette }) {
  context.save()
  context.setTransform(scale, 0, 0, scale, x, y)
  for (const e of canvasRegions(elements, palette)) {
    const radius = Math.hypot(e.width, e.height) / 2 + 4
    const centerX = e.x + e.width / 2
    const centerY = e.y + e.height / 2
    if (
      centerX + radius < -x / scale ||
      centerX - radius > (context.canvas.width - x) / scale ||
      centerY + radius < -y / scale ||
      centerY - radius > (context.canvas.height - y) / scale
    ) {
      continue
    }
    context.save()
    context.translate(e.x + e.width / 2, e.y + e.height / 2)
    context.rotate(e.angle)
    for (const layer of regionLayers(e, palette)) {
      context.globalAlpha = layer.opacity
      context.fillStyle = layer.fill
      context.beginPath()
      const inset = layer.inset || 0
      context.roundRect(
        -e.width / 2 + inset,
        -e.height / 2 + layer.y,
        e.width - inset * 2,
        layer.height,
        8
      )
      context.fill()
    }
    context.restore()
  }
  context.restore()
}

function regionLayers(e, palette) {
  const opacity = e.opacity / 100
  return [
    { y: 3, height: e.height, fill: e.fill, opacity },
    { y: 3, height: e.height, fill: palette['region-edge'], opacity: opacity * 0.22 },
    { y: 0, height: e.height, fill: e.fill, opacity },
    {
      y: 1,
      inset: Math.min(8, e.width / 4),
      height: Math.min(1, e.height),
      fill: palette['region-highlight'],
      opacity: opacity * 0.24
    }
  ]
}

export function addCanvasRegionsToSvg(svg, elements, { x, y, palette }) {
  const ns = 'http://www.w3.org/2000/svg'
  const group = document.createElementNS(ns, 'g')
  group.setAttribute('data-canvas-regions', '')
  group.setAttribute('transform', `translate(${-x} ${-y})`)
  for (const e of canvasRegions(elements, palette)) {
    for (const layer of regionLayers(e, palette)) {
      const rect = document.createElementNS(ns, 'rect')
      const inset = layer.inset || 0
      for (const [name, value] of Object.entries({
        x: e.x + inset,
        y: e.y + layer.y,
        width: e.width - inset * 2,
        height: layer.height,
        rx: 8,
        fill: layer.fill,
        opacity: layer.opacity,
        transform: `rotate(${(e.angle * 180) / Math.PI} ${e.x + e.width / 2} ${e.y + e.height / 2})`
      })) {
        rect.setAttribute(name, String(value))
      }
      group.append(rect)
    }
  }
  svg.insertBefore(group, [...svg.children].find((el) => el.tagName === 'g') || null)
}
