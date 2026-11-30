import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  directionNames,
  isFrontSurface,
  phoneBodyWidth,
  stickerInset,
  surfaceForView,
  stickerSize,
  type Direction,
  type PhoneDecoration,
} from '../domain/phone'
import { catalog } from '../services/phoneCustomizeService'

import { StickerArtwork } from './StickerArtwork'
import {
  base,
  frontStickerX,
  hinge,
  lid,
  sideDepth,
  sideHinge,
  sideStickerAnchor,
  sideWidth,
  stickerTravelY,
} from './phoneStickerGeometry'

interface Props {
  phone: PhoneDecoration
  direction: Direction
  zoom: number
  editable: boolean
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => void
  onDelete: (id: string) => void
}

export function PhonePreview({
  phone,
  direction,
  zoom,
  editable,
  selectedId,
  onSelect,
  onMove,
  onDelete,
}: Props) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 1000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const clock = now.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    id: string
    pointerId: number
    x: number
    y: number
    startX: number
    startY: number
  } | null>(null)
  const side = direction === 'left' || direction === 'right'
  const sign = direction === 'right' ? -1 : 1
  const shear = sign * 0.08
  const matrix = (face: typeof lid) =>
    `matrix(${sideWidth}, ${shear}, ${sign * face.lean}, ${face.height}, 0, 0)`

  const width = phoneBodyWidth(phone.designId)
  const color = catalog.colors.find((item) => item.id === phone.colorId)!.value
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    const rect = surface.current?.getBoundingClientRect()
    if (!current || current.pointerId !== event.pointerId || !rect) return
    // Normalize against the available center travel so stickers stay inside the phone.
    const scale = rect.height / 460
    if (side) {
      const thickness = current.x / 100
      const depth = stickerInset + (current.y / 100) * stickerTravelY - sideHinge
      const startFace = depth < 0 ? lid : base
      const x = sign * (sideDepth.x * thickness + startFace.lean * depth) +
        (event.clientX - current.startX) / scale
      const y = sideDepth.y * thickness + startFace.height * depth +
        (event.clientY - current.startY) / scale
      // Remove displacement across the thickness to recover the longitudinal position.
      const vertical = y - (sideDepth.y / sideDepth.x) * sign * x
      const face = vertical < 0 ? lid : base
      const nextDepth = vertical / (face.height - (sideDepth.y / sideDepth.x) * face.lean)
      onMove(
        current.id,
        ((sign * x - face.lean * nextDepth) / sideDepth.x) * 100,
        ((nextDepth + sideHinge - stickerInset) / stickerTravelY) * 100,
      )
      return
    }
    onMove(
      current.id,
      current.x +
        ((event.clientX - current.startX) / (rect.width - 32 * scale)) * 100,
      current.y +
        ((event.clientY - current.startY) / (rect.height - 32 * scale)) * 100,
    )
  }
  return (
    <div className="preview-stage">
      <div
        className="phone-scaler"
        style={{ transform: `scale(${zoom / 100})` }}
      >
        <div
          ref={surface}
          className={`phone design-${phone.designId} view-${direction}`}
          style={{
            '--phone-color': color,
            '--phone-body-width': `${width}px`,
            ...(side && {
              '--side-lid': matrix(lid),
              '--side-base': matrix(base),
              '--side-hinge': matrix(hinge),
            }),
          } as CSSProperties}
          aria-label={`${catalog.designs.find((item) => item.id === phone.designId)!.name} ${directionNames[direction]} 미리보기`}
        >
          <div className="phone-top">
            {direction !== 'back' ? (
              <>
                <div className="speaker" />
                <div className={`phone-screen wallpaper-${phone.wallpaperId}`}>
                  <div className="screen-status">
                    <span>▂▄▆</span>
                    <span>▰</span>
                  </div>
                  <time className="screen-clock">{clock}</time>
                  <div className="screen-date">
                    {now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}
                  </div>
                  <div className="screen-caption">내 폴더폰</div>
                </div>
                <span className="phone-label">FOLDER</span>
              </>
            ) : (
              <>
                <div className="camera" />
                <div className="back-display">
                  <time>{clock}</time>
                </div>
              </>
            )}
          </div>
          <div className="hinge" />
          <div className="phone-bottom">
            {direction !== 'back' ? (
              <>
                <div className="navigation-pad">
                  <span>━</span>
                  <div className="dpad">
                    <span>OK</span>
                  </div>
                  <span>↶</span>
                </div>
                <div className="call-row">
                  <span>☎</span>
                  <span>⌂</span>
                  <span>☎</span>
                </div>
                <div className="keypad" aria-hidden="true">
                  {[
                    '1',
                    '2',
                    '3',
                    '4',
                    '5',
                    '6',
                    '7',
                    '8',
                    '9',
                    '*',
                    '0',
                    '#',
                  ].map((key, i) => (
                    <div key={key}>
                      <b>{key}</b>
                      <small>
                        {
                          [
                            '',
                            'ABC',
                            'DEF',
                            'GHI',
                            'JKL',
                            'MNO',
                            'PQRS',
                            'TUV',
                            'WXYZ',
                            '',
                            '+',
                            '',
                          ][i]
                        }
                      </small>
                    </div>
                  ))}
                </div>
                <div className="microphone" />
              </>
            ) : (
              <div className="battery-cover">
                <span>FOLDER</span>
                <i />
              </div>
            )}
          </div>
          {direction !== 'back' && (
            <div className="sticker-artwork" aria-hidden="true">
              {phone.stickers.filter((sticker) => sticker.surface !== 'back').map((sticker) => {
                const item = catalog.stickers.find((entry) => entry.id === sticker.catalogId)!
                return (
                  <StickerArtwork
                    key={sticker.id}
                    sticker={sticker}
                    direction={direction}
                    designId={phone.designId}
                    glyph={item.glyph}
                    color={item.color}
                  />
                )
              })}
            </div>
          )}
          <div className="sticker-surface">
            {phone.stickers
              .filter((item) => direction === 'front'
                ? isFrontSurface(item.surface)
                : item.surface === surfaceForView(direction, item.y))
              .map((sticker) => {
                const item = catalog.stickers.find(
                  (item) => item.id === sticker.catalogId,
                )!
                const placement = side ? sideStickerAnchor(sticker.x, sticker.y, sign, width) : null
                const x = direction === 'front' ? frontStickerX(phone.designId, sticker.x) : sticker.x
                return (
                  <button
                    key={sticker.id}
                    type="button"
                    className={`placed-sticker ${direction !== 'back' ? 'sticker-hit-target' : ''} ${editable && sticker.id === selectedId ? 'selected' : ''}`}
                    style={{
                      left: placement ? placement.x : `${x}%`,
                      top: placement ? placement.y : `${sticker.y}%`,
                      color: direction === 'back' ? item.color : 'transparent',
                      transform: `translate(-50%, -50%) ${placement ? `${placement.matrix} ` : ''}rotate(${sticker.rotation}deg) scale(${(sticker.size ?? stickerSize.default) / 100})`,
                    }}
                    aria-label={`${item.name} 스티커`}
                    aria-pressed={
                      editable ? sticker.id === selectedId : undefined
                    }
                    disabled={!editable}
                    onPointerDown={(event) => {
                      onSelect(sticker.id)
                      event.currentTarget.focus()
                      event.currentTarget.setPointerCapture(event.pointerId)
                      drag.current = {
                        id: sticker.id,
                        pointerId: event.pointerId,
                        x,
                        y: sticker.y,
                        startX: event.clientX,
                        startY: event.clientY,
                      }
                    }}
                    onPointerMove={move}
                    onPointerUp={() => {
                      drag.current = null
                    }}
                    onPointerCancel={() => {
                      drag.current = null
                    }}
                    onLostPointerCapture={() => {
                      drag.current = null
                    }}
                    onClick={() => onSelect(sticker.id)}
                    onKeyDown={(event) => {
                      const delta: Record<string, [number, number]> = {
                        ArrowLeft: [-2, 0],
                        ArrowRight: [2, 0],
                        ArrowUp: [0, -2],
                        ArrowDown: [0, 2],
                      }
                      if (delta[event.key]) {
                        event.preventDefault()
                        onMove(
                          sticker.id,
                          x + delta[event.key][0] * (side ? sign : 1),
                          sticker.y + delta[event.key][1],
                        )
                      }
                      if (event.key === 'Delete' || event.key === 'Backspace') {
                        event.preventDefault()
                        onDelete(sticker.id)
                      }
                    }}
                  >
                    {item.glyph}
                  </button>
                )
              })}
          </div>
        </div>
      </div>
    </div>
  )
}
