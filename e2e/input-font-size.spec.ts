import { test, expect, type Locator } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'

async function assertMinFontSize(el: Locator) {
  const size = await el.evaluate(
    node => parseFloat(getComputedStyle(node as Element).fontSize)
  )
  expect(size).toBeGreaterThanOrEqual(16)
}

test.describe('form elements render at ≥ 16px (I-22)', () => {
  test('NewCropForm: year input and nursery name input', async ({ page }) => {
    await page.goto(`${BASE}/crops/new/`)
    await page.getByTestId('form-ready').waitFor()

    await assertMinFontSize(page.locator('input[type="number"]'))
    await assertMinFontSize(page.getByPlaceholder('Nursery name'))
  })

  test('CropDetail: lessons textarea', async ({ page }) => {
    await page.goto(`${BASE}/crops/new/`)
    await page.getByTestId('form-ready').waitFor()
    await page.getByPlaceholder('e.g. Tomato').fill('Mint')
    await page.getByLabel(/label/i).fill('North bed')
    await page.getByPlaceholder('e.g. Sungold or Roma').fill('Spearmint')
    await page.getByRole('button', { name: 'Grown from seed' }).click()
    await page.getByRole('button', { name: 'Save Crop' }).click()
    await expect(page).toHaveURL(new RegExp(`${BASE}/crops/detail`))

    await page.getByRole('button', { name: '+ Add lesson' }).click()
    await assertMinFontSize(page.locator('textarea'))
  })
})
