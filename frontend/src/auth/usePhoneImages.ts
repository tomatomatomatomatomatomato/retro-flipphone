import { useEffect, useRef, useState } from 'react'
import { phoneImageApi, type PhoneImage } from '../repositories/phoneImageApiRepository'

type LibraryImage = PhoneImage & { url?: string }

// The owning workspace is keyed by account, so URLs and requests are released on sign-out.
export function usePhoneImages(owner: string | undefined) {
  const [images, setImages] = useState<LibraryImage[]>([])
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(Boolean(owner))
  const session = useRef<{ controller: AbortController; urls: Map<string, string> } | null>(null)

  useEffect(() => {
    if (!owner) return
    const account = owner
    const controller = new AbortController()
    const urls = new Map<string, string>()
    const { signal } = controller
    session.current = { controller, urls }

    async function load() {
      try {
        const list = await phoneImageApi.list(account, signal)
        if (signal.aborted) return
        setImages(list)
        const readable = list.filter((entry) => entry.state === 'ready')
        // Keep a small number of authenticated downloads in flight.
        for (let offset = 0; offset < readable.length && !signal.aborted; offset += 4) {
          await Promise.all(readable.slice(offset, offset + 4).map(async (entry) => {
            try {
              const blob = await phoneImageApi.read(account, entry.id, signal)
              if (signal.aborted) return
              const url = URL.createObjectURL(blob)
              urls.set(entry.id, url)
              setImages((previous) => previous.map((image) => image.id === entry.id ? { ...image, url } : image))
            } catch {
              if (!signal.aborted) setError('일부 이미지를 불러오지 못했습니다.')
            }
          }))
        }
      } catch {
        if (!signal.aborted) setError('계정 이미지 목록을 불러오지 못했습니다.')
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => {
      controller.abort()
      for (const url of urls.values()) URL.revokeObjectURL(url)
      session.current = null
    }
  }, [owner, attempt])

  async function upload(file: File) {
    const active = session.current
    if (!owner || !active) return false
    const image = await phoneImageApi.upload(owner, file, active.controller.signal)
    if (active.controller.signal.aborted) return false
    const url = URL.createObjectURL(file)
    active.urls.set(image.id, url)
    setImages((previous) => [{ ...image, url }, ...previous])
    return true
  }

  async function remove(id: string) {
    const active = session.current
    if (!owner || !active) return
    await phoneImageApi.remove(owner, id, active.controller.signal)
    if (active.controller.signal.aborted) return
    const url = active.urls.get(id)
    if (url) URL.revokeObjectURL(url)
    active.urls.delete(id)
    setImages((previous) => previous.filter((image) => image.id !== id))
  }

  function retry() {
    setImages([])
    setError('')
    setLoading(true)
    setAttempt((value) => value + 1)
  }

  return { images, loading, error, upload, remove, retry }
}
