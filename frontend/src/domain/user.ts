export interface ServiceUser {
  userNumber: string
  creditBalance: number
}

export type AuthStatus =
  'unconfigured' | 'loading' | 'signedOut' | 'ready' | 'error'
export interface AuthState {
  status: AuthStatus
  user: ServiceUser | null
  message: string
  signedIn: boolean
  busy: boolean
  accountId?: string
}
