export const phoneModels = [
  { id: 'classic', name: '클래식 폴더', description: '둥근 곡선의 기본 폴더', width: 204, depth: 20 },
  { id: 'square', name: '스퀘어 폴더', description: '반듯하고 간결한 폴더', width: 204, depth: 20 },
  { id: 'slim', name: '슬림 폴더', description: '가늘고 긴 실루엣', width: 172, depth: 20 },
  { id: 'metal', name: '메탈 폴더', description: 'V3의 금속 키패드와 하단 턱', width: 202, depth: 13 },
  { id: 'gloss', name: '초콜릿 폴더', description: 'KG810의 광택과 외부 터치 키', width: 178, depth: 16 },
  { id: 'slider', name: '슬라이드폰', description: '레일 위로 올라가는 화면', width: 184, depth: 26 },
  { id: 'antenna', name: '안테나 폴더', description: '둥근 폴더와 짧은 안테나', width: 176, depth: 32 },
] as const

export const selectablePhoneModels = phoneModels.slice(3)
export const phoneModel = (id: string) => phoneModels.find((model) => model.id === id) ?? phoneModels[0]
export const hasContinuousBody = (id: string) => id === 'slider'

export function phoneFinish(designId: string, color: { id: string; value: string }) {
  return designId === 'slider' && color.id === 'cream' ? '#f7ebd3' : color.value
}
