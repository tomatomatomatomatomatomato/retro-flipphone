import type { PhoneDraft } from '../domain/phone'

const STORAGE_KEY = 'retro-flipphone.draft.v1'

export const phoneRepository = {
  read(): unknown {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === null ? null : JSON.parse(raw)
  },
  write(draft: PhoneDraft) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
  },
}
