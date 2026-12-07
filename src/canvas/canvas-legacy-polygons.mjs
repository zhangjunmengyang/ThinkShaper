export function legacyPolygon(geo, w, h) {
  const shapes = {
    triangle: [
      [0.5, 0],
      [1, 1],
      [0, 1]
    ],
    trapezoid: [
      [0.25, 0],
      [0.75, 0],
      [1, 1],
      [0, 1]
    ],
    rhombus: [
      [0.25, 0],
      [1, 0],
      [0.75, 1],
      [0, 1]
    ],
    'arrow-right': [
      [0, 0.25],
      [0.6, 0.25],
      [0.6, 0],
      [1, 0.5],
      [0.6, 1],
      [0.6, 0.75],
      [0, 0.75]
    ],
    'x-box': [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1]
    ],
    'check-box': [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
      [0, 0.5],
      [0.4, 0.8],
      [1, 0.1]
    ],
    heart: [
      [0.5, 1],
      [0, 0.4],
      [0.05, 0.1],
      [0.3, 0],
      [0.5, 0.2],
      [0.7, 0],
      [0.95, 0.1],
      [1, 0.4]
    ]
  }
  let points = shapes[geo]
  if (['pentagon', 'hexagon', 'octagon', 'star'].includes(geo)) {
    const count = { pentagon: 5, hexagon: 6, octagon: 8, star: 10 }[geo]
    points = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2,
        radius = geo === 'star' && i % 2 ? 0.22 : 0.5
      return [0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius]
    })
  }
  if (['arrow-left', 'arrow-up', 'arrow-down'].includes(geo)) {
    points = shapes['arrow-right'].map(([x, y]) =>
      geo === 'arrow-left' ? [1 - x, y] : geo === 'arrow-up' ? [y, 1 - x] : [y, x]
    )
  }
  if (geo === 'cloud') {
    points = Array.from({ length: 81 }, (_, i) => {
      const a = (i / 80) * Math.PI * 2,
        r = 0.44 + 0.06 * Math.cos(a * 8)
      return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]
    })
  }
  if (!points) {
    throw new Error(`Unsupported legacy geometry: ${geo}`)
  }
  return [...points, points[0]].map(([x, y]) => [x * w, y * h])
}
