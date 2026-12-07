export function canvasFrameMap(elements) {
  return new Map(
    elements
      .filter((element) => !element.isDeleted && ['frame', 'magicframe'].includes(element.type))
      .map((element) => [element.id, element])
  )
}

export function elementCorners(element) {
  const cx = element.x + element.width / 2,
    cy = element.y + element.height / 2
  const cosine = Math.cos(element.angle || 0),
    sine = Math.sin(element.angle || 0)
  return [
    [-element.width / 2, -element.height / 2],
    [element.width / 2, -element.height / 2],
    [element.width / 2, element.height / 2],
    [-element.width / 2, element.height / 2]
  ].map(([x, y]) => ({ x: cx + x * cosine - y * sine, y: cy + x * sine + y * cosine }))
}

export function frameContainsElement(frame, element) {
  const cx = frame.x + frame.width / 2,
    cy = frame.y + frame.height / 2
  const cosine = Math.cos(frame.angle || 0),
    sine = Math.sin(frame.angle || 0)
  return elementCorners(element).every((point) => {
    const x = point.x - cx,
      y = point.y - cy
    return (
      Math.abs(x * cosine + y * sine) <= frame.width / 2 + 0.001 &&
      Math.abs(y * cosine - x * sine) <= frame.height / 2 + 0.001
    )
  })
}
