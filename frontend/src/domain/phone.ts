export const directions = ['front', 'back', 'left', 'right'] as const
export type Direction = (typeof directions)[number]
export const directionNames: Record<Direction, string> = {
  front: '앞면',
  back: '뒷면',
  left: '왼쪽',
  right: '오른쪽',
}

export const stickerSize = { min: 50, max: 150, default: 100 } as const
export const stickerInset = 16
export const phoneBodyWidth = (designId: string) => designId === 'slim' ? 172 : 204

export function frontStickerXRange(designId: string) {
  const margin = 100 * stickerInset / (phoneBodyWidth(designId) - 2 * stickerInset)
  return { min: -margin, max: 100 + margin }
}
export const decorationSurfaces = ['front-top', 'front-bottom', 'left-side', 'right-side', 'back'] as const
export type DecorationSurface = (typeof decorationSurfaces)[number]

// Coordinates are normalized along the assembled phone. Side x measures body depth.
export function surfaceForView(direction: Direction, y: number): DecorationSurface {
  if (direction === 'front') return y < 50 ? 'front-top' : 'front-bottom'
  if (direction === 'back') return 'back'
  return direction === 'left' ? 'left-side' : 'right-side'
}

export function isFrontSurface(surface: DecorationSurface) {
  return surface === 'front-top' || surface === 'front-bottom'
}

export interface StickerPlacement {
  id: string
  catalogId: string
  surface: DecorationSurface
  x: number
  y: number
  rotation: number
  size?: number
}

export interface PhoneDecoration {
  designId: string
  colorId: string
  wallpaperId: string
  stickers: StickerPlacement[]
}

export interface PhoneDraft {
  version: 2
  savedAt: string
  decoration: PhoneDecoration
}
