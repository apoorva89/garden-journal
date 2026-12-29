import { test, expect } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

test('creates a new crop type and lands on the detail page', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Basil')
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
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('Spearmint')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  // Type "mint" (different case) in a second entry without selecting a suggestion
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('mint')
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
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('English')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  await page.getByRole('button', { name: 'Save Crop' }).click()
  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

  // Second entry — type partial match and select from dropdown
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Thy')
  await page.getByRole('button', { name: 'Thyme' }).click()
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

test('save button is disabled when variety is blank', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Pepper')
  await page.getByRole('button', { name: 'Grown from seed' }).click()
  // No variety — save should be disabled
  await expect(page.getByRole('button', { name: 'Save Crop' })).toBeDisabled()

  // Whitespace-only variety still disabled
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('   ')
  await expect(page.getByRole('button', { name: 'Save Crop' })).toBeDisabled()

  // Valid variety — enabled
  await page.getByPlaceholder('e.g. Sungold or Roma').fill('California Wonder')
  await expect(page.getByRole('button', { name: 'Save Crop' })).toBeEnabled()
})

test('save button is disabled until nursery name is filled', async ({ page }) => {
  await page.goto(`${BASE}/crops/new/`)
  await page.getByTestId('form-ready').waitFor()
  await page.getByPlaceholder('e.g. Tomato').fill('Oregano')
  await page.getByRole('button', { name: /Create/ }).click()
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
  await page.getByPlaceholder('e.g. Sungold').fill('Ichiban')
  await page.getByPlaceholder('Nursery name').fill('City Nursery')
  await page.getByRole('button', { name: 'Save Crop' }).click()

  await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))
  await expect(page.getByText('Eggplant')).toBeVisible()
})
