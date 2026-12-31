import { test, expect, type Page } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

function labelInput(page: Page) {
  return page.getByLabel(/label/i).or(page.locator('label').filter({ hasText: /label/i }).locator('..').locator('input'))
}

test('creates a new crop type and lands on the detail page', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Basil')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Genovese')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()

  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  await expect(page.getByText('Basil')).toBeVisible()
})

test('typing an exact match links to the existing crop type without creating a duplicate', async ({ page }) => {
  // Create "Mint" via the form
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Mint')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Spearmint')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  // Type "mint" (different case) in a second entry without selecting a suggestion
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('mint')
  await labelInput(page).fill('South bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Peppermint')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  // Only one "Mint" card in the crops list
  await page.goto(`${BASE}/crops/`)
  await expect(page.getByText('Mint')).toHaveCount(1)
})

test('selecting a crop from the dropdown links to the existing crop type', async ({ page }) => {
  // Create "Thyme" first
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Thyme')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('English')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  // Second entry — type partial match and select from dropdown
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Thy')
  await page.getByRole('button', { name: 'Thyme' }).click()
  await labelInput(page).fill('South bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Lemon')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  // Only one "Thyme" card in the crops list
  await page.goto(`${BASE}/crops/`)
  await expect(page.getByText('Thyme')).toHaveCount(1)
})

test('cancelling returns to the crops list without saving', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Tomato')
  await page.getByRole('button', { name: /Create/ }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()

  await expect(page).toHaveURL(`${BASE}/crops/`)
  await expect(page.getByText('Tomato')).not.toBeVisible()
})

test('label is required and variety is optional', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Pepper')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  const save = page.getByRole('button', { name: 'Save Crop' })
  const label = labelInput(page)
  await expect(save).toBeDisabled()
  await expect(label).toHaveValue('')
  await label.fill('   ')
  await expect(save).toBeDisabled()
  await label.fill('North bed')
  await expect(page.getByPlaceholder('e.g. Sungold')).toHaveValue('')
  await expect(save).toBeEnabled()
  await save.click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  const instances = await page.evaluate(() => new Promise<import('../lib/db').CropInstance[]>((resolve, reject) => {
    const req = indexedDB.open('garden-journal', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const rows = db.transaction('cropInstances').objectStore('cropInstances').getAll()
      rows.onsuccess = () => resolve(rows.result)
      rows.onerror = () => reject(rows.error)
      db.close()
    }
  }))
  expect(instances).toHaveLength(1)
  expect(instances[0].label).toBe('North bed')
  expect(instances[0].variety).toBeUndefined()
})

for (const duplicate of ['Roma', '']) test(`duplicate crop/label/variety/year (${duplicate}) shows a readable message and does not navigate`, async ({ page }) => {
  for (const [index, variety] of ['Sungold', duplicate, duplicate].entries()) {
    await page.goto(`${BASE}/crops/new/`)
    await page.getByTestId('form-ready').waitFor()
    await page.getByPlaceholder('e.g. Tomato').fill('Tomato')
    await expect(labelInput(page)).toBeVisible()
    await labelInput(page).fill('North bed')
    await page.getByPlaceholder('e.g. Sungold').fill(variety)
    await page.getByRole('spinbutton').fill('2026')
    await page.getByRole('button', { name: 'Grown from seed' }).click()
    await page.getByRole('button', { name: 'Save Crop' }).click()
    if (index < 2) await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
    if (index === 1) {
      await expect(page.getByRole('link', { name: /North bed · Sungold/ })).toBeVisible()
      await expect(page.getByRole('link', { name: duplicate ? /North bed · Roma/ : /North bed(?! ·)/ })).toBeVisible()
    }
  }
  await expect(page.getByText(`You already have a Tomato labeled 'North bed'${duplicate ? ' (Roma)' : ''} for 2026`)).toBeVisible()
  await expect(page).toHaveURL(`${BASE}/crops/new/`)
})

test('save button is disabled until nursery name is filled', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Oregano')
  await page.getByRole('button', { name: /Create/ }).click()
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Greek')
  // Source defaults to Nursery — save should be disabled with no nursery name
  await expect(page.getByRole('button', { name: 'Save Crop' })).toBeDisabled()

  await page.getByPlaceholder('Nursery name').fill('Green Thumb Nursery')
  await expect(page.getByRole('button', { name: 'Save Crop' })).toBeEnabled()
})

test('saves a nursery-sourced crop with variety and lands on the detail page', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Eggplant')
  await labelInput(page).fill('North bed')
  await page.getByPlaceholder('e.g. Sungold').fill('Ichiban')
  await page.getByPlaceholder('Nursery name').fill('City Nursery')
  await page.getByRole('button', { name: 'Save Crop' }).click()

  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  await expect(page.getByText('Eggplant')).toBeVisible()
})
