import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
const apiUrl = import.meta.env.VITE_API_BASE_URL?.trim()

const localHosts = ['localhost', '127.0.0.1', '[::1]']
const localSite = localHosts.includes(window.location.hostname)

function validUrl(value: string | undefined, localAllowed = false) {
  try {
    const parsed = new URL(value ?? '')
    return (
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash &&
      (localAllowed || !localHosts.includes(parsed.hostname)) &&
      parsed.pathname === '/' &&
      (parsed.protocol === 'https:' ||
        (localAllowed &&
          parsed.protocol === 'http:' &&
          localHosts.includes(parsed.hostname)))
    )
  } catch {
    return false
  }
}

export const authConfigured =
  validUrl(url) &&
  !!key?.startsWith('sb_publishable_') &&
  !key.includes('REPLACE_ME') &&
  !url?.includes('YOUR_PROJECT_REF') &&
  validUrl(apiUrl, localSite)
export const apiBaseUrl = apiUrl?.replace(/\/$/, '') ?? ''
export const supabase = authConfigured
  ? createClient(url!, key!, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null

export async function checkGoogleProvider() {
  const response = await fetch(new URL('/auth/v1/settings', url), {
    headers: { apikey: key! },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    throw new Error(`Supabase 인증 설정 조회 실패 (HTTP ${response.status})`)
  }
  const settings: { external?: { google?: boolean } } = await response.json()
  if (settings.external?.google !== true) {
    throw new Error('Supabase에서 Google 로그인이 비활성화되어 있습니다.')
  }
}
