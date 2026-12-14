export const imageLimits = {
  fileBytes: 2 * 1024 * 1024,
  accountBytes: 20 * 1024 * 1024,
  count: 24,
  dimension: 2048,
} as const

export const imageTypes = ['image/png', 'image/jpeg', 'image/webp'] as const
export type PhoneImageType = (typeof imageTypes)[number]
export const isImageId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)

export const customStickerId = (id: string) => `upload:${id}`
export const stickerImageId = (catalogId: string) =>
  catalogId.startsWith('upload:') && isImageId(catalogId.slice(7)) ? catalogId.slice(7) : undefined
