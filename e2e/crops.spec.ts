import { test, expect, type Page } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

function labelInput(page: Page) {
  return page.getByLabel(/label/i).or(page.locator('label').filter({ hasText: /label/i }).locator('..').locator('input'))
}

interface SeedCropOptions {
  cropTypeId: string
  cropTypeName: string
  instanceId: string
  label: string
  variety?: string
  year?: number
  source?: { type: 'seed' } | { type: 'nursery'; name: string }
}

async function seedCrop(page: Page, opts: SeedCropOptions) {
  const year = opts.year ?? new Date().getFullYear()
  const source = opts.source ?? { type: 'seed' }
  await page.evaluate(
    (o) => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('garden-journal', 1)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(['cropTypes', 'cropInstances'], 'readwrite')
        tx.objectStore('cropTypes').put({ id: o.cropTypeId, name: o.cropTypeName, lessons: [] })
        const instance: Record<string, unknown> = {
          id: o.instanceId, cropTypeId: o.cropTypeId, label: o.label,
          varietyKey: o.variety ?? '', year: o.year, source: o.source,
          createdAt: new Date().toISOString(),
        }
        if (o.variety) instance.variety = o.variety
        tx.objectStore('cropInstances').put(instance)
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => { db.close(); reject(tx.error) }
      }
    }),
    { ...opts, year, source },
  )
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

test('tapping a crop card navigates to detail page and back button returns to list', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, { cropTypeId: 'lavender', cropTypeName: 'Lavender', instanceId: 'lavender-1', label: 'North bed' })
  await page.reload()
  await page.getByTestId('loading').waitFor({ state: 'detached' })
  await page.getByText('Lavender').click()

  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  await expect(page.getByText('Lavender')).toBeVisible()

  await page.getByRole('button', { name: /Back/ }).click()

  await expect(page).toHaveURL(`${BASE}/crops/`)
})

test('detail page shows "No lessons yet" for a newly created crop', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, { cropTypeId: 'chives', cropTypeName: 'Chives', instanceId: 'chives-1', label: 'North bed' })
  await page.goto(`${BASE}/crops/detail/?id=chives`)

  await expect(page.getByText('No lessons yet')).toBeVisible()
})

test('adding a lesson makes it appear in the lessons list', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, { cropTypeId: 'kale', cropTypeName: 'Kale', instanceId: 'kale-1', label: 'North bed' })
  await page.goto(`${BASE}/crops/detail/?id=kale`)

  await page.getByRole('button', { name: '+ Add lesson' }).click()
  await page.getByPlaceholder('What did you learn?').fill('Needs full sun to thrive')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByText('Needs full sun to thrive')).toBeVisible()
  await expect(page.getByRole('button', { name: '+ Add lesson' })).toBeVisible()
})

test('cancelling the lesson form does not add the lesson', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, { cropTypeId: 'chard', cropTypeName: 'Chard', instanceId: 'chard-1', label: 'North bed' })
  await page.goto(`${BASE}/crops/detail/?id=chard`)

  await page.getByRole('button', { name: '+ Add lesson' }).click()
  await page.getByPlaceholder('What did you learn?').fill('Draft lesson')
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByText('Draft lesson')).not.toBeVisible()
  await expect(page.getByText('No lessons yet')).toBeVisible()
})

test('lesson save button is disabled until text is entered', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, { cropTypeId: 'spinach', cropTypeName: 'Spinach', instanceId: 'spinach-1', label: 'North bed' })
  await page.goto(`${BASE}/crops/detail/?id=spinach`)

  await page.getByRole('button', { name: '+ Add lesson' }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()

  await page.getByPlaceholder('What did you learn?').fill('Water deeply')
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled()
})

test('yearly instance card shows "From seed" for a seed-grown crop', async ({ page }) => {
  const year = new Date().getFullYear()
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, {
    cropTypeId: 'beans', cropTypeName: 'Beans',
    instanceId: 'beans-1', label: 'North bed', variety: 'Provider', year,
    source: { type: 'seed' },
  })
  await page.goto(`${BASE}/crops/detail/?id=beans`)

  await expect(page.getByText(`${year} · North bed`)).toBeVisible()
  await expect(page.getByText('From seed')).toBeVisible()
})

test('yearly instance card shows nursery name for a nursery-sourced crop', async ({ page }) => {
  const year = new Date().getFullYear()
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, {
    cropTypeId: 'peppers', cropTypeName: 'Peppers',
    instanceId: 'peppers-1', label: 'North bed', variety: 'Shishito', year,
    source: { type: 'nursery', name: 'Green Thumb' },
  })
  await page.goto(`${BASE}/crops/detail/?id=peppers`)

  await expect(page.getByText(`${year} · North bed`)).toBeVisible()
  await expect(page.getByText('Green Thumb')).toBeVisible()
})

test('instance card shows the label', async ({ page }) => {
  await page.goto(`${BASE}/crops/`)
  await seedCrop(page, {
    cropTypeId: 'tomato', cropTypeName: 'Tomato',
    instanceId: 'north', label: 'North bed', variety: 'Roma',
    year: 2026, source: { type: 'seed' },
  })
  await page.goto(`${BASE}/crops/detail/?id=tomato`)
  const instance = page.locator('a[href*="instanceId=north"]')
  await expect(instance).toContainText('North bed')
  await expect(instance).toContainText('North bed · Roma')
})
