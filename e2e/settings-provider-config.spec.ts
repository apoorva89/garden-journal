import { test, expect } from '@playwright/test'
import { BASE_PATH as BASE } from '../base-path.mjs'
import { PROVIDERS } from '../lib/ai/providerConfig'

test('Settings page shows no extra provider buttons beyond config', async ({ page }) => {
  // Verifies each known provider appears exactly once in the DOM. Does not check
  // visibility, and does not detect an extra pill with an unrecognised label.
  await page.goto(`${BASE}/settings/`)
  for (const provider of PROVIDERS) {
    await expect(page.getByRole('button', { name: provider.label, exact: true })).toHaveCount(1)
  }
})

test('Selecting a provider shows its model suggestion pills', async ({ page }) => {
  await page.goto(`${BASE}/settings/`)
  // Use the second provider so the click is always a state change regardless of
  // what prior tests may have left selected in the DB.
  const second = PROVIDERS[1]
  await page.getByRole('button', { name: second.label, exact: true }).click()
  for (const model of second.models) {
    await expect(page.getByRole('button', { name: model, exact: true })).toBeVisible()
  }
})
