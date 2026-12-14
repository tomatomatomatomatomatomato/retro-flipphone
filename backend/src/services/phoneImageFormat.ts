import { imageLimits, type PhoneImageType } from '../../../frontend/src/domain/phoneImages'

type Dimensions = [number, number]

const pngCrcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  return crc
})

function validPngChunk(view: DataView, start: number, checksum: number) {
  let crc = 0xffffffff
  for (let index = start; index < checksum; index++)
    crc = (crc >>> 8) ^ pngCrcTable[(crc ^ view.getUint8(index)) & 255]
  return ((crc ^ 0xffffffff) >>> 0) === view.getUint32(checksum)
}

function png(view: DataView): Dimensions | undefined {
  if (view.byteLength < 45 || view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return
  let hasData = false
  for (let offset = 8; offset + 12 <= view.byteLength;) {
    const size = view.getUint32(offset)
    const type = view.getUint32(offset + 4)
    const start = offset + 4
    offset += size + 12
    if (offset > view.byteLength || !validPngChunk(view, start, offset - 4) ||
      type === 0x6163544c || type === 0x6663544c || type === 0x66644154) return
    if (type === 0x49444154 && size) hasData = true
    if (type === 0x49454e44 && size === 0 && hasData && offset === view.byteLength)
      return [view.getUint32(16), view.getUint32(20)]
  }
}

function jpeg(view: DataView): Dimensions | undefined {
  if (view.getUint16(view.byteLength - 2) !== 0xffd9) return
  let dimensions: Dimensions | undefined
  for (let offset = 2; offset + 4 < view.byteLength;) {
    if (view.getUint8(offset++) !== 0xff) return
    while (offset < view.byteLength - 3 && view.getUint8(offset) === 0xff) offset++
    const marker = view.getUint8(offset++)
    const length = view.getUint16(offset)
    if (length < 2 || offset + length > view.byteLength - 2) return
    if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8)
      dimensions = [view.getUint16(offset + 5), view.getUint16(offset + 3)]
    if (marker === 0xda) return offset + length < view.byteLength - 2 ? dimensions : undefined
    offset += length
  }
}

function webp(view: DataView): Dimensions | undefined {
  if (view.getUint32(4, true) + 8 !== view.byteLength || view.getUint32(8) !== 0x57454250) return
  let canvas: Dimensions | undefined
  let image: Dimensions | undefined
  let offset = 12
  while (offset + 8 <= view.byteLength) {
    const type = view.getUint32(offset)
    const length = view.getUint32(offset + 4, true)
    const start = offset + 8
    offset = start + length + (length % 2)
    if (offset > view.byteLength) return
    if (type === 0x56503858 && start === 20 && length === 10) {
      if (view.getUint8(start) & 2) return
      const width = view.getUint32(start + 3, true) & 0xffffff
      const height = view.getUint32(start + 6, true) & 0xffffff
      canvas = [width + 1, height + 1]
    }
    if (type === 0x56503820 && length > 10 && view.getUint16(start + 3) === 0x9d01 &&
      view.getUint8(start + 5) === 0x2a)
      image = [view.getUint16(start + 6, true) & 0x3fff, view.getUint16(start + 8, true) & 0x3fff]
    if (type === 0x5650384c && length > 5 && view.getUint8(start) === 0x2f) {
      const bits = view.getUint32(start + 1, true)
      image = [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
    }
  }
  if (offset === view.byteLength && image && (!canvas || canvas.every((size, index) => size === image[index])))
    return image
}

export function inspectImage(bytes: Uint8Array, type: PhoneImageType) {
  if (bytes.byteLength < 20) return false
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let dimensions: Dimensions | undefined
  if (type === 'image/png' && view.getUint32(0) === 0x89504e47) dimensions = png(view)
  if (type === 'image/jpeg' && view.getUint16(0) === 0xffd8) dimensions = jpeg(view)
  if (type === 'image/webp' && view.getUint32(0) === 0x52494646) dimensions = webp(view)
  return dimensions?.every((size) => size > 0 && size <= imageLimits.dimension) ?? false
}
