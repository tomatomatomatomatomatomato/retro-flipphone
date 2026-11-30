import { frontStickerXRange, stickerInset } from '../domain/phone'

export const sideHinge = 232
export const stickerTravelY = 428
export const sideWidth = 0.51
export const lid = { lean: -0.28, height: 0.83 }
export const base = { lean: -0.39, height: 0.76 }
export const hinge = { lean: 0, height: 1 }
export const sideDepth = { x: 6, y: 11 }
export const bodyDepth = 20

export function frontStickerX(designId: string, x: number) {
  const { min, max } = frontStickerXRange(designId)
  return Math.max(min, Math.min(max, x))
}

export function sideProjection(y: number, sign: number) {
  const face = y < 226 ? lid : y >= 239 ? base : hinge
  const origin = face === lid ? 226 : face === base ? 239 : sideHinge
  return {
    shear: sign * 0.08,
    lean: sign * face.lean,
    height: face.height,
    depth: y - origin,
  }
}

export function sideStickerAnchor(x: number, y: number, sign: number, width: number) {
  const plane = sideProjection(stickerInset + (y / 100) * stickerTravelY, sign)
  return {
    x: width / 2 + sign * sideWidth * width / 2 + plane.lean * plane.depth + sign * sideDepth.x * x / 100,
    y: sideHinge + plane.shear * sign * width / 2 + plane.height * plane.depth + sideDepth.y * x / 100,
    matrix: `matrix(${sideDepth.x / bodyDepth}, ${sign * sideDepth.y / bodyDepth}, ${plane.lean}, ${plane.height}, 0, 0)`,
  }
}