import {
  decorationSurfaces, directions, frontStickerXRange, stickerSize,
  type PhoneDecoration,
} from './phone'
import { catalogRepository } from '../repositories/catalogRepository'
import { isImageId, stickerImageId } from './phoneImages'

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const catalog = catalogRepository.getCatalog()
const inCatalog = (items: readonly { id: string }[], id: unknown) =>
  items.some((item) => item.id === id)
const finiteInRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max

export function hasValidPlacements(phone: unknown, version: 1 | 2) {
  if (
    !isRecord(phone) ||
    !inCatalog(catalog.designs, phone.designId) ||
    !inCatalog(catalog.colors, phone.colorId) ||
    !inCatalog(catalog.wallpapers, phone.wallpaperId) ||
    !Array.isArray(phone.stickers) || phone.stickers.length > 100
  ) return false

  const ids = new Set<string>()
  return phone.stickers.every((sticker: unknown) => {
    if (!isRecord(sticker)) return false
    const onFront = version === 2 &&
      (sticker.surface === 'front-top' || sticker.surface === 'front-bottom')
    // A placement can retain its edge coordinate after changing to a wider design.
    const range = onFront ? frontStickerXRange('slim') : { min: 0, max: 100 }
    if (
      typeof sticker.id !== 'string' || !sticker.id || ids.has(sticker.id) ||
      !(inCatalog(catalog.stickers, sticker.catalogId) ||
        (version === 2 && typeof sticker.catalogId === 'string' && stickerImageId(sticker.catalogId))) ||
      !(version === 1
        ? directions.some((direction) => direction === sticker.direction)
        : decorationSurfaces.some((surface) => surface === sticker.surface)) ||
      !finiteInRange(sticker.x, range.min, range.max) ||
      !finiteInRange(sticker.y, 0, 100) ||
      !finiteInRange(sticker.rotation, -180, 180) ||
      (sticker.size !== undefined && !finiteInRange(sticker.size, stickerSize.min, stickerSize.max))
    ) return false
    ids.add(sticker.id)
    return true
  })
}

export function isPhoneDecoration(value: unknown): value is PhoneDecoration {
  if (!isRecord(value) || !validModelDecoration(value)) return false
  if (value.otherModels === undefined) return true
  return isRecord(value.otherModels) &&
    Object.entries(value.otherModels).every(([id, model]) =>
      id !== value.designId && isRecord(model) && model.designId === id && validModelDecoration(model))
}

function validModelDecoration(value: Record<string, unknown>) {
  const wallpaper = value.customWallpaper
  return hasValidPlacements(value, 2) && (wallpaper === undefined || (
    isRecord(wallpaper) && isImageId(wallpaper.assetId) &&
    (wallpaper.fit === 'cover' || wallpaper.fit === 'contain') &&
    finiteInRange(wallpaper.zoom, 100, 300) &&
    finiteInRange(wallpaper.x, -100, 100) && finiteInRange(wallpaper.y, -100, 100)
  ))
}
