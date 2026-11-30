import {
  isFrontSurface,
  phoneBodyWidth,
  stickerInset,
  stickerSize,
  type Direction,
  type StickerPlacement,
} from '../domain/phone'

import {
  bodyDepth,
  frontStickerX,
  sideDepth,
  sideHinge,
  sideProjection,
  sideWidth,
  stickerTravelY,
} from './phoneStickerGeometry'

const artworkHalfWidth = 16

interface Props {
  sticker: StickerPlacement
  designId: string
  direction: Exclude<Direction, 'back'>
  glyph: string
  color: string
}

export function StickerArtwork({ sticker, designId, direction, glyph, color }: Props) {
  const width = phoneBodyWidth(designId)
  const y = stickerInset + (sticker.y / 100) * stickerTravelY
  const size = (sticker.size ?? stickerSize.default) / 100
  const radians = sticker.rotation * Math.PI / 180
  const extent = artworkHalfWidth * size * (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)))

  // Unfolded coordinates run from the outer edge on one side, across the front,
  // to the outer edge on the other. Adjacent strips share the same seam.
  const center = isFrontSurface(sticker.surface)
    ? stickerInset + frontStickerX(designId, sticker.x) * (width - 2 * stickerInset) / 100
    : sticker.surface === 'left-side'
      ? width + bodyDepth * sticker.x / 100
      : -bodyDepth * sticker.x / 100

  const sign = direction === 'right' ? -1 : 1
  const plane = sideProjection(y, sign)
  const frontX = direction === 'front' ? 0 : width * (1 - sideWidth) / 2 + plane.lean * plane.depth
  const frontY = direction === 'front' ? y : sideHinge - plane.shear * width / 2 + plane.height * plane.depth
  const a = direction === 'front' ? 1 : sideWidth
  const b = direction === 'front' ? 0 : plane.shear
  const c = direction === 'front' ? 0 : plane.lean
  const d = direction === 'front' ? 1 : plane.height
  const edgeA = direction === 'front' ? -5 / bodyDepth : sideDepth.x / bodyDepth
  const edgeB = direction === 'front' ? 0 : sign * sideDepth.y / bodyDepth
  const strips = [
    { name: 'right-side', start: -bodyDepth, end: 0, seam: 0, visible: direction !== 'left' },
    { name: 'left-side', start: width, end: width + bodyDepth, seam: width, visible: direction !== 'right' },
    { name: 'front', start: 0, end: width, seam: 0, visible: true },
  ]
  return strips.map(({ name, start, end, seam, visible }) => {
    if (!visible || center + extent <= start || center - extent >= end) return null
    const front = name === 'front'
    const across = front ? a : edgeA
    const rise = front ? b : edgeB
    return (
      <span
        key={name}
        className="sticker-fragment"
        data-sticker-id={sticker.id}
        data-sticker-surface={name}
        aria-hidden="true"
        style={{
          left: frontX + a * seam + across * (start - seam),
          top: frontY + b * seam + rise * (start - seam),
          width: end - start,
          transform: `translateY(-50%) matrix(${across}, ${rise}, ${c}, ${d}, 0, 0)`,
        }}
      >
        <span
          className="projected-sticker"
          style={{
            color,
            left: center - start,
            transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg) scale(${size})`,
          }}
        >
          {glyph}
        </span>
      </span>
    )
  })
}
