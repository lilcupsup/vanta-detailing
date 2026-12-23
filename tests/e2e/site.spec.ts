import { test, expect, type Page } from '@playwright/test'
async function visitPage(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'networkidle' })
}
test('localized catalog adapts and opens service details', async ({ page }) => {
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await visitPage(page, '/ru')
    for (const l of ['en', 'hy', 'ru']) {
      await page.getByLabel('Language').selectOption(l)
      await expect(page.locator('html')).toHaveAttribute('lang', l)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  }
  await page.locator('.tile').first().click()
  await expect(page.locator('.rate')).toHaveCount(4)
})
test('guest chooses multiple services, changes language, reschedules and cancels', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await visitPage(page, '/ru/book')
  await page.locator('input[name=make]').fill('Mini')
  await page.locator('input[name=model]').fill('Cooper')
  const next = () => page.locator('aside .cta').click()
  await next()
  await page.locator('.choice').first().click()
  await page.locator('.choice').last().click()
  await page.getByLabel('Language').selectOption('hy')
  await expect(page.locator('.choice.selected')).toHaveCount(2)
  await page.getByLabel('Language').selectOption('ru')
  await next()
  await next()
  await page.locator('.dates button:enabled').nth(4).click()
  await page.locator('.times button').first().click()
  await next()
  await page.locator('input[name=name]').fill('Vanta Test')
  await page.locator('input[name=phone]').fill('+37400000888')
  await next()
  await expect(page.locator('.visit h1')).toContainText('подтверждена', { timeout: 12000 })
  const link = await page.locator('.visit input').inputValue()
  expect(link).toContain('#')
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Календарь' }).click()
  expect((await file).suggestedFilename()).toContain('.ics')
  await visitPage(page, link)
  await page.getByRole('button', { name: 'Перенести' }).click()
  await page.locator('.dates button:enabled').nth(6).click()
  await page.locator('.times button').last().click()
  await page.getByRole('button', { name: 'Перенести' }).click()
  await expect(page.locator('.picker')).toHaveCount(0)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Отменить запись' }).click()
  await expect(page.locator('.visit h1')).toHaveText('Отменена')
  await page.reload()
  await expect(page.locator('.visit h1')).toHaveText('Отменена')
})
export async function login(page: Page, user = 'owner') {
  await visitPage(page, '/ru/admin')
  await page.locator('input[name=email]').fill(user + '@vanta.test')
  await page.locator('input[name=password]').fill(process.env.DEMO_PASSWORD!)
  await page.locator('form .cta').click()
  await expect(page.locator('.login')).toHaveCount(0, { timeout: 12000 })
}
test('employee sign in', async ({ page }) => {
  await login(page)
})
test('access checks, admin calendars, edits and sign out', async ({ page }) => {
  expect((await page.request.get('/api/staff')).status()).toBe(403)
  expect((await page.request.get('/api/jobs')).status()).toBe(403)
  await login(page)
  await expect(page.locator('.stats')).toBeVisible()
  await page.getByRole('button', { name: 'Календарь', exact: true }).click()
  await page.getByRole('button', { name: 'Месяц', exact: true }).click()
  await expect(page.locator('.monthGrid button')).toHaveCount(
    new Date(
      Date.UTC(
        +new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Yerevan' }).slice(0, 4),
        +new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Yerevan' }).slice(5, 7),
        0,
      ),
    ).getUTCDate(),
  )
  await page.locator('.monthGrid button').first().click()
  await page.locator('aside nav').getByText('Услуги').click()
  await page.locator('.records button').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.locator('input[name=price0]').fill('15100')
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.records button').first().click()
  await expect(page.locator('input[name=price0]')).toHaveValue('15100')
  await page.locator('input[name=price0]').fill('15000')
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByText('Выйти').click()
  await page.waitForURL('**/ru')
  expect((await page.request.get('/api/staff')).status()).toBe(403)
  await login(page, 'staff1')
  const view = await (await page.request.get('/api/staff')).json()
  expect(view.admin).toBeNull()
  expect(new Set(view.visits.map((v: { staffId: string }) => v.staffId)).size).toBeLessThanOrEqual(1)
  expect((await page.request.get('/api/admin?id=' + crypto.randomUUID())).status()).toBe(403)
})
test('wrong credentials and single-use password reset', async ({ page }) => {
  await visitPage(page, '/ru/login')
  const email = 'staff4@vanta.test'
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', 'intentionally-wrong')
  await page.click('form .cta')
  await expect(page.locator('.notice')).toContainText('Неверный')
  const { readdir, readFile } = await import('node:fs/promises')
  const dir = '.local/test-mail/'
  const before = await readdir(dir).catch(() => [] as string[])
  const res = await page.request.post('/api/reset', {
    data: { email, lang: 'ru' },
    headers: { origin: 'http://localhost:3207' },
  })
  expect(res.ok()).toBeTruthy()
  const path = (await readdir(dir)).find((f) => !before.includes(f))!
  const code = (await readFile(dir + path, 'utf-8')).split('#')[1]
  const reset = (c: string) =>
    page.request.post('/api/reset', {
      headers: { origin: 'http://localhost:3207' },
      data: { code: c, password: process.env.DEMO_PASSWORD },
    })
  expect((await reset(code)).status()).toBe(200)
  expect((await reset(code)).status()).toBe(403)
  await login(page, 'staff4')
})
