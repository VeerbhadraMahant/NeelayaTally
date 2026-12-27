import { expect, test, type Page } from '@playwright/test'

const FAKE = 'http://localhost:5199/e2e/fake.html'
const SCREENS = ['Add', 'Entries', 'Accounts', 'Projects', 'Borrowing', 'Monthly', 'Settings']

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => { throw error })
})

async function go(page: Page, screen: string) {
  const menu = page.getByRole('navigation')
  if (await menu.getByRole('link', { name: screen }).isVisible()) await menu.getByRole('link', { name: screen }).click()
  else {
    await menu.getByRole('link', { name: 'More' }).click()
    await page.getByRole('main').getByRole('link', { name: screen }).click()
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(screen === 'Add' ? 'Add entry' : screen)
}

test('from an empty sheet to a repaid loan', async ({ page }) => {
  await page.goto(`${FAKE}?empty`)
  await page.getByRole('button', { name: 'Connect to Google' }).click()
  await page.getByRole('button', { name: 'Create a new sheet' }).click()

  await go(page, 'Settings')
  for (const [number, client] of [['1', 'Sample client one'], ['2', 'Sample client two']]) {
    await page.getByRole('button', { name: 'Add project' }).click()
    await page.getByLabel('Number').fill(number)
    await page.getByLabel('Client name').fill(client)
    await page.getByLabel('Project quote').fill('5,000')
    await page.getByRole('button', { name: 'Save project' }).click()
    await expect(page.getByText(`Project ${number} saved.`)).toBeInViewport()
  }

  await go(page, 'Add')
  await page.getByLabel('Type').selectOption('Money in')
  await page.getByLabel('Amount').fill('3000')
  await page.getByLabel('Account').selectOption('Current')
  await page.getByLabel('Project').selectOption('2')
  await page.getByLabel('Category').selectOption('Project payment')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByText('Saved: Money in, ₹3,000')).toBeInViewport()

  await page.getByLabel('Amount').fill('1200')
  await page.getByLabel('Project').selectOption('1')
  await page.getByLabel('Category').selectOption('Carpenter')
  await page.getByLabel('Used someone else’s money').check()
  await page.getByLabel('Whose money').selectOption('2')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByText('Saved: Expense, ₹1,200')).toBeInViewport()

  await go(page, 'Borrowing')
  await expect(page.getByRole('main')).toContainText('1 Sample client one')
  await expect(page.getByRole('main')).toContainText('₹1,200')
  await page.reload() // what was saved is read back from the sheet
  await page.getByRole('link', { name: 'Record repayment' }).click()
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page.getByText('Saved: Repay, ₹1,200')).toBeInViewport()
  await go(page, 'Borrowing')
  await expect(page.getByText('Nobody owes anyone.')).toBeVisible()
  await expect(page.getByText('has used ₹1,200 more than')).toBeVisible()

  await go(page, 'Accounts')
  await expect(page.getByRole('region', { name: 'Current' })).toContainText('₹1,800')
  await go(page, 'Settings')
  await page.getByRole('button', { name: 'Update reports in sheet' }).click()
  await expect(page.getByText('Reports updated in the sheet.')).toBeInViewport()
})

test('fits the screen, with controls big enough to tap', async ({ page, isMobile }) => {
  await page.goto(FAKE)
  for (const screen of [...SCREENS, 'A project']) {
    if (screen === 'A project') {
      await go(page, 'Projects')
      await page.getByRole('link', { name: 'A Sample client A' }).click()
    } else await go(page, screen)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${screen} scrolls sideways`).toBeLessThanOrEqual(0)
    if (!isMobile) continue
    const small = await page.locator('button, select, input:not([type=checkbox]), summary, nav a').evaluateAll((all) =>
      all.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 80)))
    expect(small, screen).toEqual([])
  }
})

test('opens every screen in under a second with 5,000 entries', async ({ page }) => {
  await page.goto(`${FAKE}?copies=313`)
  await page.getByRole('navigation').waitFor()
  const slow: string[] = []
  for (const screen of SCREENS) {
    const start = Date.now()
    await go(page, screen)
    const took = Date.now() - start
    console.log(`${screen}: ${took} ms`)
    if (took >= 1000) slow.push(`${screen}: ${took} ms`)
  }
  expect(slow).toEqual([])
})

test('the built app opens without a connection after the first visit', async ({ page, context }) => {
  const refused: string[] = []
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) refused.push(m.text()) })
  // Google slows its script down after many automated visits, and this check does not need it.
  await context.route(/google/, (route) => route.abort())
  await page.goto('http://localhost:5197')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Connect to Google' })).toBeVisible()
  const icons = await page.evaluate(async () => (await (await fetch('manifest.webmanifest')).json()).icons.length)
  expect(icons).toBe(2)
  expect(refused).toEqual([])
})

test('the built app contains no made-up data', async ({ request }) => {
  const html = await (await request.get('http://localhost:5197')).text()
  const script = await (await request.get(`http://localhost:5197${/src="([^"]*index[^"]*\.js)"/.exec(html)![1]}`)).text()
  expect(script).toContain('Connect to Google')
  expect(script).not.toContain('Sample client')
})
