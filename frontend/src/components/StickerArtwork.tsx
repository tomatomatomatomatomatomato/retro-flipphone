import { stickerSize, type Direction, type StickerPlacement } from '../domain/phone'
import { stickerFragments } from './phoneStickerGeometry'
import type { Projection } from './renderProjection'

interface Props {
  sticker: StickerPlacement
  designId: string
  direction: Direction
  projection: Projection | null
  glyph: string
  color: string
  imageUrl?: string
}

export function StickerArtwork({ sticker, designId, direction, glyph, color, imageUrl, projection }: Props) {
  const size = (sticker.size ?? stickerSize.default) / 100
  const strips = projection ? projection.fragments(sticker)
    : direction === 'back' ? [] : stickerFragments(sticker, designId, direction)
  return strips.map(strip => {
    const pieces = 'pieces' in strip ? strip.pieces : [strip]
    return (
      <span key={strip.name} className="sticker-artwork sticker-fragment"
        style={'mask' in strip ? { maskImage: `url(${strip.mask})`, maskPosition: 'center', maskSize: '220px 530px', maskRepeat: 'no-repeat' } : undefined}
        data-sticker-id={sticker.id}
        data-sticker-surface={strip.name} aria-hidden="true">
        {pieces.map(({ left, top, width, artworkCenter, across, rise, c, d }, index) => (
          <span key={index} className="sticker-strip" style={{
            left, top, width, height: Math.ceil(32 * size * Math.SQRT2) + 8,
            transform: `translateY(-50%) matrix(${across}, ${rise}, ${c}, ${d}, 0, 0)`,
          }}>
            <span className="projected-sticker" style={{
              color, left: artworkCenter,
              transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg) scale(${size})`,
            }}>
              {imageUrl ? <img className="sticker-image" src={imageUrl} alt="" draggable={false} /> : glyph}
            </span>
          </span>
        ))}
      </span>
    )
  })
}
