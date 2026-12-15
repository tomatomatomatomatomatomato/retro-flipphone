import { phoneModel } from './phoneModels.js'

export const directions = ['front', 'back', 'left', 'right'] as const
export type Direction = (typeof directions)[number]
export const directionNames: Record<Direction, string> = {
  front: '앞면',
  back: '뒷면',
  left: '왼쪽',
  right: '오른쪽',
}

export const stickerSize = { min: 50, max: 400, default: 100 } as const
export const stickerInset = 16
export const phoneBodyWidth = (designId: string) => phoneModel(designId).width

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

export interface ModelDecoration {
  designId: string
  colorId: string
  wallpaperId: string
  stickers: StickerPlacement[]
  customWallpaper?: {
    assetId: string
    fit: 'contain' | 'cover'
    zoom: number
    x: number
    y: number
  }
}

export interface PhoneDecoration extends ModelDecoration {
  otherModels?: Record<string, ModelDecoration>
}

export function switchPhoneModel(phone: PhoneDecoration, designId: string): PhoneDecoration {
  if (phone.designId === designId) return phone
  const { otherModels, ...current } = phone
  const models = { ...otherModels, [current.designId]: current }
  const next = models[designId] ?? { designId, colorId: current.colorId, wallpaperId: current.wallpaperId, stickers: [] }
  delete models[designId]
  return { ...next, otherModels: models }
}

export interface PhoneDraft {
  version: 2
  savedAt: string
  decoration: PhoneDecoration
}
