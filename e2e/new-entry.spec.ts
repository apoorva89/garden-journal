import { test, expect, type Page } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

async function pickDateInSheet(page: Page, isoDate: string) {
  const [year, month, day] = isoDate.split('-').map(Number)
  await page.getByRole('button', { name: /Change entry date/ }).click()
  await page.getByLabel('Month').selectOption(String(month))
  await page.getByLabel('Day').selectOption(String(day))
  await page.getByLabel('Year').selectOption(String(year))
  await page.getByRole('button', { name: 'Confirm' }).click()
}

// Minimal 1×1 PNG — valid image for file input tests
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

test('photos added to a new entry appear in the feed', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  await page.locator('input[type="file"]').setInputFiles({
    name: 'garden.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  })
  // Thumbnail appears in the form once the image has been processed
  await expect(page.locator('img[alt="Photo 1"]')).toBeVisible()

  await page.getByPlaceholder('What happened in the garden today?').fill('Photo test entry')
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  // PhotoStrip renders an img inside the entry card
  await expect(page.locator('.rounded-2xl img').first()).toBeVisible()
})

test('photos can be tagged with crop tags in a new entry', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  await page.locator('input[type="file"]').setInputFiles({
    name: 'garden.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  })
  await expect(page.locator('img[alt="Photo 1"]')).toBeVisible()

  // Clicking the thumbnail opens the crop tag sheet
  await page.locator('img[alt="Photo 1"]').click()
  await expect(page.getByText('Tag crops in photo')).toBeVisible()

  // Create a brand-new crop and confirm it is auto-checked
  await page.getByText('Create new crop').click()
  await page.getByPlaceholder('Crop name…').fill('Sunflowers')
  await page.getByRole('button', { name: 'Add' }).click()

  // Done button reflects the 1 selected crop
  await expect(page.getByRole('button', { name: /Done — 1 crop tagged/ })).toBeVisible()
  await page.getByRole('button', { name: /Done — 1 crop tagged/ }).click()

  // Badge appears on the photo thumbnail
  await expect(page.getByText('1 tagged')).toBeVisible()
})

test('a crop created in one entry is available in the next', async ({ page }) => {
  // Entry 1: navigate from /journal/ so Cancel (router.back) reliably returns there
  await page.goto(`${BASE}/journal/`)
  await page.getByRole('button', { name: 'New entry' }).click()
  await page.getByRole('button', { name: 'Start entry' }).click()
  await expect(page).toHaveURL(/journal\/new/)

  await page.locator('input[type="file"]').setInputFiles({
    name: 'garden.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  })
  await expect(page.locator('img[alt="Photo 1"]')).toBeVisible()

  await page.locator('img[alt="Photo 1"]').click()
  await page.getByText('Create new crop').click()
  await page.getByPlaceholder('Crop name…').fill('Lavender')
  await page.getByRole('button', { name: 'Add' }).click()
  await page.getByRole('button', { name: /Done/ }).click()

  // Cancel — createCropType already wrote to IndexedDB so Lavender persists
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page).toHaveURL(`${BASE}/journal/`)

  // Entry 2: open a new entry and verify Lavender shows up in the tag sheet
  await page.getByRole('button', { name: 'New entry' }).click()
  await page.getByRole('button', { name: 'Start entry' }).click()
  await expect(page).toHaveURL(/journal\/new/)

  await page.locator('input[type="file"]').setInputFiles({
    name: 'garden.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  })
  await expect(page.locator('img[alt="Photo 1"]')).toBeVisible()

  await page.locator('img[alt="Photo 1"]').click()
  await expect(page.getByText('Tag crops in photo')).toBeVisible()
  await expect(page.getByText('Lavender')).toBeVisible()
})

test('a photo can be removed from a new entry before saving', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  // Add two photos
  await page.locator('input[type="file"]').setInputFiles([
    { name: 'garden1.png', mimeType: 'image/png', buffer: TINY_PNG },
    { name: 'garden2.png', mimeType: 'image/png', buffer: TINY_PNG },
  ])
  await expect(page.locator('img[alt="Photo 1"]')).toBeVisible()
  await expect(page.locator('img[alt="Photo 2"]')).toBeVisible()

  // Remove the first photo
  await page.getByRole('button', { name: 'Remove Photo 1' }).click()

  // Photo 1 is gone; Photo 2 remains
  await expect(page.locator('img[alt="Photo 1"]')).not.toBeVisible()
  await expect(page.locator('img[alt="Photo 2"]')).toBeVisible()

  // Save and verify only one photo was persisted
  await page.getByPlaceholder('What happened in the garden today?').fill('Remove photo test')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page).toHaveURL(`${BASE}/journal/`)

  // Open the saved entry and confirm exactly one photo is stored
  await page.locator('a[href*="/journal/entry"]').first().click()
  await expect(page.locator('[data-testid="read-photo"]')).toHaveCount(1)
})

test('cancelling a new entry does not add it to the feed', async ({ page }) => {
  // Navigate from /journal/ so that Cancel (router.back) reliably returns there
  await page.goto(`${BASE}/journal/`)
  await page.getByRole('button', { name: 'New entry' }).click()
  await page.getByRole('button', { name: 'Start entry' }).click()
  await expect(page).toHaveURL(/journal\/new/)

  await page.getByPlaceholder('What happened in the garden today?').fill('Entry that should not be saved')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await expect(page.getByText('Entry that should not be saved')).not.toBeVisible()
})

test('date picker updates the form header and the saved entry date', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  // Use the 1st of the current month — always ≤ today and in the month the feed shows by default
  const today = new Date()
  const targetDate = `${today.toISOString().slice(0, 7)}-01`
  const d = new Date(`${targetDate}T00:00:00`)
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const day = d.getDate()
  const month = d.toLocaleDateString('en-GB', { month: 'long' })

  await pickDateInSheet(page, targetDate)

  // The date header in the form re-renders immediately with the new date
  await expect(page.locator('body')).toContainText(`${weekday}, ${day} ${month}`)

  await page.getByPlaceholder('What happened in the garden today?').fill('Date picker entry')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page).toHaveURL(`${BASE}/journal/`)

  // The entry card in the feed shows the updated date in its heading
  await expect(page.locator('h2').first()).toContainText(`${weekday}, ${day} ${month}`)
})

test('entry feed is ordered newest date first', async ({ page }) => {
  // Both dates must be in the current month (the feed's default view) and ≤ today.
  // 1st is always valid; for the second pick today's day (capped at 15).
  // Skip on the 1st of the month when only one distinct day is available.
  const today = new Date()
  const yearMonth = today.toISOString().slice(0, 7)
  const todayDay = today.getDate()
  if (todayDay === 1) {
    test.skip(true, 'Only one valid day in the current month on the 1st — cannot test ordering')
    return
  }
  const olderDate = `${yearMonth}-01`
  const newerDate = `${yearMonth}-${String(Math.min(todayDay, 15)).padStart(2, '0')}`

  // Create the older entry via the date picker sheet
  await page.goto(`${BASE}/journal/new/`)
  await pickDateInSheet(page, olderDate)
  await page.getByPlaceholder('What happened in the garden today?').fill('Older entry')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page).toHaveURL(`${BASE}/journal/`)

  // Create the newer entry via the date picker sheet
  await page.goto(`${BASE}/journal/new/`)
  await pickDateInSheet(page, newerDate)
  await page.getByPlaceholder('What happened in the garden today?').fill('Newer entry')
  await page.getByRole('button', { name: 'Save entry' }).click()
  await expect(page).toHaveURL(`${BASE}/journal/`)

  // Feed sorts by date descending — newer date must appear before older date
  const cards = page.locator('.rounded-2xl p.text-sm')
  await expect(cards.first()).toContainText('Newer entry')
  await expect(cards.nth(1)).toContainText('Older entry')
})

test('new entry form pre-fills the date from the ?date query param', async ({ page }) => {
  const targetDate = '2024-03-15'
  const d = new Date(`${targetDate}T00:00:00`)
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const day = d.getDate()
  const month = d.toLocaleDateString('en-GB', { month: 'long' })
  const year = d.getFullYear()

  await page.goto(`${BASE}/journal/new/?date=${targetDate}`)

  const pill = page.getByRole('button', { name: /Change entry date/ })
  await expect(pill).toContainText(`${weekday}, ${day} ${month} ${year}`)
})

test('changing the date in the sheet pre-fills the form with the updated date', async ({ page }) => {
  const targetDate = '2024-03-15'
  const d = new Date(`${targetDate}T00:00:00`)
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const day = d.getDate()
  const month = d.toLocaleDateString('en-GB', { month: 'long' })
  const year = d.getFullYear()
  const [y, m, dy] = targetDate.split('-').map(Number)

  await page.goto(`${BASE}/journal/`)
  await page.getByRole('button', { name: 'New entry' }).click()

  // Change the date inside the sheet — scope to the sheet dialog to avoid
  // matching the CalendarStrip's Previous/Next month buttons in the background
  const sheet = page.getByRole('dialog', { name: 'New entry date' })
  await sheet.getByRole('button', { name: /Change entry date/ }).click()
  await sheet.getByLabel('Month').selectOption(String(m))
  await sheet.getByLabel('Day').selectOption(String(dy))
  await sheet.getByLabel('Year').selectOption(String(y))
  await sheet.getByRole('button', { name: 'Confirm' }).click()

  // Proceed to the form
  await page.getByRole('button', { name: 'Start entry' }).click()
  await expect(page).toHaveURL(/journal\/new/)

  // Form date pill reflects the date chosen in the sheet
  const pill = page.getByRole('button', { name: /Change entry date/ })
  await expect(pill).toContainText(`${weekday}, ${day} ${month} ${year}`)
})

test.describe('date pill sheet', () => {
  test('Confirm updates the date header', async ({ page }) => {
    await page.goto(`${BASE}/journal/new/`)

    const targetDate = '2024-03-15'
    const d = new Date(`${targetDate}T00:00:00`)
    const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
    const day = d.getDate()
    const month = d.toLocaleDateString('en-GB', { month: 'long' })

    const pill = page.getByRole('button', { name: /Change entry date/ })
    await expect(pill).toBeVisible()
    await expect(pill).toHaveCSS('border-top-style', 'solid')

    await pickDateInSheet(page, targetDate)

    await expect(pill).toContainText(`${weekday}, ${day} ${month}`)
  })

  test('Cancel discards the change and closes the sheet', async ({ page }) => {
    await page.goto(`${BASE}/journal/new/`)

    const pill = page.getByRole('button', { name: /Change entry date/ })
    const originalText = await pill.textContent()

    await pill.click()
    await expect(page.getByLabel('Month')).toBeVisible()

    await page.getByLabel('Month').selectOption('1')
    await page.getByRole('dialog', { name: 'Pick entry date' }).getByRole('button', { name: 'Cancel' }).click()

    await expect(page.getByLabel('Month')).not.toBeVisible()
    expect(await pill.textContent()).toBe(originalText)
  })
})

test.describe('touchscreen date pill sheet', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('tapping the date pill opens the picker sheet', async ({ page }) => {
    await page.goto(`${BASE}/journal/new/`)

    const pill = page.getByRole('button', { name: /Change entry date/ })
    await pill.tap()
    await expect(page.getByLabel('Month')).toBeVisible()
  })
})
