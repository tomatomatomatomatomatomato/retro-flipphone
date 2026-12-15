import { test, expect, type Page } from '@playwright/test'
import type { PhoneDecoration } from '../src/domain/phone.js'

const storageKey = 'sb-auth-test-auth-token'
const userId = '11111111-1111-4111-8111-111111111111'
function fixtureSession(id = userId) {
  const now = Math.floor(Date.now() / 1000)
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, exp: now + 3600, iat: now, aud: 'authenticated', role: 'authenticated' })}.fixture-signature`
  return {
    access_token: token,
    refresh_token: 'test-only-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    user: {
      id,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: { provider: 'google', providers: ['google'] },
      user_metadata: {},
      identities: [{ id, provider: 'google' }],
      created_at: new Date().toISOString(),
    },
  }
}
async function seed(page: Page, id = userId) {
  await page.addInitScript(
    ({ key, value }) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem(key, JSON.stringify(value))
        sessionStorage.setItem('seeded', '1')
      }
    },
    { key: storageKey, value: fixtureSession(id) },
  )
}
async function authRoutes(page: Page) {
  await page.route(
    'https://auth-test.supabase.co/auth/v1/**',
    async (route) => {
      const url = route.request().url()
      if (url.includes('/settings'))
        return route.fulfill({ json: { external: { google: true } } })
      if (url.includes('/logout')) return route.fulfill({ status: 204 })
      if (url.includes('/token'))
        return route.fulfill({ json: fixtureSession() })
      if (url.includes('/user'))
        return route.fulfill({ json: fixtureSession().user })
      return route.fulfill({
        status: 200,
        body: 'Google redirect test fixture',
      })
    },
  )
}
async function goodApi(page: Page) {
  await page.route('http://localhost:8788/api/**', (route) =>
    route.fulfill({
      json: { user: { userNumber: '12345678', creditBalance: 0 } },
    }),
  )
}

function accountPhoneFixture() {
  const phones = new Map<string, { revision: number; savedAt: string; decoration: PhoneDecoration }>()
  const files = new Map<string, Map<string, Buffer>>()
  const fixture = {
    phones,
    failNextSave: false,
    async install(page: Page, accountId: string, userNumber: string) {
      await seed(page, accountId)
      await authRoutes(page)
      await page.route('http://localhost:8788/api/**', async (route) => {
        const request = route.request()
        const token = request.headers().authorization?.split('.')[1] ?? ''
        const { sub } = JSON.parse(Buffer.from(token, 'base64url').toString()) as { sub: string }
        expect(sub).toBe(accountId)
        const path = new URL(request.url()).pathname
        if (path === '/api/users/me')
          return route.fulfill({ json: { user: { userNumber, creditBalance: 0 } } })
        if (path === '/api/phone-images' || path.startsWith('/api/phone-images/')) {
          const library = files.get(sub) ?? new Map<string, Buffer>()
          if (request.method() === 'POST') {
            const id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
            const body = request.postDataBuffer()!
            library.set(id, body)
            files.set(sub, library)
            return route.fulfill({ status: 201, json: { image: { id, contentType: 'image/png', byteSize: body.length, state: 'ready' } } })
          }
          if (path === '/api/phone-images')
            return route.fulfill({ json: { images: [...library].map(([id, body]) => ({
              id, contentType: 'image/png', byteSize: body.length, state: 'ready',
            })) } })
          const body = library.get(path.split('/').at(-1)!)
          return body ? route.fulfill({ body, contentType: 'image/png' }) : route.fulfill({ status: 404 })
        }

        const existing = phones.get(sub)
        if (request.method() === 'GET') return route.fulfill({ json: { phone: existing ?? null } })
        expect(request.method()).toBe('PUT')
        const { revision, decoration } = request.postDataJSON() as { revision: number; decoration: PhoneDecoration }
        if (fixture.failNextSave) {
          fixture.failNextSave = false
          return route.fulfill({ status: 503, json: {} })
        }
        if ((existing?.revision ?? 0) !== revision)
          return route.fulfill({ status: 409, json: {} })
        const phone = { revision: revision + 1, decoration, savedAt: '2026-12-01T00:00:00.000Z' }
        phones.set(sub, phone)
        return route.fulfill({ json: { phone } })
      })
    },
  }
  return fixture
}

test('account phone survives relogin and isolated browser storage, including a wrapped sticker', async ({ page, browser, baseURL }) => {
  const fixture = accountPhoneFixture()
  const otherWindow = await browser.newPage({ baseURL })
  const accountB = await browser.newPage({ baseURL })
  const draftKey = 'retro-flipphone.draft.v1'
  const button = (target: Page, name: string) => target.getByRole('button', { name, exact: true })
  try {
    await fixture.install(page, userId, '12345678')
    await fixture.install(otherWindow, userId, '12345678')
    await fixture.install(accountB, '22222222-2222-4222-8222-222222222222', '23456789')
    await page.goto('/')
    await button(page, '폰꾸미기').click()
    await button(page, '왼쪽').click()
    await button(page, '스티커').click()
    await button(page, '리본 스티커 추가').click()
    const fragments = (target: Page) => target.locator('[data-sticker-id]')
    await expect(fragments(page)).toHaveCount(2)

    fixture.failNextSave = true
    await button(page, '계정에 저장').click()
    await expect(page.getByText('계정 저장을 확인하지 못했습니다.', { exact: false })).toBeVisible()
    await expect(fragments(page)).toHaveCount(2)
    expect(fixture.phones.has(userId)).toBe(false)
    await button(page, '계정에 저장').click()
    await expect(page.getByText('계정에 저장했습니다.')).toBeVisible()
    expect(fixture.phones.get(userId)?.decoration.stickers).toHaveLength(1)
    expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBeNull()

    await otherWindow.goto('/')
    await expect(otherWindow.getByText('계정에서 저장한 폰을 불러왔습니다.')).toBeVisible()
    await button(otherWindow, '왼쪽').click()
    await expect(fragments(otherWindow)).toHaveCount(2)
    expect(await otherWindow.evaluate((key) => localStorage.getItem(key), draftKey)).toBeNull()

    await button(page, '로그아웃').click()
    await expect(button(page, 'Google 로그인')).toBeEnabled()
    await expect(fragments(page)).toHaveCount(0)
    await page.evaluate(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), {
      key: storageKey, session: fixtureSession(),
    })
    await page.reload()
    await expect(page.getByText('계정에서 저장한 폰을 불러왔습니다.')).toBeVisible()
    await button(page, '왼쪽').click()
    await expect(fragments(page)).toHaveCount(2)

    await accountB.goto('/')
    await expect(accountB.getByText('계정에 저장된 꾸미기가 없습니다.')).toBeVisible()
    await expect(fragments(accountB)).toHaveCount(0)
    expect(fixture.phones.size).toBe(1)
  } finally {
    await Promise.all([otherWindow.close(), accountB.close()])
  }
})

test('new models keep their own decorations and private images restore in another browser context', async ({ page, browser, baseURL }) => {
  const fixture = accountPhoneFixture()
  const fresh = await browser.newPage({ baseURL })
  const bob = await browser.newPage({ baseURL })
  const button = (target: Page, name: string | RegExp) => target.getByRole('button', { name, exact: typeof name === 'string' })
  try {
    await fixture.install(page, userId, '12345678')
    await fixture.install(fresh, userId, '12345678')
    await fixture.install(bob, '22222222-2222-4222-8222-222222222222', '23456789')
    await page.goto('/')
    await button(page, '폰꾸미기').click()
    for (const [name, model] of [['메탈 폴더', 'metal'], ['초콜릿 폴더', 'gloss'], ['슬라이드폰', 'slider'],
      ['안테나 폴더', 'antenna']]) {
      await button(page, new RegExp(name)).click()
      for (const [label, direction] of [['앞면', 'front'], ['뒷면', 'back'], ['왼쪽', 'left'], ['오른쪽', 'right']]) {
        await button(page, label).click()
        await expect(page.locator(`.phone.design-${model}.view-${direction}`)).toBeVisible()
        const housing = page.locator('.render-housing')
        await expect(housing).toHaveAttribute('src', new RegExp('/phones/' + model + '/' + direction + '-'))
        await expect(page.locator('.render-screen')).toHaveCount(direction === 'back' ? 0 : 1)
        if (model === 'metal' || model === 'gloss')
          await expect(page.locator('.render-clock')).toHaveCount(direction === 'back' ? 1 : 0)
      }
    }
    await button(page, /슬라이드폰/).click()
    await button(page, '왼쪽').click()
    await button(page, '스티커').click()
    const input = page.getByLabel('개인 스티커 이미지 선택')
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=', 'base64')
    await input.setInputFiles({ name: 'transparent.png', mimeType: 'image/png', buffer: png })
    await expect(page.getByAltText('업로드 전 미리보기')).toBeVisible()
    await expect(page.getByText('transparent.png', { exact: true })).toBeVisible()
    await button(page, '이미지 업로드').click()
    await expect(page.getByRole('status').filter({ hasText: '업로드를 완료했습니다.' })).toBeVisible()
    await button(page, '개인 스티커 1 적용').click()
    const fragments = page.locator('.sticker-fragment:has(img.sticker-image)')
    await expect(fragments).toHaveCount(2)
    const stickerId = await fragments.first().getAttribute('data-sticker-id')
    await expect(page.locator(`.sticker-fragment[data-sticker-id="${stickerId}"]`)).toHaveCount(2)
    for (const surface of ['left-side', 'front']) {
      const pieces = page.locator(`[data-sticker-surface="${surface}"] .sticker-strip`)
      expect(await pieces.count()).toBeGreaterThan(1)
      await expect(pieces.first().locator('img.sticker-image')).toBeVisible()
    }
    await button(page, '배경화면').click()
    await button(page, '개인 배경화면 1 적용').click()
    await page.getByLabel('배경화면 맞춤').selectOption('contain')
    await expect(page.locator('.screen-wallpaper-image')).toHaveCSS('object-fit', 'contain')
    await expect(page.locator('.phone-screen')).toHaveCSS('overflow', 'hidden')
    await expect(page.locator('.screen-clock')).toBeVisible()

    await button(page, /초콜릿 폴더/).click()
    await expect(page.locator('.screen-wallpaper-image')).toHaveCount(0)
    for (const model of [/메탈 폴더/, /초콜릿 폴더/]) {
      await button(page, model).click()
      await button(page, '오른쪽').click()
      await button(page, '배경화면').click()
      await button(page, '개인 배경화면 1 적용').click()
      // Applying wallpaper returns the preview to the front.
      await button(page, '오른쪽').click()
      await expect(page.locator('.render-screen .screen-wallpaper-image')).toBeVisible()
      await expect(page.locator('.render-screen')).toHaveCSS('overflow', 'hidden')
      await button(page, '스티커').click()
      await button(page, '개인 스티커 1 적용').click()
      await expect(fragments).toHaveCount(2)
      await expect(fragments.first()).toHaveCSS('mask-image', /right-0\.webp/)
    }
    await button(page, /슬라이드폰/).click()
    await expect(page.locator('.screen-wallpaper-image')).toBeVisible()
    await button(page, '계정에 저장').click()
    await expect(page.getByText('계정에 저장했습니다.')).toBeVisible()

    await page.reload()
    await expect(page.locator('.phone.design-slider .screen-wallpaper-image')).toBeVisible()
    await fresh.goto('/')
    await expect(fresh.locator('.phone.design-slider .screen-wallpaper-image')).toBeVisible()
    await button(fresh, '왼쪽').click()
    await expect(fresh.locator('.sticker-fragment:has(img.sticker-image)')).toHaveCount(2)
    await button(fresh, '폰꾸미기').click()
    for (const model of [/메탈 폴더/, /초콜릿 폴더/]) {
      await button(fresh, model).click()
      await button(fresh, '오른쪽').click()
      await expect(fresh.locator('.render-screen .screen-wallpaper-image')).toBeVisible()
      await expect(fresh.locator('.sticker-fragment:has(img.sticker-image)')).toHaveCount(2)
    }
    await bob.goto('/')
    await expect(bob.locator('.phone.design-metal')).toBeVisible()
    await expect(bob.locator('.screen-wallpaper-image')).toHaveCount(0)
  } finally {
    await Promise.all([fresh.close(), bob.close()])
  }
})

test('browser draft is imported only after confirmation and server storage wins thereafter', async ({ page }) => {
  const fixture = accountPhoneFixture()
  await fixture.install(page, userId, '12345678')
  const draftKey = 'retro-flipphone.draft.v1'
  const guest = {
    version: 1, savedAt: '2026-11-01T00:00:00.000Z',
    decoration: {
      designId: 'slim', colorId: 'mint', wallpaperId: 'night',
      stickers: [{ id: 'old-star', catalogId: 'star', direction: 'front', x: 50, y: 80, rotation: 30 }],
    },
  }
  await page.addInitScript(({ key, guest }) => localStorage.setItem(key, JSON.stringify(guest)), {
    key: draftKey, guest,
  })
  await page.goto('/')
  const importButton = page.getByRole('button', { name: '이 브라우저 초안을 계정에 가져오기' })
  await expect(importButton).toBeVisible()
  await expect(page.locator('[data-sticker-id="old-star"]')).toHaveCount(0)
  expect(fixture.phones.size).toBe(0)
  page.once('dialog', (dialog) => void dialog.dismiss())
  await importButton.click()
  expect(fixture.phones.size).toBe(0)
  page.once('dialog', (dialog) => void dialog.accept())
  await importButton.click()
  await expect(page.getByText('계정에 저장했습니다.')).toBeVisible()
  expect(fixture.phones.get(userId)?.decoration.stickers[0].surface).toBe('front-bottom')
  expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBe(JSON.stringify(guest))

  const saved = fixture.phones.get(userId)!
  fixture.phones.set(userId, {
    ...saved, revision: 2, decoration: { ...saved.decoration, designId: 'square' },
  })
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await expect(page.locator('.design-grid button')).toHaveCount(4)
  await page.getByRole('button', { name: /메탈 폴더/ }).click()
  await page.getByRole('button', { name: '계정에 저장', exact: true }).click()
  await expect(page.getByText('다른 창에서 먼저 저장했습니다.', { exact: false })).toBeVisible()
  expect(fixture.phones.get(userId)?.decoration.designId).toBe('square')
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: '계정 꾸미기 다시 불러오기' }).click()
  await expect(page.getByText('계정에서 저장한 폰을 불러왔습니다.')).toBeVisible()
  await expect(page.getByRole('button', { name: /스퀘어 폴더/ })).toHaveCount(0)
  await expect(page.locator('.phone.design-square [data-sticker-id="old-star"]')).toBeVisible()
  await page.reload()
  await expect(page.getByText('계정에서 저장한 폰을 불러왔습니다.')).toBeVisible()
  await expect(page.locator('.home-decoration h4')).toHaveText('스퀘어 폴더')
  await expect(importButton).toHaveCount(0)
  expect(await page.evaluate((key) => localStorage.getItem(key), draftKey)).toBe(JSON.stringify(guest))
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page.getByRole('button', { name: /메탈 폴더/ }).click()
  expect(fixture.phones.get(userId)?.decoration.designId).toBe('square')
  await page.getByRole('button', { name: '계정에 저장', exact: true }).click()
  await expect(page.getByText('계정에 저장했습니다.')).toBeVisible()
  expect(fixture.phones.get(userId)?.decoration.otherModels?.square.stickers[0].id).toBe('old-star')
})

test('egg bird score sync across browser sessions and recoverable save failure', async ({ page, browser, baseURL }) => {
  let best = 0
  let fail = false
  const other = await browser.newPage({ baseURL })
  try {
    for (const client of [page, other]) {
      await seed(client)
      await authRoutes(client)
      await goodApi(client)
      await client.route('http://localhost:8788/api/games/egg-bird/best', route => {
        const request = route.request()
        expect(request.headers().authorization).toMatch(/^Bearer /)
        if (request.method() === 'PUT') {
          if (fail) return route.abort()
          best = Math.max(best, request.postDataJSON().score)
        }
        return route.fulfill({ json: { best } })
      })
    }
    await page.clock.install({ time: new Date('2026-12-15T10:00:00Z') })
    await page.goto('/')
    await expect(page.getByTestId('user-number')).toContainText('1234')
    await page.getByRole('button', { name: '미니게임' }).click()
    await page.clock.pauseAt(new Date('2026-12-15T10:00:30Z'))
    await page.getByRole('button', { name: '게임 시작' }).click()
    async function passGate() {
      await page.clock.runFor(512)
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Space')
        await page.clock.runFor(656)
      }
      await expect(page.getByLabel('게임 점수')).toHaveText('1')
    }
    await passGate()
    await page.clock.runFor(1500)
    await expect(page.getByText('GAME OVER')).toBeVisible()
    await expect.poll(() => best).toBe(1)
    await other.goto('/')
    await expect(other.getByTestId('user-number')).toContainText('1234')
    await other.getByRole('button', { name: '미니게임' }).click()
    await expect(other.getByLabel('최고 기록')).toHaveText('1')
    await page.getByRole('button', { name: '다시 시작' }).click()
    await expect(page.getByLabel('게임 점수')).toHaveText('0')
    await page.clock.runFor(1500)
    await expect(page.getByLabel('최고 기록')).toHaveText('1')
    fail = true
    best = 0
    await page.getByRole('button', { name: '게임 나가기' }).click()
    await page.getByRole('button', { name: '미니게임' }).click()
    await page.getByRole('button', { name: '게임 시작' }).click()
    await passGate()
    await page.clock.runFor(1500)
    await expect(page.getByText(/기록 저장에 실패/)).toBeVisible()
    await page.getByRole('button', { name: '다시 시작' }).click()
    await expect(page.getByLabel('최고 기록')).toHaveText('1')
  } finally {
    await other.close()
  }
})

test('gift confirmation, retry and balance sync across browsers, empty balance blocks composing', async ({ page, browser, baseURL }) => {
  const second = await browser.newPage({ baseURL })
  const ids = new Set<string>()
  let balance = 100
  let attempts = 0
  try {
    for (const client of [page, second]) {
      await seed(client)
      await authRoutes(client)
      await goodApi(client)
      await client.route('http://localhost:8788/api/credits**', async route => {
        const request = route.request()
        if (request.method() === 'POST') {
          const { recipientNumber, amount, requestId } = request.postDataJSON()
          expect(recipientNumber).toBe('23456789')
          expect(amount).toBe(100)
          expect(requestId).toMatch(/^[a-f0-9-]{36}$/)
          ids.add(requestId)
          if (++attempts === 1) return route.abort()
          balance -= amount
        }
        return route.fulfill({ json: { balance, messageCost: 1, history: balance ? [] : [
          { id: 1, kind: 'sent', amount: 100, peer: '23456789', createdAt: new Date().toISOString() },
        ] } })
      })
      await client.goto('/')
      await expect(client.getByTestId('credit-balance')).toHaveText('100알')
    }
    await page.getByRole('button', { name: '알 관리' }).click()
    const submit = page.getByRole('button', { name: '알 선물하기' })
    await page.getByLabel('받는 번호').fill('12345678')
    await page.getByLabel('선물할 알 수량').fill('100')
    await submit.click()
    await expect(page.getByText('자신에게 알을 선물할 수 없습니다.')).toBeVisible()
    await page.getByLabel('받는 번호').fill('23456789')
    page.once('dialog', dialog => dialog.dismiss())
    await submit.click()
    expect(attempts).toBe(0)
    page.on('dialog', dialog => dialog.accept())
    await submit.click()
    await expect(page.getByText(/선물 결과를 확인하지 못했습니다/)).toBeVisible()
    await submit.click()
    await expect(page.getByText('선물 발송 23456789')).toBeVisible()
    expect(ids.size).toBe(1)
    await second.reload()
    await expect(second.getByTestId('credit-balance')).toHaveText('0알')
    await page.getByRole('button', { name: '문자함' }).click()
    await page.getByRole('button', { name: '문자 작성' }).click()
    await expect(page.getByText('보유한 알이 부족하여 문자를 보낼 수 없습니다.')).toBeVisible()
    await expect(page.getByRole('button', { name: '문자 보내기' })).toBeDisabled()
  } finally {
    await second.close()
  }
})

test('messages from account A appear in A’s outbox and B’s inbox after reload', async ({ page, browser, baseURL }) => {
  const bob = await browser.newPage({ baseURL })
  const bobId = '22222222-2222-4222-8222-222222222222'
  const senderNumber = '12345678'
  const recipientNumber = '23456789'
  const content = '안녕, 문자 테스트 📱'
  const reply = '답장 받았어?'
  const stored: { id: number; senderNumber: string; recipientNumber: string; content: string; sentAt: string }[] = []
  try {
    for (const [account, id, number] of [[page, userId, senderNumber], [bob, bobId, recipientNumber]] as const) {
      await seed(account, id)
      await authRoutes(account)
      await account.route('http://localhost:8788/api/**', async (route) => {
        const request = route.request()
        expect(request.headers().authorization).toMatch(/^Bearer \S+$/)
        const jwt = request.headers().authorization?.split('.')[1] ?? ''
        expect(JSON.parse(Buffer.from(jwt, 'base64url').toString()).sub).toBe(id)
        const path = new URL(request.url()).pathname
        if (path === '/api/users/me')
          return route.fulfill({ json: { user: { userNumber: number, creditBalance: 100 } } })
        if (path === '/api/credits')
          return route.fulfill({ json: { balance: 100-stored.filter(m => m.senderNumber === number).length, messageCost: 1, history: [] } })
        if (request.method() === 'POST') {
          expect(path).toBe('/api/messages')
          const target = number === senderNumber ? recipientNumber : senderNumber
          const text = number === senderNumber ? content : reply
          expect(request.postDataJSON()).toEqual({ recipientNumber: target, content: text, requestId: expect.any(String) })
          stored.push({ id: stored.length+1, senderNumber: number, recipientNumber: target, content: text, sentAt: '2026-12-01T00:00:00.000Z' })
          return route.fulfill({ status: 201, json: { sent: true, credits: { balance: 99, messageCost: 1, history: [] } } })
        }
        const messages = stored.filter((message) => path.endsWith('/inbox')
          ? message.recipientNumber === number
          : message.senderNumber === number)
        return route.fulfill({ json: { messages } })
      })
    }

    await page.goto('/')
    await page.getByRole('button', { name: '문자함' }).click()
    await page.getByRole('button', { name: '문자 작성' }).click()
    await page.getByLabel('받는 번호').fill(recipientNumber)
    await page.getByLabel('문자 내용').fill('📱'.repeat(101))
    await expect(page.getByLabel('문자 글자 수')).toHaveText('100 / 100자')
    await page.getByLabel('문자 내용').fill(content)
    await page.getByRole('button', { name: '문자 보내기' }).click()
    await expect(page.getByText('문자를 보냈습니다.')).toBeVisible()
    await expect(page.getByText(content)).toBeVisible()
    await page.getByRole('button', { name: '홈', exact: true }).click()
    await expect(page.getByTestId('credit-balance')).toHaveText('99알')
    await page.getByRole('button', { name: '문자함' }).click()
    await page.getByRole('button', { name: '보낸 문자', exact: true }).click()

    await bob.goto('/')
    await bob.getByRole('button', { name: '문자함' }).click()
    await expect(bob.getByText(content)).toBeVisible()
    await expect(bob.getByText(`보낸 번호 ${senderNumber}`)).toBeVisible()
    await expect(bob.getByText(`받는 번호 ${recipientNumber}`)).toBeVisible()
    await expect(bob.locator('time')).toHaveAttribute('datetime', stored[0].sentAt)
    await bob.reload()
    await bob.getByRole('button', { name: '문자함' }).click()
    await expect(bob.getByText(content)).toBeVisible()
    await bob.getByRole('button', { name: '보낸 문자', exact: true }).click()
    await expect(bob.getByText('아직 보낸 문자가 없습니다.')).toBeVisible()
    await bob.getByRole('button', { name: '받은 문자', exact: true }).click()
    await bob.getByRole('button', { name: '답장' }).click()
    await expect(bob.getByLabel('받는 번호')).toHaveValue(senderNumber)
    await expect(bob.getByLabel('문자 내용')).toHaveValue('')
    await bob.getByLabel('문자 내용').fill(reply)
    await bob.getByRole('button', { name: '문자 보내기' }).click()
    await expect(bob.getByText(reply)).toBeVisible()
    await expect(bob.getByRole('button', { name: '답장' })).toHaveCount(0)
    await bob.getByRole('button', { name: '문자 작성' }).click()
    await expect(bob.getByLabel('받는 번호')).toHaveValue('')
    await expect(bob.getByText(/보유 알 99알/)).toBeVisible()
    await page.getByRole('button', { name: '받은 문자', exact: true }).click()
    await expect(page.getByText(reply)).toBeVisible()
  } finally {
    await bob.close()
  }
})

test('guest can decorate; Google login uses PKCE and saves the dirty phone first', async ({
  page,
}) => {
  await authRoutes(page)
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: 'Google 로그인', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page.getByRole('button', { name: '딸기 우유', exact: true }).click()
  await page.getByRole('button', { name: '메인으로', exact: true }).click()
  await page.getByRole('button', { name: 'Google 로그인', exact: true }).click()
  await page.waitForURL('https://auth-test.supabase.co/auth/v1/authorize**')
  const url = new URL(page.url())
  expect(url.searchParams.get('provider')).toBe('google')
  expect(url.searchParams.get('redirect_to')).toBe('http://localhost:5175/')
  expect(url.searchParams.get('code_challenge')).toBeTruthy()
  await page.goto('/')
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('retro-flipphone.draft.v1')!).decoration
          .colorId,
    ),
  ).toBe('pink')
})
test('session restoration, bootstrap, refresh and logout remove user data', async ({
  page,
}) => {
  await seed(page)
  await authRoutes(page)
  let created = false
  let posts = 0
  await page.route('http://localhost:8788/api/**', (route) => {
    expect(route.request().headers().authorization).toMatch(/^Bearer /)
    if (route.request().method() === 'POST') {
      created = true
      posts++
    }
    return created
      ? route.fulfill({
          json: { user: { userNumber: '12345678', creditBalance: 0 } },
        })
      : route.fulfill({
          status: 404,
          json: { error: { code: 'USER_NOT_FOUND' } },
        })
  })
  await page.goto('/')
  await expect(page.getByTestId('user-number')).toHaveText('1234-5678')
  await expect(page.getByTestId('credit-balance')).toHaveText('0알')
  expect(posts).toBe(1)
  await page.reload()
  await expect(page.getByTestId('user-number')).toHaveText('1234-5678')
  expect(posts).toBe(1)
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.getByTestId('user-number')).toHaveText('—')
  await expect(
    page.getByRole('button', { name: 'Google 로그인', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('user-number')).toHaveText('—')
})
test('PKCE callback is exchanged once under StrictMode', async ({ page }) => {
  await page.addInitScript(
    (key) =>
      localStorage.setItem(
        key + '-code-verifier',
        JSON.stringify('fixture-code-verifier'),
      ),
    storageKey,
  )
  let exchanges = 0
  await page.route('https://auth-test.supabase.co/auth/v1/**', (route) => {
    if (route.request().url().includes('/token')) exchanges++
    return route.fulfill({ json: fixtureSession() })
  })
  await goodApi(page)
  await page.goto('/?code=fixture-code')
  await expect(page.getByTestId('user-number')).toHaveText('1234-5678')
  expect(exchanges).toBe(1)
  await expect(page).toHaveURL('http://localhost:5175/')
})
test('API failure shows retry without fake account data; retry recovers', async ({
  page,
}) => {
  await seed(page)
  await authRoutes(page)
  let failed = true
  await page.route('http://localhost:8788/api/**', (route) =>
    failed
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: { user: { userNumber: '87654321', creditBalance: 0 } },
        }),
  )
  await page.goto('/')
  await expect(
    page.getByRole('button', { name: '다시 불러오기' }),
  ).toBeVisible()
  await expect(page.getByTestId('user-number')).toHaveText('—')
  failed = false
  await page.getByRole('button', { name: '다시 불러오기' }).click()
  await expect(page.getByTestId('user-number')).toHaveText('8765-4321')
})
test('repeated 401 refreshes only once and offers logout', async ({
  page,
}) => {
  await seed(page)
  let refreshes = 0
  let requests = 0
  await page.route('https://auth-test.supabase.co/auth/v1/**', (route) => {
    refreshes++
    return route.fulfill({ json: fixtureSession() })
  })
  await page.route('http://localhost:8788/api/**', (route) => {
    requests++
    return route.fulfill({ status: 401, json: {} })
  })
  await page.goto('/')
  await expect(page.locator('.auth-status')).toContainText('세션이 만료')
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Google 로그인' })).toHaveCount(0)
  expect(refreshes).toBe(1)
  expect(requests).toBe(2)
  await expect(page.getByTestId('user-number')).toHaveText('—')
})
test('logout during pending request cannot restore old user information', async ({
  page,
}) => {
  await seed(page)
  await authRoutes(page)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('http://localhost:8788/api/**', async (route) => {
    await pending
    await route
      .fulfill({ json: { user: { userNumber: '12345678', creditBalance: 0 } } })
      .catch(() => {})
  })
  await page.goto('/')
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  release()
  await expect(
    page.getByRole('button', { name: 'Google 로그인', exact: true }),
  ).toBeVisible()
  await expect(page.getByTestId('user-number')).toHaveText('—')
})
test('OAuth cancellation shows recoverable error', async ({ page }) => {
  await authRoutes(page)
  await page.goto('/?error=access_denied&error_description=cancelled')
  await expect(page.locator('.auth-status')).toContainText('취소')
  await expect(
    page.getByRole('button', { name: 'Google 로그인', exact: true }),
  ).toBeVisible()
})
test('phone editing, four directions and local draft remain available', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page
    .locator('.design-grid button')
    .filter({ hasText: '안테나 폴더' })
    .click()
  await page.getByRole('button', { name: '스티커', exact: true }).click()
  for (const side of ['앞면', '뒷면', '왼쪽', '오른쪽']) {
    await page.getByRole('button', { name: side, exact: true }).click()
    await page
      .getByRole('button', { name: '별 스티커 추가', exact: true })
      .click()
    await expect(page.locator('.placed-sticker')).toHaveCount(1)
  }
  await page.getByRole('button', { name: '임시 저장하기', exact: true }).click()
  await page.reload()
  await expect(page.locator('.phone.design-antenna')).toBeVisible()
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('retro-flipphone.draft.v1')!).decoration
          .stickers.length,
    ),
  ).toBe(4)
})

test('token refresh recovers from one expired API request', async ({
  page,
}) => {
  await seed(page)
  await authRoutes(page)
  let requests = 0
  await page.route('http://localhost:8788/api/phone-decoration', (route) =>
    route.fulfill({ json: { phone: null } }),
  )
  await page.route('http://localhost:8788/api/users/me', (route) =>
    ++requests === 1
      ? route.fulfill({ status: 401, json: {} })
      : route.fulfill({
          json: { user: { userNumber: '12345678', creditBalance: 7 } },
        }),
  )
  await page.goto('/')
  await expect(page.getByTestId('credit-balance')).toHaveText('7알')
  expect(requests).toBe(2)
})
test('account switch discards old profile while loading the new account', async ({
  page,
}) => {
  await seed(page)
  await authRoutes(page)
  const next = fixtureSession('22222222-2222-4222-8222-222222222222')
  await page.route('http://localhost:8788/api/**', (route) =>
    route.fulfill({
      json: {
        user: {
          userNumber:
            route.request().headers().authorization ===
            `Bearer ${next.access_token}`
              ? '87654321'
              : '12345678',
          creditBalance: 0,
        },
      },
    }),
  )
  await page.goto('/')
  await expect(page.getByTestId('user-number')).toHaveText('1234-5678')
  await page.evaluate(
    ({ key, value }) => {
      localStorage.setItem(key, JSON.stringify(value))
      const channel = new BroadcastChannel(key)
      channel.postMessage({ event: 'SIGNED_IN', session: value })
      channel.close()
    },
    { key: storageKey, value: next },
  )
  await expect(page.getByTestId('user-number')).toHaveText('8765-4321')
})
test('logout failure is reported, with retry still available', async ({
  page,
}) => {
  await seed(page)
  await goodApi(page)
  await page.route('https://auth-test.supabase.co/auth/v1/**', (route) =>
    route.fulfill({ status: 500, json: { message: 'fixture failure' } }),
  )
  await page.goto('/')
  await expect(page.getByTestId('user-number')).toHaveText('1234-5678')
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.locator('.auth-status')).toContainText('로그아웃에 실패')
  await expect(page.getByTestId('user-number')).toHaveText('—')
  await expect(
    page.getByRole('button', { name: '로그아웃', exact: true }),
  ).toBeEnabled()
})
test('invalid API profile is not displayed', async ({ page }) => {
  await seed(page)
  await authRoutes(page)
  await page.route('http://localhost:8788/api/**', (route) =>
    route.fulfill({
      json: { user: { userNumber: 'bad', creditBalance: -10 } },
    }),
  )
  await page.goto('/')
  await expect(page.locator('.auth-status')).toContainText('응답 형식')
  await expect(page.getByTestId('user-number')).toHaveText('—')
})

test('disabled Google provider reports the live configuration error without leaving the editor', async ({ page }) => {
  await page.route('https://auth-test.supabase.co/auth/v1/settings', (route) =>
    route.fulfill({ json: { external: { google: false } } }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page.locator('header').getByRole('button', { name: 'Google 로그인' }).click()
  await expect(page.locator('.auth-status')).toContainText('비활성화')
  await expect(page.getByRole('heading', { name: '꾸미기 도구' })).toBeVisible()
  await expect(page).toHaveURL('http://localhost:5175/')
})

test('old sticker drafts retain position and rotation when resized and saved', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'retro-flipphone.draft.v1'
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, JSON.stringify({
      version: 1, savedAt: new Date().toISOString(),
      decoration: {
        designId: 'classic', colorId: 'silver', wallpaperId: 'sky',
        stickers: [{ id: 'old-star', catalogId: 'star', direction: 'front', x: 25, y: 40, rotation: 30 }],
      },
    }))
  })
  await page.goto('/')
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page.getByRole('button', { name: '별 스티커', exact: true }).click()
  const size = page.getByRole('slider', { name: '크기' })
  await expect(size).toHaveValue('100')
  await size.press('End')
  await page.getByRole('button', { name: '임시 저장하기' }).click()
  await page.reload()
  const sticker = page.locator('.placed-sticker')
  await expect(sticker).toHaveAttribute('style', /left: 25%; top: 40%;.*rotate\(30deg\) scale\(4\)/)
})

for (const [model, title, nav] of [
  ['metal', '메탈 폴더', 276], ['gloss', '초콜릿 폴더', 276],
  ['slider', '슬라이드폰', 253], ['antenna', '안테나 폴더', 278],
] as const) {
  test(`${model} sticker masks cover glass, bezel, controls and all views`, async ({ page }) => {
    await page.goto('/')
    const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
    await click('폰꾸미기')
    await click(title)
    await click('스티커')
    const star = page.locator('.placed-sticker')
    const checkMask = async () => {
      const alpha = await page.evaluate(`(async () => {
        const target = document.querySelector('.placed-sticker')
        const phone = target.closest('.phone')
        const housing = phone.querySelector('.render-housing').getBoundingClientRect()
        const box = target.getBoundingClientRect()
        const mask = new Image()
        mask.src = getComputedStyle(phone.querySelector('.sticker-fragment')).maskImage.slice(5,-2)
        await mask.decode()
        const ctx = document.createElement('canvas').getContext('2d')
        const x = (box.x + box.width/2 - housing.x) / housing.width * mask.width
        const y = (box.y + box.height/2 - housing.y) / housing.height * mask.height
        ctx.drawImage(mask, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1)
        return ctx.getImageData(0,0,1,1).data[3]
      })()`)
      expect(alpha).toBeGreaterThan(180)
    }
    await click('별 스티커 추가')
    const phone = (await page.locator('.phone').boundingBox())!
    const screen = (await page.locator('.render-screen').boundingBox())!
    const center = phone.x + phone.width/2
    for (const [x,y] of [[center,screen.y+screen.height/2], [screen.x,screen.y+screen.height/2],
      [center,phone.y+nav*phone.height/460], [center,phone.y+359*phone.height/460],
      [phone.x+12,phone.y+22]]) {
      const box = (await star.boundingBox())!
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
      await page.mouse.down()
      await page.mouse.move(x,y,{ steps: 4 })
      await page.mouse.up()
      const moved = (await star.boundingBox())!
      expect(Math.hypot(moved.x+moved.width/2-x,moved.y+moved.height/2-y)).toBeLessThan(3)
      await checkMask()
    }
    await star.press('Delete')
    for (const direction of ['뒷면','왼쪽','오른쪽']) {
      await click(direction)
      await click('별 스티커 추가')
      await checkMask()
      await star.press('Delete')
    }
  })
}

test('preview pan stays independent of saved sticker coordinates at 150%', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const stage = page.locator('.preview-stage')
  const phone = page.locator('.phone')
  const star = page.locator('.placed-sticker')
  async function drag(x: number, y: number, dx: number, dy: number) {
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+dx,y+dy,{ steps: 3 })
    await page.mouse.up()
  }
  await page.goto('/')
  await button('폰꾸미기').click()
  const frame = (await stage.boundingBox())!
  for (let i=0; i<6; i++) await button('확대').click()
  await expect(button('확대')).toBeDisabled()
  await expect(page.getByLabel('확대 비율')).toHaveText('150%')
  for (const model of ['초콜릿 폴더','슬라이드폰','안테나 폴더','메탈 폴더']) {
    await button(model).click()
    for (const view of ['왼쪽','오른쪽','뒷면','앞면']) {
      await button(view).click()
      const before = (await phone.boundingBox())!
      await drag(frame.x+12,frame.y+50,30,45)
      const after = (await phone.boundingBox())!
      expect(after.x-before.x).toBeCloseTo(30,0)
      expect(after.y-before.y).toBeCloseTo(45,0)
      await button('중앙으로').click()
      expect(await phone.boundingBox()).toEqual(before)
    }
  }
  expect(await stage.boundingBox()).toEqual(frame)
  await button('스티커').click()
  await button('별 스티커 추가').click()
  await drag(frame.x+12,frame.y+50,40,60)
  const style = await star.getAttribute('style')
  const box = (await star.boundingBox())!
  const x = box.x+box.width/2, y = box.y+box.height/2
  await page.mouse.move(x,y)
  await page.keyboard.down('Space')
  await drag(x,y,15,25)
  await page.keyboard.up('Space')
  expect(await star.getAttribute('style')).toBe(style)
  expect((await star.boundingBox())!.x-box.x).toBeCloseTo(15,0)
  const moved = await phone.boundingBox()
  await drag(x+15,y+25,30,40)
  expect(await phone.boundingBox()).toEqual(moved)
  expect(await star.getAttribute('style')).not.toBe(style)
  await page.getByRole('slider',{ name: '회전' }).press('ArrowRight')
  await page.getByRole('slider',{ name: '크기' }).press('ArrowRight')
  const edited = await star.getAttribute('style')
  await button('임시 저장하기').click()
  await page.reload()
  await expect(star).toHaveAttribute('style',edited!)
  await expect(page.getByLabel('확대 비율')).toHaveText('90%')
})

test('front and side stickers share one saved draft and render on their visible surfaces', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page.getByRole('button', { name: '스티커', exact: true }).click()
  const addStar = page.getByRole('button', { name: '별 스티커 추가' })
  const placed = page.locator('button.placed-sticker')
  await addStar.click()
  for (let step = 0; step < 20; step++) await placed.press('ArrowDown')

  for (const direction of ['왼쪽', '오른쪽']) {
    await page.getByRole('button', { name: direction, exact: true }).click()
    await expect(page.locator('[data-sticker-surface="front"]').first()).toBeVisible()
    await expect(placed).toHaveCount(0)
    await addStar.click()
    const edge = await placed.boundingBox()
    const lid = await page.locator('.render-housing').boundingBox()
    expect(edge).toBeTruthy()
    expect(lid).toBeTruthy()
    const center = edge!.x + edge!.width / 2
    expect(direction === '왼쪽' ? center > lid!.x + lid!.width / 2 : center < lid!.x + lid!.width / 2).toBe(true)
    const y = edge!.y + edge!.height / 2
    await page.mouse.move(center, y)
    await page.mouse.down()
    await page.mouse.move(center + (direction === '왼쪽' ? -4 : 4), y + 12)
    await page.mouse.up()
    expect((await placed.boundingBox())!.y).toBeGreaterThan(edge!.y + 8)
    const before = await placed.getAttribute('style')
    await placed.press('ArrowDown')
    expect(await placed.getAttribute('style')).not.toBe(before)
  }

  await page.getByRole('button', { name: '임시 저장하기' }).click()
  await page.reload()
  await expect(placed).toHaveCount(1)
  await expect(page.locator('[data-sticker-surface$="-side"]')).toHaveCount(2)
  const surfaces = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('retro-flipphone.draft.v1')!).decoration.stickers
      .map((sticker: { surface: string }) => sticker.surface),
  )
  expect(surfaces).toEqual(['front-bottom', 'left-side', 'right-side'])
  await page.getByRole('button', { name: '오른쪽', exact: true }).click()
  await expect(placed).toHaveCount(1)
  await expect(page.locator('[data-sticker-surface="right-side"]')).toHaveCount(1)
})

test('a single sticker wraps in both directions and restores its clipped surfaces', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const fragments = (id: string) => page.locator(`[data-sticker-id="${id}"]`)
  await page.goto('/')
  await button('폰꾸미기').click()
  await page.getByRole('button', { name: /초콜릿 폴더/ }).click()
  await button('왼쪽').click()
  await button('스티커').click()
  await button('리본 스티커 추가').click()
  const id = (await page.locator('[data-sticker-surface="left-side"]').getAttribute('data-sticker-id'))!
  await expect(fragments(id)).toHaveCount(2)
  const size = page.getByRole('slider', { name: '크기' })
  await size.press('Home')
  await expect(fragments(id)).toHaveCount(1)
  await size.press('End')
  await expect(fragments(id)).toHaveCount(2)

  await button('앞면').click()
  await expect(fragments(id).filter({ hasText: '🎀' }).first()).toBeVisible()
  await button('별 스티커 추가').click()
  const star = button('별 스티커')
  const center = (await star.boundingBox())!
  await page.mouse.move(center.x + center.width / 2, center.y + center.height / 2)
  await page.mouse.down()
  await page.mouse.move(center.x + center.width / 2 + 150, center.y + center.height / 2)
  await page.mouse.up()
  await expect(page.locator('[data-sticker-surface="left-side"]')).toHaveCount(2)
  await button('임시 저장하기').click()
  await page.reload()
  await expect(page.locator('[data-sticker-surface="left-side"]')).toHaveCount(2)
  await button('왼쪽').click()
  await expect(fragments(id)).toHaveCount(2)
  const savedIds = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('retro-flipphone.draft.v1')!).decoration.stickers
      .map((row: { id: string }) => row.id),
  )
  expect(savedIds).toHaveLength(2)
  expect(new Set(savedIds).size).toBe(2)
})

test('new body types preserve separate sticker edits and projected drag handles', async ({ page }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await page.goto('/')
  await button('폰꾸미기').click()
  await button(/슬라이드폰/).click()
  await expect(page.locator('.render-housing')).toHaveAttribute('src', /slider\/front-/)
  await button('왼쪽').click()
  await button('스티커').click()
  await button('별 스티커 추가').click()
  const star = button('별 스티커')
  const frame = page.locator('.sticker-handles')
  const resize = button('스티커 크기 조절 핸들 4')
  const before = (await frame.boundingBox())!
  const corner = (await resize.boundingBox())!
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2)
  await page.mouse.down()
  await page.mouse.move(corner.x + 18, corner.y + 18, { steps: 4 })
  await page.mouse.up()
  const after = (await frame.boundingBox())!
  expect(after.width).toBeGreaterThan(before.width)
  expect(Math.abs(after.x + after.width / 2 - (before.x + before.width / 2))).toBeLessThan(1)
  expect(Math.abs(after.y + after.height / 2 - (before.y + before.height / 2))).toBeLessThan(1)
  await expect(page.locator('.sticker-fragment')).toHaveCount(2)
  const turn = (await button('스티커 회전 핸들').boundingBox())!
  await page.mouse.move(turn.x + turn.width / 2, turn.y + turn.height / 2)
  await page.mouse.down()
  await page.mouse.move(after.x + after.width + 18, after.y + after.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByRole('slider', { name: '회전' })).toHaveValue('90')
  await expect(page.locator('.sticker-fragment')).toHaveCount(2)
  const position = await star.getAttribute('style')
  await button(/안테나 폴더/).click()
  await expect(page.locator('.render-housing')).toHaveAttribute('src', /antenna\/left-/)
  await expect(star).toHaveCount(0)
  await button(/슬라이드폰/).click()
  await expect(star).toHaveAttribute('style', position!)
  await button('앞면').click()
  await button('별 연결 스티커').click()
  await expect(frame).toBeVisible()
  await button('임시 저장하기').click()
  await expect(frame).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.phone.design-slider')).toBeVisible()
  await button('왼쪽').click()
  await expect(star).toHaveAttribute('style', position!)
})

test('rendered colors and panel masks decode in all four views', async ({ page }) => {
  await page.goto('/')
  const samples = await page.evaluate(`(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 440
    canvas.height = 1060
    const ctx = canvas.getContext('2d', {willReadFrequently:true})
    const samples = []
    for (const model of ['slider', 'antenna', 'metal', 'gloss']) {
      for (const view of ['front', 'back', 'left', 'right']) {
        for (const finish of ['0','1','silver','blue','pink','cream','mint','purple']) {
          const img = new Image()
          img.src = '/phones/'+model+'/'+view+'-'+finish+'.webp'
          await img.decode()
          if (img.width !== 440 || img.height !== 1060) throw Error(img.src)
          ctx.clearRect(0,0,440,1060)
          ctx.drawImage(img,0,0)
          if (view === 'front' && model === 'slider') {
            samples.push([...ctx.getImageData(120,106,1,1).data])
          }
        }
      }
    }
    return samples
  })()`) as number[][]
  expect(samples[0][3]).toBe(255)
  expect(samples[1][3]).toBe(0)
  const chips = ['d9e2eb','a9cfe8','edc2d0','f7ebd3','b8d8cb','c9c0df']
  chips.forEach((hex,i) => {
    Buffer.from(hex, 'hex').forEach((channel,j) => {
      expect(Math.abs(samples[i+2][j]-channel)).toBeLessThan(20)
    })
  })
})

test('slider finish matches its chip and the screen slope mirrors across both side views', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '폰꾸미기', exact: true }).click()
  await page.getByRole('button', { name: /슬라이드폰/ }).click()
  const cream = page.getByRole('button', { name: '크림', exact: true })
  await cream.click()
  await expect(cream.locator('span')).toHaveCSS('background-color', 'rgb(247, 235, 211)')
  const housing = page.locator('.render-housing')
  await expect(housing).toHaveAttribute('src', '/phones/slider/front-cream.webp')
  await page.getByRole('button', { name: '왼쪽', exact: true }).click()
  await expect(housing).toHaveAttribute('src', '/phones/slider/left-cream.webp')
  const screen = page.locator('.render-screen')
  const slope = async () => Number((await screen.getAttribute('style'))?.split('matrix(')[1].split(',')[1])
  expect(await slope()).toBeGreaterThan(0)
  await page.getByRole('button', { name: '오른쪽', exact: true }).click()
  await expect(housing).toHaveAttribute('src', '/phones/slider/right-cream.webp')
  expect(await slope()).toBeLessThan(0)
})

test('clock advances in the device time zone and the phone fits at maximum zoom', async ({ browser }) => {
  const page = await browser.newPage({ timezoneId: 'Asia/Seoul', viewport: { width: 320, height: 700 } })
  try {
    await page.clock.install({ time: new Date('2026-11-25T14:58:55Z') })
    await page.goto('/')
    await expect(page.locator('.screen-clock')).toHaveText('23:58')
    await page.clock.fastForward(10_000)
    await expect(page.locator('.screen-clock')).toHaveText('23:59')
    await page.getByRole('button', { name: '확대' }).click()
    await page.getByRole('button', { name: '확대' }).click()
    const phone = (await page.locator('.phone').boundingBox())!
    const stage = (await page.locator('.preview-stage').boundingBox())!
    expect(phone.x).toBeGreaterThan(stage.x)
    expect(phone.y).toBeGreaterThan(stage.y)
    expect(phone.x + phone.width).toBeLessThan(stage.x + stage.width)
    expect(phone.y + phone.height).toBeLessThan(stage.y + stage.height)
  } finally {
    await page.close()
  }
})
