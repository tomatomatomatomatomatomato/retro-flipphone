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
  type StickerPlacement,
} from '../domain/phone'
import { catalog } from '../services/phoneCustomizeService'
import { stickerImageId } from '../domain/phoneImages'

import { StickerArtwork } from './StickerArtwork'
import type { usePreviewPan } from './usePreviewPan'
import { StickerHandles } from './StickerHandles'
import { MetalPhoneHousing } from './MetalPhoneHousing'
import { RetroPhoneHousing } from './RetroPhoneHousing'
import { renderProjection } from './renderProjection'
import './renderHousing.css'
import { hasContinuousBody, phoneFinish } from '../domain/phoneModels'
import {
  base,
  continuousFace,
  frontStickerX,
  hinge,
  lid,
  phoneThickness,
  sideHinge,
  sideStickerAnchor,
  sideFaceWidth,
  sideProjection,
  sideShear,
  stickerFragments,
  stickerTravelY,
} from './phoneStickerGeometry'

interface Props {
  pan?: ReturnType<typeof usePreviewPan>
  gameScreen?: React.ReactNode
  phone: PhoneDecoration
  direction: Direction
  zoom: number
  editable: boolean
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, y: number) => void
  onDelete: (id: string) => void
  onAdjust: (id: string, value: Partial<Pick<StickerPlacement, 'size' | 'rotation'>>) => void
  imageUrls: ReadonlyMap<string, string>
}

export function PhonePreview({
  pan,
  gameScreen,
  phone,
  direction,
  zoom,
  editable,
  selectedId,
  onSelect,
  onMove,
  onDelete,
  onAdjust,
  imageUrls,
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
    wrappedSurface?: StickerPlacement['surface']
  } | null>(null)
  const side = direction === 'left' || direction === 'right'
  const sign = direction === 'right' ? -1 : 1
  const shear = sign * sideShear(phone.designId)
  const matrix = (face: typeof lid) =>
    `matrix(${sideFaceWidth(phone.designId)}, ${shear}, ${sign * face.lean}, ${face.height}, 0, 0)`

  const width = phoneBodyWidth(phone.designId)
  const projection = renderProjection(phone.designId, direction)
  const metal = phone.designId === 'metal'
  const continuous = hasContinuousBody(phone.designId)
  // Widen the rendered profile and its overlays together, keeping saved surface coordinates.
  const profileScale = metal ? 1.08 : 1
  const { bodyDepth, sideDepth } = phoneThickness(phone.designId)
  const color = phoneFinish(phone.designId, catalog.colors.find((item) => item.id === phone.colorId)!)
  const wallpaper = phone.customWallpaper
  const wallpaperUrl = wallpaper && imageUrls.get(wallpaper.assetId)
  const screen = gameScreen ? <div className="phone-screen game-screen">{gameScreen}</div> : (
    <div className={`phone-screen wallpaper-${phone.wallpaperId}${wallpaperUrl ? ' personal-wallpaper' : ''}`}>
      {wallpaper && wallpaperUrl && (
        <img className="screen-wallpaper-image" src={wallpaperUrl} alt=""
          style={{ objectFit: wallpaper.fit, transform: `translate(${wallpaper.x / 2}%, ${wallpaper.y / 2}%) scale(${wallpaper.zoom / 100})` }} />
      )}
      <div className="screen-status">
        {metal ? <><i className="metal-signal" aria-hidden="true" /><i className="metal-battery" aria-hidden="true" /></>
          : <><span>▂▄▆</span><span>▰</span></>}
      </div>
      <time className="screen-clock">{clock}</time>
      <div className="screen-date">
        {now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })}
      </div>
      <div className="screen-caption">내 폴더폰</div>
    </div>
  )
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    const rect = surface.current?.getBoundingClientRect()
    if (!current || current.pointerId !== event.pointerId || !rect) return
    // Normalize against the available center travel so stickers stay inside the phone.
    const scale = rect.height / 460
    if (side && projection) {
      const delta = projection.move(current.y, (event.clientX-current.startX)/(scale*profileScale),
        (event.clientY-current.startY)/scale, !!current.wrappedSurface && isFrontSurface(current.wrappedSurface))
      onMove(current.id, current.x+delta.x, current.y+delta.y)
      return
    }
    if (current.wrappedSurface) {
      const dx = (event.clientX - current.startX) / (scale * profileScale)
      const dy = (event.clientY - current.startY) / scale
      const front = isFrontSurface(current.wrappedSurface)
      if (front) {
        const plane = sideProjection(stickerInset + current.y * stickerTravelY / 100, sign, phone.designId)
        const faceWidth = sideFaceWidth(phone.designId)
        const determinant = faceWidth * plane.height - plane.shear * plane.lean
        const across = (dx * plane.height - dy * plane.lean) / determinant
        const down = (dy * faceWidth - dx * plane.shear) / determinant
        onMove(current.id, current.x + 100 * across / (width - 2 * stickerInset),
          current.y + 100 * down / stickerTravelY)
      } else {
        const across = dx * (current.wrappedSurface === 'left-side' ? 1 : -1)
        onMove(current.id, current.x + 100 * across / (projection?.thickness(current.y) ?? bodyDepth), current.y + 100 * dy / stickerTravelY)
      }
      return
    }
    if (side) {
      if (continuous) {
        const across = (event.clientX - current.startX) / (scale * sideDepth.x) * sign
        onMove(current.id, current.x + across * 100, current.y +
          ((event.clientY - current.startY) / scale - sideDepth.y * across) / stickerTravelY * 100)
        return
      }
      const thickness = current.x / 100
      const depth = stickerInset + (current.y / 100) * stickerTravelY - sideHinge
      const startFace = depth < 0 ? lid : base
      const x = sign * (sideDepth.x * thickness + startFace.lean * depth) +
        (event.clientX - current.startX) / (scale * profileScale)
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
        ((event.clientX - current.startX) / (rect.width - 32 * scale * profileScale)) * 100,
      current.y +
        ((event.clientY - current.startY) / (rect.height - 32 * scale)) * 100,
    )
  }
  return (
    <div className="preview-stage" {...pan?.stageProps}>
      <div
        className="phone-scaler"
        style={{ ...pan?.position, transform: `scale(${zoom / 100}) scaleX(${profileScale})` }}
      >
        <div
          ref={surface}
          className={`phone design-${phone.designId} view-${direction}`}
          data-editing={editable || undefined}
          style={{
            '--phone-color': color,
            '--phone-body-width': `${width}px`,
            '--thickness-scale': bodyDepth / 20,
            ...(side && {
              '--side-lid': matrix(lid),
              '--side-base': matrix(base),
              '--side-hinge': matrix(hinge),
              '--side-continuous': matrix(continuousFace),
            }),
          } as CSSProperties}
          aria-label={`${catalog.designs.find((item) => item.id === phone.designId)!.name} ${directionNames[direction]} 미리보기`}
        >
          {projection ? <>
            <img className="render-housing" alt="" draggable={false}
              src={projection.path + phone.colorId + '.webp'} />
            {direction !== 'back' && <div className={metal ? 'render-screen metal-display-glass' : 'render-screen'}
              style={{ ...projection.screen, zIndex: gameScreen ? 3 : 1 }}>{screen}</div>}
            {direction === 'back' && projection.clockY !== null &&
              <time className="render-clock" style={{ top: projection.clockY }}>{clock}</time>}
          </> : continuous ? <RetroPhoneHousing {...{ direction, screen }} />
            : metal ? <MetalPhoneHousing {...{ direction, clock, screen }} /> : <>
          <div className="phone-top">
            {phone.designId === 'antenna' && <i className="folder-antenna" aria-hidden="true" />}
            {direction !== 'back' ? (
              <>
                <div className="speaker" />
                {screen}
                <span className="phone-label">FOLDER</span>
              </>
            ) : (
              <>
                <div className="camera" />
                <div className="back-display">
                  <time>{clock}</time>
                </div>
                {phone.designId === 'gloss' && <div className="cover-touch-keys" aria-hidden="true">‹ ▶ ›</div>}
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
          </>}
          {(projection || direction !== 'back') && (
            <div className="sticker-artwork" aria-hidden="true">
              {phone.stickers.filter((sticker) => (sticker.surface === 'back') === (direction === 'back')).map((sticker) => {
                const item = catalog.stickers.find((entry) => entry.id === sticker.catalogId)
                const imageId = stickerImageId(sticker.catalogId)
                const imageUrl = imageId && imageUrls.get(imageId)
                if (!item && !imageUrl) return null
                return (
                  <StickerArtwork
                    projection={projection}
                    key={sticker.id}
                    sticker={sticker}
                    direction={direction}
                    designId={phone.designId}
                    glyph={item?.glyph ?? ''}
                    color={item?.color ?? 'transparent'}
                    imageUrl={imageUrl}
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
                )
                const imageId = stickerImageId(sticker.catalogId)
                const imageUrl = imageId && imageUrls.get(imageId)
                const placement = side ? projection?.anchor(sticker) ?? sideStickerAnchor(sticker.x, sticker.y, sign, width, phone.designId) : null
                const x = direction === 'front' ? frontStickerX(phone.designId, sticker.x) : sticker.x
                const top = placement?.y ?? `${projection?.displayY(sticker.y) ?? sticker.y}%`
                return (
                  <div key={sticker.id} className="sticker-editor-item">
                  <button
                    type="button"
                    className={`placed-sticker ${projection || direction !== 'back' ? 'sticker-hit-target' : ''} ${editable && sticker.id === selectedId ? 'selected' : ''}`}
                    style={{
                      left: placement ? placement.x : `${x}%`,
                      top,
                      color: !projection && direction === 'back' ? item?.color : 'transparent',
                      transform: `translate(-50%, -50%) ${placement ? `${placement.matrix} ` : ''}rotate(${sticker.rotation}deg) scale(${(sticker.size ?? stickerSize.default) / 100})`,
                    }}
                    aria-label={`${item?.name ?? '개인 이미지'} 스티커`}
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
                    {item?.glyph ?? (!projection && direction === 'back' && imageUrl
                      ? <img className="sticker-image" src={imageUrl} alt="" draggable={false} />
                      : null)}
                  </button>
                  {editable && selectedId === sticker.id && (
                    <StickerHandles sticker={sticker} left={placement?.x ?? `${x}%`}
                      top={top} horizontalScale={profileScale}
                      onAdjust={onAdjust} onDelete={onDelete} />
                  )}
                  </div>
                )
              })}
          </div>
          {editable && direction !== 'back' && (
            <div className="wrapped-sticker-controls">
              {phone.stickers.filter((sticker) => sticker.surface !== 'back' &&
                (direction === 'front' ? !isFrontSurface(sticker.surface) : sticker.surface !== surfaceForView(direction, sticker.y)))
                .map((sticker) => {
                  const fragments = projection?.fragments(sticker) ?? stickerFragments(sticker, phone.designId, direction)
                  const fragment = fragments.find(({ name }) => name === 'front') ?? fragments[0]
                  if (!fragment) return null
                  const { hitX, hitY } = fragment
                  return (
                    <div key={sticker.id}>
                      <button className="wrapped-sticker-target" type="button"
                        style={{ left: hitX, top: hitY }}
                        aria-label={`${catalog.stickers.find(({ id }) => id === sticker.catalogId)?.name ?? '개인 이미지'} 연결 스티커`}
                        aria-pressed={selectedId === sticker.id}
                        onClick={() => onSelect(sticker.id)}
                        onPointerDown={(event) => {
                          if (event.button !== 0) return
                          onSelect(sticker.id)
                          event.currentTarget.setPointerCapture(event.pointerId)
                          drag.current = { id: sticker.id, pointerId: event.pointerId, x: sticker.x, y: sticker.y,
                            startX: event.clientX, startY: event.clientY, wrappedSurface: sticker.surface }
                        }}
                        onPointerMove={move}
                        onLostPointerCapture={() => { drag.current = null }}
                        onKeyDown={(event) => {
                          const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
                          const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
                          if (dx || dy) {
                            event.preventDefault()
                            const across = sticker.surface === 'right-side' ? -dx : dx
                            onMove(sticker.id, sticker.x + 2 * across, sticker.y + 2 * dy)
                          }
                          if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onDelete(sticker.id) }
                        }} />
                      {selectedId === sticker.id && <StickerHandles sticker={sticker} left={hitX} top={hitY}
                        horizontalScale={profileScale} onAdjust={onAdjust} onDelete={onDelete} />}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
