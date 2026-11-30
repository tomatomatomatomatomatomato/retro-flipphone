import { test, expect, type Page } from '@playwright/test'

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

test('messages from account A appear in A’s outbox and B’s inbox after reload', async ({ page, browser, baseURL }) => {
  const bob = await browser.newPage({ baseURL })
  const bobId = '22222222-2222-4222-8222-222222222222'
  const senderNumber = '12345678'
  const recipientNumber = '23456789'
  const content = '안녕, 문자 테스트 📱'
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
          return route.fulfill({ json: { user: { userNumber: number, creditBalance: 0 } } })
        if (request.method() === 'POST') {
          expect(number).toBe(senderNumber)
          expect(path).toBe('/api/messages')
          expect(request.postDataJSON()).toEqual({ recipientNumber, content })
          stored.push({ id: 1, senderNumber, recipientNumber, content, sentAt: '2026-12-01T00:00:00.000Z' })
          return route.fulfill({ status: 201, json: { sent: true } })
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
    .filter({ hasText: '슬림 폴더' })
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
  await expect(page.locator('.phone.design-slim')).toBeVisible()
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
  await page.route('http://localhost:8788/api/**', (route) =>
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
  await expect(sticker).toHaveAttribute('style', /left: 25%; top: 40%;.*rotate\(30deg\) scale\(1.5\)/)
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
    const lid = await page.locator('.phone-top').boundingBox()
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
