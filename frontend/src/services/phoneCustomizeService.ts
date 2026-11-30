import {
  directions,
  decorationSurfaces,
  frontStickerXRange,
  isFrontSurface,
  surfaceForView,
  stickerSize,
  type Direction,
  type PhoneDecoration,
  type PhoneDraft,
  type StickerPlacement,
} from '../domain/phone'
import { catalogRepository } from '../repositories/catalogRepository'
import { phoneRepository } from '../repositories/phoneRepository'

export const catalog = catalogRepository.getCatalog()
export const initialDecoration = (): PhoneDecoration => ({
  designId: 'classic',
  colorId: 'silver',
  wallpaperId: 'sky',
  stickers: [],
})
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const inCatalog = (items: readonly { id: string }[], id: unknown) =>
  items.some((item) => item.id === id)
const finiteInRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max

type LegacyDraft = Omit<PhoneDraft, 'version' | 'decoration'> & {
  version: 1
  decoration: Omit<PhoneDecoration, 'stickers'> & {
    stickers: (Omit<StickerPlacement, 'surface'> & { direction: Direction })[]
  }
}

function isDraft(value: unknown): value is PhoneDraft | LegacyDraft {
  if (
    !isRecord(value) ||
    (value.version !== 1 && value.version !== 2) ||
    typeof value.savedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.savedAt))
  )
    return false
  const phone = value.decoration
  if (
    !isRecord(phone) ||
    !inCatalog(catalog.designs, phone.designId) ||
    !inCatalog(catalog.colors, phone.colorId) ||
    !inCatalog(catalog.wallpapers, phone.wallpaperId) ||
    !Array.isArray(phone.stickers) ||
    phone.stickers.length > 100
  )
    return false
  const ids = new Set<string>()
  return phone.stickers.every((sticker: unknown) => {
    if (!isRecord(sticker)) return false
    const onFront = value.version === 2 &&
      (sticker.surface === 'front-top' || sticker.surface === 'front-bottom')
    // A draft may contain an edge position saved before switching to a wider design.
    const range = onFront ? frontStickerXRange('slim') : { min: 0, max: 100 }
    if (
      typeof sticker.id !== 'string' ||
      !sticker.id ||
      ids.has(sticker.id) ||
      !inCatalog(catalog.stickers, sticker.catalogId) ||
      !(value.version === 1
        ? directions.some((direction) => direction === sticker.direction)
        : decorationSurfaces.some((surface) => surface === sticker.surface)) ||
      !finiteInRange(sticker.x, range.min, range.max) ||
      !finiteInRange(sticker.y, 0, 100) ||
      !finiteInRange(sticker.rotation, -180, 180) ||
      (sticker.size !== undefined && !finiteInRange(sticker.size, stickerSize.min, stickerSize.max))
    )
      return false
    ids.add(sticker.id)
    return true
  })
}

export function loadPhone(): {
  decoration: PhoneDecoration
  savedAt: string | null
  notice: string
} {
  try {
    const draft = phoneRepository.read()
    if (draft === null)
      return {
        decoration: initialDecoration(),
        savedAt: null,
        notice: '꾸미기를 시작해 보세요. 임시 저장은 이 브라우저에만 남습니다.',
      }
    if (!isDraft(draft)) throw new Error('Invalid draft')
    return {
      decoration: draft.version === 2 ? draft.decoration : {
        ...draft.decoration,
        stickers: draft.decoration.stickers.map(({ direction, ...sticker }) => ({
          ...sticker,
          surface: surfaceForView(direction, sticker.y),
        })),
      },
      savedAt: draft.savedAt,
      notice: '이 브라우저에 임시 저장한 폰을 불러왔습니다.',
    }
  } catch {
    return {
      decoration: initialDecoration(),
      savedAt: null,
      notice:
        '임시 저장을 읽지 못했습니다. 기본 폰으로 시작합니다. 브라우저 저장 설정을 확인해 주세요.',
    }
  }
}

export function savePhone(decoration: PhoneDecoration): string {
  const draft: PhoneDraft = {
    version: 2,
    savedAt: new Date().toISOString(),
    decoration,
  }
  if (!isDraft(draft)) throw new Error('Invalid decoration')
  phoneRepository.write(draft)
  return draft.savedAt
}

export function moveSticker(
  phone: PhoneDecoration,
  id: string,
  x: number,
  y: number,
): PhoneDecoration {
  const frontRange = frontStickerXRange(phone.designId)
  return {
    ...phone,
    stickers: phone.stickers.map((sticker) =>
      sticker.id === id
        ? {
            ...sticker,
            surface: isFrontSurface(sticker.surface) ? surfaceForView('front', y) : sticker.surface,
            x: isFrontSurface(sticker.surface)
              ? Math.max(frontRange.min, Math.min(frontRange.max, x))
              : Math.max(0, Math.min(100, x)),
            y: Math.max(0, Math.min(100, y)),
          }
        : sticker,
    ),
  }
}

export function createSticker(
  catalogId: string,
  direction: Direction,
): StickerPlacement {
  return {
    id: crypto.randomUUID(),
    catalogId,
    surface: surfaceForView(direction, 20),
    x: 50,
    y: 20,
    rotation: 0,
    size: stickerSize.default,
  }
}
