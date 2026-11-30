import { useEffect, useSyncExternalStore } from 'react'
import { authService } from '../services/authService'

export function useAuth() {
  const state = useSyncExternalStore(
    authService.subscribe,
    authService.getSnapshot,
  )
  useEffect(() => {
    authService.initialize()
  }, [])
  return {
    ...state,
    signIn: authService.signIn,
    signOut: authService.signOut,
    retry: authService.retry,
  }
}
