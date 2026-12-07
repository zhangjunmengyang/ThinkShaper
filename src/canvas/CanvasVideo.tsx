import { useEffect, useRef, useState } from 'react'
import { Film, Play } from 'lucide-react'

export function CanvasVideo({ id, name, src, interactive, select, open }: {
  id: string; name: string; src: string; interactive: boolean; select: () => void; open: () => void
}) {
  const player = useRef<HTMLVideoElement>(null)
  const [controls, setControls] = useState(false)
  const [failed, setFailed] = useState(false)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = player.current!
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting)
      if (!entry.isIntersecting) { el.pause(); setControls(false) }
    }, { rootMargin: '120px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  async function play() {
    select()
    try { await player.current?.play() } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true)
    }
  }
  return <div className="canvas-video" data-file-card="" data-shape-id={id}
    style={{ pointerEvents: interactive ? 'auto' : 'none' }}
    onClick={select} onDoubleClick={e => { if (!(e.target as Element).closest('[data-media-control]')) open() }}>
    <div className="canvas-video-screen">
      <video ref={player} aria-label={name} playsInline controls={controls}
        preload="metadata" src={visible ? src : undefined}
        data-media-control={controls ? '' : undefined}
        onPlay={() => setControls(true)} onEnded={() => setControls(false)}
        onError={() => setFailed(true)} />
      {!controls && !failed && <button type="button" data-media-control="" aria-label={'播放 ' + name}
        onClick={e => { e.stopPropagation(); void play() }}><Play size={20} fill="currentColor"/></button>}
      {failed && <span className="video-unavailable">当前浏览器无法播放此视频</span>}
    </div>
    <button type="button" className="canvas-video-caption" aria-label={'打开 ' + name}
      onClick={e => { if (!e.detail) open() }}>
      <Film size={15}/><span data-document-cover-title="">{name}</span>
    </button>
  </div>
}
