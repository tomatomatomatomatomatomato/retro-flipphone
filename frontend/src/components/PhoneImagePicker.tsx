import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { usePhoneImages } from '../auth/usePhoneImages'
import { imageLimits, imageTypes, type PhoneImageType } from '../domain/phoneImages'

interface Props {
  signedIn: boolean
  library: ReturnType<typeof usePhoneImages>
  kind: 'sticker' | 'wallpaper'
  selected?: string
  disableSelection?: boolean
  usedImages: ReadonlySet<string>
  onChoose: (id: string) => void
}

export function PhoneImagePicker({ signedIn, library, kind, selected, disableSelection, usedImages, onChoose }: Props) {
  const [candidate, setCandidate] = useState<{ file: File; url: string }>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const label = kind === 'sticker' ? '스티커' : '배경화면'

  useEffect(() => () => {
    if (candidate) URL.revokeObjectURL(candidate.url)
  }, [candidate])
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    setError('')
    setStatus('')
    setCandidate(undefined)
    if (!file) return
    if (!imageTypes.includes(file.type as PhoneImageType) || !/\.(png|jpe?g|webp)$/i.test(file.name)) {
      setError('PNG, JPG, WebP 이미지를 선택하세요.')
      return
    }
    if (file.size > imageLimits.fileBytes) {
      setError('파일당 2 MiB까지 업로드할 수 있습니다.')
      return
    }
    setBusy(true)
    try {
      const bitmap = await createImageBitmap(file)
      const fits = bitmap.width <= imageLimits.dimension && bitmap.height <= imageLimits.dimension
      bitmap.close()
      if (!fits) {
        setError('가로·세로 각각 2048px 이하의 이미지를 선택하세요.')
        return
      }
      if (active.current) setCandidate({ file, url: URL.createObjectURL(file) })
    } catch {
      setError('이미지 파일을 열 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await action()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '이미지 요청에 실패했습니다.')
    } finally {
      setBusy(false)
    }
  }

  if (!signedIn) return <p className="fine-print">Google 로그인 후 개인 {label}를 업로드할 수 있습니다.</p>

  return (
    <div className="personal-images">
      <div className="image-upload-box">
        <div className="image-upload-title">개인 {label}</div>
        <input ref={fileInput} type="file" hidden aria-label={`개인 ${label} 이미지 선택`}
          accept={imageTypes.join(',')} disabled={busy || library.loading} onChange={chooseFile} />
        <div className="image-upload-preview">
          {candidate && <img src={candidate.url} alt="업로드 전 미리보기" />}
          <div className="image-upload-file">
            <span title={candidate?.file.name}>{candidate?.file.name ?? '선택한 파일 없음'}</span>
            {candidate && <small>{Math.max(1, Math.ceil(candidate.file.size / 1024))} KiB</small>}
          </div>
          <div className="image-upload-actions">
            <button type="button" disabled={busy || library.loading} onClick={() => fileInput.current?.click()}>이미지 선택</button>
            {candidate && <>
              <button type="button" disabled={busy || library.loading} onClick={() => void run(async () => {
                setStatus('업로드 중입니다.')
                if (await library.upload(candidate.file)) {
                  setCandidate(undefined)
                  setStatus('업로드를 완료했습니다.')
                } else setStatus('')
              })}>이미지 업로드</button>
              <button type="button" disabled={busy} onClick={() => { setCandidate(undefined); setStatus('') }}>취소</button>
            </>}
          </div>
        </div>
        <p className="fine-print">PNG, JPG, WebP · 파일당 2 MiB · 최대 2048 × 2048px · 계정당 24개 / 20 MiB</p>
        {(library.loading || status) && !error && <p className="image-upload-status" role="status">
          {library.loading ? '계정 이미지를 불러오는 중입니다.' : status}
        </p>}
        {error && <p className="image-upload-status" role="alert">{error}</p>}
      </div>
      {library.error && <p role="alert">{library.error} <button type="button" disabled={busy || library.loading} onClick={library.retry}>다시 불러오기</button></p>}
      {library.images.length > 0 && (
        <ul className="personal-image-grid">
          {library.images.map(({ id, url, state }, index) => (
            <li key={id}>
              <button type="button" aria-label={`개인 ${label} ${index + 1} 적용`}
                aria-pressed={kind === 'wallpaper' ? selected === id : undefined}
                disabled={busy || !url || disableSelection} onClick={() => onChoose(id)}>
                {url ? <img src={url} alt="" /> : <span>{state === 'deleting' ? '삭제 대기' : '미리보기 없음'}</span>}
              </button>
              <button type="button" aria-label={`개인 이미지 ${index + 1} 파일 삭제`}
                disabled={busy || library.loading || usedImages.has(id)}
                title={usedImages.has(id) ? '꾸미기에서 사용 중인 이미지입니다.' : undefined}
                onClick={() => {
                  if (window.confirm('계정에서 이 이미지 파일을 삭제할까요?')) void run(() => library.remove(id))
                }}>삭제</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
