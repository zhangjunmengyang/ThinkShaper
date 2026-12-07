export class CanvasDocumentTitleMotion {
  private overlay: HTMLDivElement
  private coverVisibility: string
  private headingVisibility: string
  private start: {
    x: number
    y: number
    scale: number
    width: number
    height: number
    opacity: number
  }
  private end: { x: number; y: number; width: number; height: number }
  private arrival?: Animation

  constructor(
    private panel: HTMLElement,
    private cover: HTMLElement,
    private heading: HTMLElement
  ) {
    const bounds = panel.getBoundingClientRect()
    const scale = bounds.width / panel.offsetWidth
    const from = cover.getBoundingClientRect()
    const to = heading.getBoundingClientRect()
    const style = getComputedStyle(heading)
    const coverStyle = getComputedStyle(cover)
    const coverScale = from.height / cover.offsetHeight / scale
    this.start = {
      x: (from.x - bounds.x) / scale,
      y: (from.y - bounds.y) / scale,
      scale:
        (Number.parseFloat(coverStyle.fontSize) * coverScale) / Number.parseFloat(style.fontSize),
      width: from.width / scale,
      height: from.height / scale,
      opacity: Number(coverStyle.opacity)
    }
    this.end = {
      x: (to.x - bounds.x) / scale,
      y: (to.y - bounds.y) / scale,
      width: to.width / scale,
      height: to.height / scale
    }
    this.coverVisibility = cover.style.visibility
    this.headingVisibility = heading.style.visibility
    this.overlay = document.createElement('div')
    this.overlay.dataset.documentTitleMotion = ''
    this.overlay.setAttribute('aria-hidden', 'true')
    this.overlay.textContent = heading.textContent
    for (const name of [
      'font-family',
      'font-size',
      'font-weight',
      'line-height',
      'letter-spacing',
      'color'
    ]) {
      this.overlay.style.setProperty(name, style.getPropertyValue(name))
    }
    panel.append(this.overlay)
    cover.style.visibility = 'hidden'
    this.update(0)
    if (
      panel.dataset.spatialPhase === 'open' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      this.arrival = this.overlay.animate([this.position(0), this.position(1)], {
        duration: 180,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
      })
      this.arrival.onfinish = () => {
        this.arrival = undefined
        this.update(1)
      }
    }
  }

  private position(progress: number): {
    transform: string
    width: string
    maxHeight: string
    opacity: string
  } {
    const value = Math.max(0, Math.min(1, (progress - 0.06) / 0.84))
    const mix = (a: number, b: number): number => a + (b - a) * value
    return {
      transform: `translate(${mix(this.start.x, this.end.x)}px, ${mix(this.start.y, this.end.y)}px) scale(${mix(this.start.scale, 1)})`,
      width: `${mix(this.start.width / this.start.scale, this.end.width)}px`,
      maxHeight: `${mix(this.start.height / this.start.scale, this.end.height)}px`,
      opacity: String(mix(this.start.opacity, 1))
    }
  }

  update(progress: number): void {
    if (this.arrival && this.panel.dataset.spatialPhase === 'open') {
      return
    }
    this.arrival?.cancel()
    this.arrival = undefined
    Object.assign(this.overlay.style, this.position(progress))
    this.overlay.style.visibility = progress === 1 ? 'hidden' : 'visible'
    this.heading.style.visibility = progress === 1 ? this.headingVisibility : 'hidden'
  }

  isHeadingInView(): boolean {
    return this.heading.getBoundingClientRect().top >= this.panel.getBoundingClientRect().top
  }

  dispose(): void {
    this.arrival?.cancel()
    this.cover.style.visibility = this.coverVisibility
    this.heading.style.visibility = this.headingVisibility
    this.overlay.remove()
  }
}
