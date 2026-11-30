const designs = [
  { id: 'classic', name: '클래식 폴더', description: '둥근 곡선의 기본 폴더' },
  { id: 'square', name: '스퀘어 폴더', description: '반듯하고 간결한 폴더' },
  { id: 'slim', name: '슬림 폴더', description: '가늘고 긴 실루엣' },
] as const
const colors = [
  { id: 'silver', name: '실버', value: '#d9e2eb' },
  { id: 'blue', name: '소다 블루', value: '#a9cfe8' },
  { id: 'pink', name: '딸기 우유', value: '#edc2d0' },
  { id: 'cream', name: '크림', value: '#eee0bc' },
  { id: 'mint', name: '민트', value: '#b8d8cb' },
  { id: 'purple', name: '라벤더', value: '#c9c0df' },
] as const
const wallpapers = [
  { id: 'sky', name: '맑은 하늘' },
  { id: 'meadow', name: '초록 언덕' },
  { id: 'peach', name: '복숭아 체크' },
  { id: 'night', name: '푸른 밤' },
] as const
const stickers = [
  { id: 'star', name: '별', glyph: '★', color: '#e6b436' },
  { id: 'heart', name: '하트', glyph: '♥', color: '#e77798' },
  { id: 'flower', name: '꽃', glyph: '✿', color: '#b695cf' },
  { id: 'ribbon', name: '리본', glyph: '🎀', color: '#e77798' },
  { id: 'butterfly', name: '나비', glyph: '🦋', color: '#639fc4' },
  { id: 'smile', name: '스마일', glyph: '☺', color: '#e6b436' },
  { id: 'cloud', name: '구름', glyph: '☁', color: '#80b3d3' },
  { id: 'music', name: '음표', glyph: '♫', color: '#79999e' },
] as const

export const catalogRepository = {
  getCatalog: () => ({ designs, colors, wallpapers, stickers }),
}
