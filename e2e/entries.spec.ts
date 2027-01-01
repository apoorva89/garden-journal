import { test, expect, type Page } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

// Minimal 1×1 PNG — valid image for file input tests
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

test('creates a journal entry and it appears in the feed', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  const entryText = 'Planted tomatoes today in the raised bed.'
  await page.getByPlaceholder('What happened in the garden today?').fill(entryText)
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await expect(page.getByText(entryText)).toBeVisible()
})

test('tapping an entry opens in read mode showing static content', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  const entryText = 'Watered the beans and checked for aphids.'
  await page.getByPlaceholder('What happened in the garden today?').fill(entryText)
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText(entryText).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await expect(page.getByTestId('entry-text')).toHaveText(entryText)
  await expect(page.getByPlaceholder('What happened in the garden today?')).not.toBeVisible()
})

test('read mode shows back and edit buttons', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  await page.getByPlaceholder('What happened in the garden today?').fill('Pruned the roses.')
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText('Pruned the roses.').click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible()
})

test('Edit button switches to edit mode with editable textarea', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  const entryText = 'Sowed carrot seeds in row 3.'
  await page.getByPlaceholder('What happened in the garden today?').fill(entryText)
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText(entryText).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await page.getByRole('button', { name: 'Edit' }).click()

  await expect(page.getByPlaceholder('What happened in the garden today?')).toHaveValue(entryText)
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible()
})

test('Cancel from edit mode returns to read mode, not the journal list', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  const entryText = 'Harvested first courgette of the season.'
  await page.getByPlaceholder('What happened in the garden today?').fill(entryText)
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText(entryText).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByPlaceholder('What happened in the garden today?').fill('Changed text.')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await expect(page.getByTestId('entry-text')).toHaveText(entryText)
  await expect(page.getByPlaceholder('What happened in the garden today?')).not.toBeVisible()
})

test('Save from edit mode returns to read mode showing updated content', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  const originalText = 'Checked soil moisture.'
  await page.getByPlaceholder('What happened in the garden today?').fill(originalText)
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText(originalText).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await page.getByRole('button', { name: 'Edit' }).click()

  const updatedText = 'Checked soil moisture and added compost.'
  await page.getByPlaceholder('What happened in the garden today?').fill(updatedText)
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await expect(page.getByTestId('entry-text')).toHaveText(updatedText)
  await expect(page.getByPlaceholder('What happened in the garden today?')).not.toBeVisible()
})

async function editEntryWithPhoto(page: Page) {
  await page.goto(`${BASE}/journal/new/`)

  await page.locator('input[type="file"]').setInputFiles({
    name: 'garden.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  })
  await expect(page.locator('img[alt="Photo 1"]')).toBeVisible()
  await page.getByPlaceholder('What happened in the garden today?').fill('Entry with a photo.')
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText('Entry with a photo.').click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await expect(page.getByTestId('read-photo')).toHaveCount(1)

  await page.getByRole('button', { name: 'Edit' }).click()
}

test('no crop-tagging control in entry detail', async ({ page }) => {
  await editEntryWithPhoto(page)
  const remove = page.getByRole('button', { name: 'Remove photo' })
  await expect(remove).toBeVisible()
  await remove.locator('..').locator('img').click()
  await expect(page.getByText('Tag crops in photo')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /tag crops/i })).toHaveCount(0)
  await expect(page.getByText(/\d+ tagged/i)).toHaveCount(0)
})

test('Cancel in edit mode restores a photo removed during editing', async ({ page }) => {
  await editEntryWithPhoto(page)
  await page.getByRole('button', { name: 'Remove photo' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByTestId('read-photo')).toHaveCount(1)
})

test('next-season note shown in read mode only when present', async ({ page }) => {
  await page.goto(`${BASE}/journal/new/`)

  const entryText = 'Added mulch around strawberries.'
  const nextNote = 'Try a different variety next year.'
  await page.getByPlaceholder('What happened in the garden today?').fill(entryText)
  await page.getByRole('button', { name: /Notes for next season/i }).click()
  await page.getByPlaceholder('What would you do differently next year?').fill(nextNote)
  await page.getByRole('button', { name: 'Save entry' }).click()

  await expect(page).toHaveURL(`${BASE}/journal/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText(entryText).click()

  await expect(page).toHaveURL(new RegExp(BASE + '/journal/entry/'))
  await expect(page.getByTestId('next-season-note')).toHaveText(nextNote)
})
