import { test, expect, type Page } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

function labelInput(page: Page) {
  return page.getByLabel(/label/i).or(page.locator('label').filter({ hasText: /label/i }).locator('..').locator('input'))
}

test('shows empty state when no crops exist', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await expect(page.getByText('No crops yet')).toBeVisible()
})

test('a saved crop appears in the crops list', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByPlaceholder('e.g. Tomato').fill('Rosemary')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Tuscan Blue')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await page.goto(`${BASE}/crops/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await expect(page.getByText('Rosemary')).toBeVisible()
})

test('tapping a crop card navigates to the detail page', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByPlaceholder('e.g. Tomato').fill('Lavender')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Hidcote')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await page.goto(`${BASE}/crops/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText('Lavender').click()

  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  await expect(page.getByText('Lavender')).toBeVisible()
})

test('back button on detail page returns to crops list', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByPlaceholder('e.g. Tomato').fill('Sage')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Common')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()

  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  await page.getByRole('button', { name: /Back/ }).click()

  await expect(page).toHaveURL(`${BASE}/crops/`)
})

test('detail page shows "No lessons yet" for a newly created crop', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Chives')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Garlic')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await expect(page.getByText('No lessons yet')).toBeVisible()
})

test('adding a lesson makes it appear in the lessons list', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Kale')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Lacinato')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await page.getByRole('button', { name: '+ Add lesson' }).click()
  await page.getByPlaceholder('What did you learn?').fill('Needs full sun to thrive')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByText('Needs full sun to thrive')).toBeVisible()
  await expect(page.getByRole('button', { name: '+ Add lesson' })).toBeVisible()
})

test('cancelling the lesson form does not add the lesson', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Chard')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Rainbow')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await page.getByRole('button', { name: '+ Add lesson' }).click()
  await page.getByPlaceholder('What did you learn?').fill('Draft lesson')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByText('Draft lesson')).not.toBeVisible()
  await expect(page.getByText('No lessons yet')).toBeVisible()
})

test('lesson save button is disabled until text is entered', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Spinach')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Bloomsdale')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await page.getByRole('button', { name: '+ Add lesson' }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()

  await page.getByPlaceholder('What did you learn?').fill('Water deeply')
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled()
})

test('yearly instance card shows "From seed" for a seed-grown crop', async ({ page }) => {
  const year = new Date().getFullYear()

  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Beans')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold').fill('Provider')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await expect(page.getByText(`${year} · North bed`)).toBeVisible()
  await expect(page.getByText('From seed')).toBeVisible()
})

test('yearly instance card shows nursery name for a nursery-sourced crop', async ({ page }) => {
  const year = new Date().getFullYear()

  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Peppers')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold').fill('Shishito')
  await page.getByPlaceholder('Nursery name').fill('Green Thumb')
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  await expect(page.getByText(`${year} · North bed`)).toBeVisible()
  await expect(page.getByText('Green Thumb')).toBeVisible()
})

test('instance card shows the label', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('garden-journal', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction(['cropTypes', 'cropInstances'], 'readwrite')
      tx.objectStore('cropTypes').put({ id: 'tomato', name: 'Tomato', lessons: [] })
      tx.objectStore('cropInstances').put({
        id: 'north', cropTypeId: 'tomato', label: 'North bed', variety: 'Roma', varietyKey: 'Roma',
        year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z',
      })
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  }))
  await page.goto(`${BASE}/crops/detail/?id=tomato`)
  const instance = page.locator('a[href*="instanceId=north"]')
  await expect(instance).toContainText('North bed')
  await expect(instance).toContainText('North bed · Roma')
})

// An unassigned image with an obsolete tag exposes accidental tag-based reads.
async function seedUnassignedPhoto(page: Page) {
  await page.goto(`${BASE}/crops/`)
  await expect(page.getByText('No crops yet')).toBeVisible()
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('garden-journal', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['cropTypes', 'cropInstances', 'entryPhotos'], 'readwrite')
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => { db.close(); resolve() }
      const createdAt = '2026-06-01T12:00:00Z'
      tx.objectStore('cropTypes').put({ id: 'tomato', name: 'Tomato', lessons: [] })
      tx.objectStore('cropInstances').put({
        id: 'north', cropTypeId: 'tomato', label: 'North bed', varietyKey: '',
        year: 2026, source: { type: 'seed' }, createdAt,
      })
      const png = document.createElement('canvas').toDataURL().split(',')[1]
      tx.objectStore('entryPhotos').put({
        id: 'unused', entryId: 'entry', cropTypeIds: ['tomato'], entryDate: '2026-06-01',
        createdAt, data: Uint8Array.from(atob(png), c => c.charCodeAt(0)).buffer, mimeType: 'image/png',
      })
    }
  }))
}

async function expectSwatch(page: Page, name: RegExp) {
  const card = page.getByRole('link', { name })
  await expect(card).toBeVisible()
  const swatch = card.locator('[style*="background-color"]')
  await expect(swatch).toBeVisible()
  await expect(swatch).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(card.locator('img')).toHaveCount(0)
}

test('crops grid renders colour swatches when no cover photo exists', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await seedUnassignedPhoto(page)
  // Remount the grid without aborting in-flight Next.js prefetches on WebKit.
  await page.getByRole('link', { name: /Journal/ }).click()
  await page.waitForURL(/\/journal\/?$/)
  await page.getByRole('link', { name: /Crops/ }).click()
  await expectSwatch(page, /Tomato/)
  expect(errors).toEqual([])
})

test('detail page instance card shows colour swatch when the instance has no photo', async ({ page }) => {
  await seedUnassignedPhoto(page)
  await page.goto(`${BASE}/crops/detail/?id=tomato`)
  await expectSwatch(page, /North bed/)
})
