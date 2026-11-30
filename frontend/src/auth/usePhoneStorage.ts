import { useEffect, useRef, useState } from 'react'
import type { PhoneDecoration } from '../domain/phone'
import { PhoneConflictError } from '../repositories/phoneApiRepository'
import { loadAccountPhone, saveAccountPhone } from '../services/accountPhoneService'
import { catalog, initialDecoration, loadPhone, savePhone } from '../services/phoneCustomizeService'

type StorageState = ReturnType<typeof loadPhone> & {
  revision: number
  dirty: boolean
  status: 'ready' | 'loading' | 'saving' | 'loadError' | 'conflict'
}

// The caller remounts this workspace when the authenticated account changes.
export function usePhoneStorage(accountId: string | undefined, signedIn: boolean) {
  const [guestDraft, setGuestDraft] = useState(() => signedIn && !accountId ? null : loadPhone())
  const [state, setState] = useState<StorageState>(() => ({
    ...(!signedIn && guestDraft ? guestDraft : {
      decoration: initialDecoration(),
      savedAt: null,
      notice: '계정 꾸미기를 불러오고 있습니다.',
    }),
    revision: 0,
    dirty: false,
    status: signedIn ? 'loading' : 'ready',
  }))
  const [reload, setReload] = useState(0)
  const saving = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!accountId) return
    const owner = accountId
    const controller = new AbortController()
    async function load() {
      try {
        const phone = await loadAccountPhone(owner, controller.signal)
        if (!controller.signal.aborted) setState({
          decoration: phone?.decoration ?? initialDecoration(),
          revision: phone?.revision ?? 0,
          savedAt: phone?.savedAt ?? null,
          dirty: false,
          status: 'ready',
          notice: phone ? '계정에서 저장한 폰을 불러왔습니다.' : '계정에 저장된 꾸미기가 없습니다.',
        })
      } catch {
        if (!controller.signal.aborted)
          setState((previous) => ({ ...previous, status: 'loadError', notice: '계정 꾸미기를 불러오지 못했습니다. 다시 시도해 주세요.' }))
      }
    }
    void load()
    return () => {
      controller.abort()
      saving.current?.abort()
    }
  }, [accountId, reload])

  function update(next: PhoneDecoration | ((previous: PhoneDecoration) => PhoneDecoration)) {
    setState((previous) => previous.status !== 'ready' ? previous : {
      ...previous,
      decoration: typeof next === 'function' ? next(previous.decoration) : next,
      dirty: true,
      notice: accountId ? '편집 중입니다. 계정에 저장을 눌러 변경 내용을 보관하세요.'
        : '편집 중입니다. 임시 저장을 눌러 변경 내용을 보관하세요.',
    })
  }

  function saveGuest(forLogin = false) {
    try {
      const savedAt = savePhone(state.decoration)
      setState((previous) => ({
        ...previous, dirty: false, savedAt,
        notice: '임시 저장했습니다. 이 브라우저에서 다시 열면 복원됩니다.',
      }))
      return true
    } catch {
      setState((previous) => ({
        ...previous,
        notice: forLogin
          ? '폰 임시 저장에 실패해 로그인 이동을 중단했습니다. 저장 설정을 확인해 주세요.'
          : '임시 저장에 실패했습니다. 편집 내용은 유지됩니다. 브라우저 저장 공간·설정을 확인한 후 다시 시도해 주세요.',
      }))
      return false
    }
  }

  async function saveToAccount(decoration: PhoneDecoration) {
    if (!accountId || state.status !== 'ready' || saving.current) return false
    const controller = new AbortController()
    saving.current = controller
    setState((previous) => ({
      ...previous, decoration, dirty: true, status: 'saving', notice: '계정에 저장하고 있습니다.',
    }))
    try {
      const phone = await saveAccountPhone(accountId, state.revision, decoration, controller.signal)
      if (!phone || controller.signal.aborted) return false
      setState({ ...phone, dirty: false, status: 'ready', notice: '계정에 저장했습니다.' })
      return true
    } catch (error) {
      if (!controller.signal.aborted) {
        const conflict = error instanceof PhoneConflictError
        setState((previous) => ({
          ...previous,
          status: conflict ? 'conflict' : 'ready',
          notice: conflict
            ? '다른 창에서 먼저 저장했습니다. 현재 편집 내용을 보관하려면 이 창을 유지하세요. 최신 저장본을 다시 불러올 수 있습니다.'
            : '계정 저장을 확인하지 못했습니다. 편집 내용은 유지됩니다.',
        }))
      }
      return false
    } finally {
      saving.current = null
    }
  }

  function reloadAccount() {
    if (state.status === 'conflict' &&
      !window.confirm('현재 편집 내용을 버리고 계정의 최신 저장본을 불러올까요?')) return
    setState((previous) => ({ ...previous, status: 'loading', notice: '계정 꾸미기를 불러오고 있습니다.' }))
    setReload((value) => value + 1)
  }

  function importGuest() {
    if (!guestDraft?.savedAt || state.revision !== 0 || state.dirty) return
    const draft = guestDraft.decoration
    const model = catalog.designs.find(({ id }) => id === draft.designId)?.name
    const color = catalog.colors.find(({ id }) => id === draft.colorId)?.name
    const wallpaper = catalog.wallpapers.find(({ id }) => id === draft.wallpaperId)?.name
    if (!window.confirm(
      `${model} · ${color} · ${wallpaper} · 스티커 ${draft.stickers.length}개\n\n` +
      '이 브라우저의 초안은 계정 정보가 없습니다. 본인의 꾸미기가 맞다면 현재 로그인한 계정에 저장할까요?',
    )) return
    void saveToAccount(draft)
    setGuestDraft(null)
  }

  return {
    ...state,
    update,
    saveGuest,
    saveToAccount,
    reloadAccount,
    importGuest,
    canImport: !!accountId && state.status === 'ready' && state.revision === 0 &&
      !state.dirty && !!guestDraft?.savedAt,
  }
}
