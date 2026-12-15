import { test, expect } from '@playwright/test'
import { advance, birdX, field, flap, gateWidth, newFlight } from '../src/domain/eggBird.js'

test('flight boundaries, gate collision, safe passage, single scoring and reset', () => {
  const flight = newFlight()
  flap(flight)
  advance(flight)
  expect(flight.y).toBeLessThan(60)
  flight.gates[0].x = birdX - gateWidth - 6
  advance(flight)
  expect(flight.score).toBe(1)
  for (let i = 0; i < 30; i++) advance(flight)
  expect(flight.score).toBe(1)
  for (const y of [4, field-4, 27, 93]) {
    const hit = newFlight()
    hit.y = y
    hit.gates[0].x = birdX
    advance(hit)
    expect(hit.over).toBe(true)
    expect(hit.score).toBe(0)
  }
  expect(newFlight()).toMatchObject({ score: 0, over: false, y: 60 })
})

test('four selected phone displays host the game and return to the clock', async ({ page }) => {
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await page.goto('/')
  for (const [name, id] of [['메탈 폴더','metal'],['초콜릿 폴더','gloss'],['슬라이드폰','slider'],['안테나 폴더','antenna']]) {
    await button('폰꾸미기').click()
    await button(new RegExp(name)).click()
    await button('왼쪽').click()
    await button('미니게임').click()
    const canvas = page.locator(`.phone.design-${id}.view-front .phone-screen canvas`)
    await expect(canvas).toBeVisible()
    await expect(canvas).toHaveCSS('object-fit', 'contain')
    await expect(page.locator('.screen-clock')).toHaveCount(0)
    await canvas.click()
    await expect(button('날갯짓')).toBeVisible()
    await button('게임 나가기').click()
    await expect(page.locator('.screen-clock')).toBeVisible()
    await expect(page.locator('canvas')).toHaveCount(0)
  }
})

test('touch screen starts and flaps on a narrow phone, then game over and restart', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, hasTouch: true, viewport: { width: 360, height: 740 } })
  try {
    await page.goto('/')
    await page.getByRole('button', { name: '미니게임' }).tap()
    const canvas = page.locator('.game-screen canvas')
    await canvas.tap()
    await page.waitForTimeout(450)
    await canvas.tap()
    await page.waitForTimeout(700)
    await expect(page.getByRole('button', { name: '날갯짓' })).toBeVisible()
    await expect(page.getByText('GAME OVER')).toBeVisible()
    await page.getByRole('button', { name: '다시 시작' }).tap()
    await expect(page.getByLabel('게임 점수')).toHaveText('0')
    await expect(page.getByText('GAME OVER')).toHaveCount(0)
  } finally {
    await page.close()
  }
})
