import { test, expect } from '@playwright/test'

test('frame and navigation stay in place across pages without horizontal overflow', async ({ page }) => {
  await page.goto('/')
  for (const [width, height] of [[1280, 720], [1920, 1080], [360, 800], [320, 720]]) {
    await page.setViewportSize({ width, height })
    const shell = page.locator('.site-shell')
    const menu = page.getByRole('navigation')
    const start = await shell.boundingBox()
    const menuStart = await menu.boundingBox()
    const mainStart = await page.locator('main').boundingBox()
    for (const name of ['문자함', '폰꾸미기', '알 관리', '미니게임', '홈']) {
      const tab = menu.getByRole('button', { name, exact: true })
      await tab.click()
      await expect(tab).toHaveAttribute('aria-current', 'page')
      await page.evaluate('window.scrollTo(0,0)')
      if (width >= 851) expect(await shell.boundingBox()).toEqual(start)
      expect(await menu.boundingBox()).toEqual(menuStart)
      const main = await page.locator('main').boundingBox()
      expect(main?.x).toBe(mainStart?.x)
      expect(main?.y).toBe(mainStart?.y)
      expect(main?.width).toBe(mainStart?.width)
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width)
    }
  }
})
