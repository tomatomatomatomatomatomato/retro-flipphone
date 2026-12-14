import { frontStickerXRange, isFrontSurface, phoneBodyWidth, stickerInset, stickerSize, type Direction, type StickerPlacement } from '../domain/phone'
import { hasContinuousBody, phoneModel } from '../domain/phoneModels'

export const sideHinge = 232
export const stickerTravelY = 428
export const sideWidth = 0.51
export const lid = { lean: -0.28, height: 0.83 }
export const base = { lean: -0.39, height: 0.76 }
export const hinge = { lean: 0, height: 1 }
export const continuousFace = { lean: 0, height: 1 }
export const sideFaceWidth = (id: string) => hasContinuousBody(id) ? 0.64 : sideWidth
export const sideShear = (id: string) => hasContinuousBody(id) ? 0.12 : 0.08
export function phoneThickness(designId: string) {
  const bodyDepth = phoneModel(designId).depth
  return { bodyDepth, sideDepth: { x: bodyDepth * 0.3, y: bodyDepth * 0.55 } }
}

export function frontStickerX(designId: string, x: number) {
  const { min, max } = frontStickerXRange(designId)
  return Math.max(min, Math.min(max, x))
}

export function sideProjection(y: number, sign: number, designId: string) {
  if (hasContinuousBody(designId)) return { shear: sign * sideShear(designId), lean: 0, height: 1, depth: y - sideHinge }
  const face = y < 226 ? lid : y >= 239 ? base : hinge
  const origin = face === lid ? 226 : face === base ? 239 : sideHinge
  return {
    shear: sign * 0.08,
    lean: sign * face.lean,
    height: face.height,
    depth: y - origin,
  }
}

export function sideStickerAnchor(x: number, y: number, sign: number, width: number, designId: string) {
  const { sideDepth, bodyDepth } = phoneThickness(designId)
  const plane = sideProjection(stickerInset + (y / 100) * stickerTravelY, sign, designId)
  return {
    x: width / 2 + sign * sideFaceWidth(designId) * width / 2 + plane.lean * plane.depth + sign * sideDepth.x * x / 100,
    y: sideHinge + plane.shear * sign * width / 2 + plane.height * plane.depth + sideDepth.y * x / 100,
    matrix: `matrix(${sideDepth.x / bodyDepth}, ${sign * sideDepth.y / bodyDepth}, ${plane.lean}, ${plane.height}, 0, 0)`,
  }
}

const artworkHalfWidth = 16

export function stickerFragments(sticker: StickerPlacement, designId: string, direction: Exclude<Direction, 'back'>) {
  const { bodyDepth, sideDepth } = phoneThickness(designId)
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
  const plane = sideProjection(y, sign, designId)
  const sideWidth = sideFaceWidth(designId)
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
  return strips.filter(({ start, end, visible }) => visible && center + extent > start && center - extent < end)
    .map(({ name, start, end, seam }) => {
      const front = name === 'front'
      const across = front ? a : edgeA
      const rise = front ? b : edgeB
      const left = frontX + a * seam + across * (start - seam)
      const top = frontY + b * seam + rise * (start - seam)
      const visibleCenter = Math.min(end, Math.max(start, center)) - start
      return {
        name, left, top, width: end - start, artworkCenter: center - start, across, rise, c, d,
        hitX: left + across * visibleCenter, hitY: top + rise * visibleCenter,
      }
    })
}
