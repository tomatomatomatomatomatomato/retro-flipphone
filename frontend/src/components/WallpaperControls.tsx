import type { ModelDecoration } from '../domain/phone'

type Wallpaper = NonNullable<ModelDecoration['customWallpaper']>

export function WallpaperControls({ wallpaper, onChange }: {
  wallpaper: Wallpaper
  onChange: (value: Wallpaper | undefined) => void
}) {
  const sliders = [
    { key: 'zoom', label: '배경화면 확대', min: 100, max: 300 },
    { key: 'x', label: '배경화면 가로 위치', min: -100, max: 100 },
    { key: 'y', label: '배경화면 세로 위치', min: -100, max: 100 },
  ] as const
  return (
    <div className="wallpaper-controls">
      <label>
        배경화면 맞춤
        <select value={wallpaper.fit} onChange={(event) =>
          onChange({ ...wallpaper, fit: event.target.value === 'contain' ? 'contain' : 'cover' })}>
          <option value="contain">화면에 맞춤</option>
          <option value="cover">비율 유지하며 채우기</option>
        </select>
      </label>
      {sliders.map(({ key, label, min, max }) => (
        <label key={key}>{label}
          <input type="range" min={min} max={max} value={wallpaper[key]}
            onChange={(event) => onChange({ ...wallpaper, [key]: event.target.valueAsNumber })} />
          <output>{wallpaper[key]}%</output>
        </label>
      ))}
      <button type="button" onClick={() => onChange(undefined)}>기본 배경화면으로 돌아가기</button>
    </div>
  )
}
