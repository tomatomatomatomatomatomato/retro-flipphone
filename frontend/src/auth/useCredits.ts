import { useCallback, useEffect, useRef, useState } from 'react'
import { loadCredits } from '../services/creditService'
import type { Credits } from '../repositories/creditApiRepository'

// Workspace remounts on account change. Discard reads that predate a successful write.
export function useCredits(number: string | undefined, page: string) {
  const [summary, setSummary] = useState<Credits>()
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const update = useCallback((value: Credits) => {
    pending.current?.abort()
    setError('')
    setSummary(value)
  }, [])
  const refresh = useCallback(async () => {
    if (!number) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    try {
      const result = await loadCredits(number, controller.signal)
      if (!controller.signal.aborted) update(result)
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '알 조회 실패')
    }
  }, [number, update])
  useEffect(() => {
    if (!number || page === 'customize') return
    const initial = window.setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => {
      pending.current?.abort()
      window.clearTimeout(initial)
      window.removeEventListener('focus', refresh)
      window.clearInterval(timer)
    }
  }, [number, page, refresh])
  return { summary, error, refresh, update }
}
