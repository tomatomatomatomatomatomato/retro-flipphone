import { useEffect, useRef, useState, type PointerEvent } from 'react'

type Point = { x: number; y: number }
const center = { x: 0, y: 0 }

export function usePreviewPan(enabled: boolean) {
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<(Point & { id: number }) | null>(null)
  const [offset, setOffset] = useState(center)
  const [space, setSpace] = useState(false)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    if (!enabled) return
    function down(event: KeyboardEvent) {
      if (event.code !== 'Space' || !stage.current?.matches(':hover')) return
      if (event.target instanceof HTMLElement &&
          event.target.closest('input,textarea,select,[contenteditable=true]')) return
      event.preventDefault()
      setSpace(true)
    }
    function release() { setSpace(false) }
    function up(event: KeyboardEvent) {
      if (event.code === 'Space') release()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [enabled])

  function stop() {
    drag.current = null
    setMoving(false)
  }
  function reset() {
    stop()
    setSpace(false)
    setOffset(center)
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return
    if (!space && event.target instanceof Element && event.target.closest('button')) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX-offset.x, y: event.clientY-offset.y }
    setMoving(true)
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const origin = drag.current
    if (origin?.id !== event.pointerId) return
    const { clientWidth, clientHeight } = event.currentTarget
    const clamp = (delta: number, limit: number) => Math.max(-limit, Math.min(limit, delta))
    setOffset({
      x: clamp(event.clientX-origin.x, clientWidth*.38),
      y: clamp(event.clientY-origin.y, clientHeight*.38),
    })
  }
  return {
    reset,
    position: enabled ? { left: `clamp(-38%, ${offset.x}px, 38%)`, top: `clamp(-38%, ${offset.y}px, 38%)` } : {},
    stageProps: enabled ? {
      ref: stage,
      'data-pan': moving ? 'moving' : space ? 'space' : 'ready',
      onPointerDownCapture: start,
      onPointerMove: move,
      onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => {
        if (drag.current?.id === event.pointerId) stop()
      },
    } : {},
  }
}
