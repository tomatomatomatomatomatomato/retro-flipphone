import {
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
import { hasValidPlacements, isPhoneDecoration, isRecord } from '../domain/phoneValidation'

export const catalog = catalogRepository.getCatalog()
export const initialDecoration = (): PhoneDecoration => ({
  designId: 'metal',
  colorId: 'silver',
  wallpaperId: 'sky',
  stickers: [],
})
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
  return value.version === 2
    ? isPhoneDecoration(value.decoration)
    : hasValidPlacements(value.decoration, 1)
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
