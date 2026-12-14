import { useRef, type PointerEvent } from 'react'
import { stickerSize, type StickerPlacement } from '../domain/phone'

type Adjustment = Partial<Pick<StickerPlacement, 'size' | 'rotation'>>
type Operation = 'resize' | 'rotate'

export function StickerHandles({ sticker, left, top, horizontalScale, onAdjust, onDelete }: {
  sticker: StickerPlacement
  left: string | number
  top: string | number
  horizontalScale: number
  onAdjust: (id: string, value: Adjustment) => void
  onDelete: (id: string) => void
}) {
  const frame = useRef<HTMLDivElement>(null)
  const gesture = useRef<{ pointer: number; x: number; y: number; distance: number; angle: number; size: number; rotation: number } | null>(null)
  const size = sticker.size ?? stickerSize.default
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !frame.current) return
    const bounds = frame.current.getBoundingClientRect()
    const x = bounds.left + bounds.width / 2
    const y = bounds.top + bounds.height / 2
    const dx = (event.clientX - x) / horizontalScale
    const dy = event.clientY - y
    gesture.current = { pointer: event.pointerId, x, y, distance: Math.hypot(dx, dy),
      angle: Math.atan2(dy, dx), size, rotation: sticker.rotation }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent<HTMLButtonElement>, operation: Operation) => {
    const current = gesture.current
    if (!current || current.pointer !== event.pointerId) return
    const dx = (event.clientX - current.x) / horizontalScale
    const dy = event.clientY - current.y
    if (operation === 'resize') {
      const next = Math.round(current.size * Math.hypot(dx, dy) / Math.max(1, current.distance))
      onAdjust(sticker.id, { size: Math.min(stickerSize.max, Math.max(stickerSize.min, next)) })
    } else if (Math.hypot(dx, dy) >= 3) {
      const angle = Math.round(current.rotation + (Math.atan2(dy, dx) - current.angle) * 180 / Math.PI)
      onAdjust(sticker.id, { rotation: ((angle + 540) % 360) - 180 })
    }
  }
  const handle = (name: string, className: string, operation: Operation) => (
    <button type="button" key={className} aria-label={name} className={className}
      onPointerDown={start} onPointerMove={(event) => move(event, operation)}
      onLostPointerCapture={() => { gesture.current = null }}
      onKeyDown={(event) => {
        if (event.key === 'Delete' || event.key === 'Backspace') {
          event.preventDefault()
          onDelete(sticker.id)
        }
      }} />
  )
  return (
    <div ref={frame} className="sticker-handles" style={{
      left, top, width: 32 * size / 100, height: 32 * size / 100,
      transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg)`,
    }}>
      {handle('스티커 회전 핸들', 'sticker-turn', 'rotate')}
      {['nw', 'ne', 'sw', 'se'].map((corner, index) =>
        handle(`스티커 크기 조절 핸들 ${index + 1}`, `sticker-resize ${corner}`, 'resize'))}
    </div>
  )
}
