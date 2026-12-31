import { test, expect, type Page } from '@playwright/test'
import type { CropEvent, CropInstance, CropType, EventReview, PendingExtraction } from '../lib/db'
import { BASE_PATH as BASE } from '../base-path.mjs'

// ── Helpers ───────────────────────────────────────────────────────────────────

interface SeedSettings {
  latitude?: number | null
  longitude?: number | null
  aiProvider?: string
  aiModel?: string
  apiKey?: string
}

interface SeedEntry {
  id: string
  date: string
  text?: string | null
}

async function seedDb(
  page: Page,
  entries: SeedEntry[],
  settings: SeedSettings,
) {
  await page.evaluate(
    ({ entries, settings }) => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('garden-journal', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(['journalEntries', 'settings'], 'readwrite')
          const entryStore = tx.objectStore('journalEntries')
          const settingsStore = tx.objectStore('settings')

          for (const e of entries) {
            entryStore.put({
              id: e.id,
              date: e.date,
              yearMonth: e.date.slice(0, 7),
              text: e.text !== undefined ? e.text : '',
              nextSeasonNote: '',
              weatherC: null,
              weatherIcon: null,
              photoIds: [],
              needsSync: 1,
              createdAt: e.date + 'T10:00:00Z',
              updatedAt: e.date + 'T10:00:00Z',
            })
          }

          settingsStore.put(
            {
              locationName: settings.latitude ? 'Seattle' : '',
              lastFrostDate: null,
              latitude: settings.latitude ?? null,
              longitude: settings.longitude ?? null,
              aiProvider: settings.aiProvider ?? '',
              aiModel: settings.aiModel ?? '',
              apiKeys: settings.apiKey ? { [settings.aiProvider ?? 'anthropic']: settings.apiKey } : {},
            },
            'settings',
          )

          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      })
    },
    { entries, settings },
  )
}

async function seedPendingExtraction(
  page: Page,
  entryId: string,
  withCard = false,
  events?: EventReview[],
  instances: CropInstance[] = [],
  problems?: CropEvent[],
  cropTypes: CropType[] = [],
) {
  await page.evaluate(
    ({ entryId, withCard, events, instances, problems, cropTypes }) => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('garden-journal', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(['pendingExtractions', 'cropTypes', 'cropEvents', 'cropInstances'], 'readwrite')
          for (const instance of instances) tx.objectStore('cropInstances').put(instance)
          if (withCard || events?.some(event => event.resolvedCropTypeId === 'tomato')) {
            tx.objectStore('cropTypes').put({ id: 'tomato', name: 'Tomato', lessons: [] })
            if (problems === undefined) tx.objectStore('cropEvents').put({
              id: 'problem', cropInstanceId: 'tomato-instance', date: '2026-06-01',
              year: 2026, type: 'problem', notes: 'Spotted leaves', resolved: false,
              linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null,
            })
          }
          for (const cropType of cropTypes) tx.objectStore('cropTypes').put(cropType)
          for (const problem of problems ?? []) tx.objectStore('cropEvents').put(problem)
          tx.objectStore('pendingExtractions').put({
            entryId,
            events: events ?? (withCard ? [{
              id: 'card', status: 'pending', resolvedCropTypeId: 'tomato',
              resolvedLinkedProblemId: 'problem', resolvedInstanceId: null, resolvedDate: '2026-06-01',
              extracted: {
                eventType: 'treatment', matchedRosterName: 'Raw crop', linkedProblemRef: 'P9',
                notes: 'Removed spotted leaves', eventDate: null, nurseryName: null, variety: null,
              },
            }] : []),
            usage: { inputTokens: 100, outputTokens: 50 },
            createdAt: new Date().toISOString(),
          })
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      })
    },
    { entryId, withCard, events, instances, problems, cropTypes },
  )
}

const WEATHER_MOCK = {
  daily: {
    temperature_2m_mean: [18],
    weathercode: [0],
  },
}

// ── AC-12: Banner tests ───────────────────────────────────────────────────────

test.describe('SyncSheet banner: names missing location', () => {
  test('shows location missing banner when no location configured', async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id: 'e1', date: '2026-06-01', text: 'Some text' }], {
      latitude: null,
      longitude: null,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByTestId('missing-config-banner')).toContainText('Location not set')
  })
})

test.describe('SyncSheet banner: names missing AI config', () => {
  test('shows AI missing banner when no AI configured', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id: 'e1', date: '2026-06-01', text: 'Some text' }], {
      latitude: 47.6062,
      longitude: -122.3321,
    })
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByTestId('missing-config-banner')).toContainText('AI not configured')
  })
})

test.describe('SyncSheet banner: names both', () => {
  test('shows both missing when neither location nor AI configured', async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id: 'e1', date: '2026-06-01', text: 'Some text' }], {
      latitude: null,
      longitude: null,
    })
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByTestId('missing-config-banner')).toContainText('Location and AI config missing')
  })
})

test.describe('SyncSheet banner: shows nothing when both configured', () => {
  test('no banner when both location and AI are configured', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id: 'e1', date: '2026-06-01', text: 'Some text' }], {
      latitude: 47.6062,
      longitude: -122.3321,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByTestId('missing-config-banner')).not.toBeVisible()
  })
})

// ── D-101: AI banner visibility gated on text entries ────────────────────────
// Both tests use identical settings (location set, AI not configured) so the
// contrast is purely due to whether any entry has text.

const AI_MISSING_SETTINGS = { latitude: 47.6062, longitude: -122.3321 }

test.describe('SyncSheet banner: AI missing — visible only when at least one entry has text (D-101)', () => {
  test('shows AI-missing banner when at least one entry has text', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e-text', date: '2026-06-01', text: 'Planted tomatoes' },
        { id: 'e-null', date: '2026-06-02', text: null },
      ],
      AI_MISSING_SETTINGS,
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByTestId('missing-config-banner')).toContainText('AI not configured')
    await expect(page.getByTestId('ai-status-e-text')).toBeVisible()
    await expect(page.getByTestId('ai-status-e-text')).toHaveAttribute('aria-label', 'AI: pending')
  })

  test('hides AI-missing banner when all entries have no text (legacy text: null)', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e-null1', date: '2026-06-01', text: null },
        { id: 'e-null2', date: '2026-06-02', text: null },
      ],
      AI_MISSING_SETTINGS,
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByTestId('missing-config-banner')).toHaveCount(0)
    await expect(page.locator('[data-date="2026-06-01"]')).toBeVisible()
    await expect(page.locator('[data-date="2026-06-02"]')).toBeVisible()
    await expect(page.getByTestId('weather-status-e-null1')).toHaveAttribute('aria-label', 'weather: pending')
    await expect(page.getByTestId('weather-status-e-null2')).toHaveAttribute('aria-label', 'weather: pending')
    await expect(page.locator('[data-testid^="ai-status-"]')).toHaveCount(0)
  })
})

// ── AC-13: Row ordering and state columns ─────────────────────────────────────

test.describe('SyncSheet rows: oldest-first order and state columns', () => {
  test('rows are ordered oldest-first', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e-newest', date: '2026-06-20' },
        { id: 'e-oldest', date: '2026-06-01' },
        { id: 'e-middle', date: '2026-06-10' },
      ],
      { latitude: 47.6062, longitude: -122.3321 },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()

    await expect(page.locator('[data-date]')).toHaveCount(3)
    const isoDates = await page.locator('[data-date]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('data-date')),
    )
    // All three entries present
    expect(isoDates).toHaveLength(3)
    // Ordering by ISO date string: oldest first
    expect(isoDates[0]).toBe('2026-06-01')
    expect(isoDates[1]).toBe('2026-06-10')
    expect(isoDates[2]).toBe('2026-06-20')
  })

  test('no-text entry has no AI state shown', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [{ id: 'e-notext', date: '2026-06-01', text: '' }],
      { latitude: 47.6062, longitude: -122.3321 },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()

    // No AI status element for a no-text entry
    await expect(page.getByTestId('ai-status-e-notext')).not.toBeVisible()
  })

  test('Review arrow appears when PendingExtraction exists, absent otherwise', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e-with-extraction', date: '2026-06-01', text: 'Has extraction' },
        { id: 'e-no-extraction', date: '2026-06-02', text: 'No extraction yet' },
      ],
      {
        latitude: 47.6062,
        longitude: -122.3321,
        aiProvider: 'anthropic',
        aiModel: 'claude-sonnet-4-6',
        apiKey: 'sk-ant-test',
      },
    )
    // Seed a PendingExtraction for e-with-extraction
    await seedPendingExtraction(page, 'e-with-extraction')
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()

    await expect(page.getByTestId('review-link-e-with-extraction')).toBeVisible()
    await expect(page.getByTestId('review-link-e-with-extraction')).toContainText('Review')
    await expect(page.getByTestId('review-link-e-no-extraction')).not.toBeVisible()
  })
})

// ── AC-14: Post-run summary ───────────────────────────────────────────────────

test.describe('SyncSheet: post-run summary shows weather and AI counts separately', () => {
  test('summary appears after sync and reports weather and AI separately', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e1', date: '2026-06-01', text: 'Entry one' },
        { id: 'e2', date: '2026-06-02', text: '' },
      ],
      {
        latitude: 47.6062,
        longitude: -122.3321,
        aiProvider: 'anthropic',
        aiModel: 'claude-sonnet-4-6',
        apiKey: 'sk-ant-test',
      },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()

    await expect(page.getByTestId('sync-summary')).toBeVisible({ timeout: 10000 })
    const summaryText = await page.getByTestId('sync-summary').textContent()
    expect(summaryText).toMatch(/Weather:/)
    expect(summaryText).toMatch(/AI:/)
  })
})

// ── AC-15: Sync Now disabled during run and on reopen ─────────────────────────

test.describe('SyncSheet: Sync Now disabled during run and on reopen', () => {
  test('button is disabled while sync is in progress', async ({ page }) => {
    // Use a delayed weather route
    let unblockFetch!: () => void
    const fetchBlocked = new Promise<void>((resolve) => { unblockFetch = resolve })

    await page.route('**/archive-api.open-meteo.com/**', async (route) => {
      await fetchBlocked
      await route.fulfill({ json: WEATHER_MOCK })
    })

    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [{ id: 'e1', date: '2026-06-01', text: '' }],
      { latitude: 47.6062, longitude: -122.3321 },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()

    // Button should be disabled while syncing
    await expect(page.getByTestId('sync-button')).toBeDisabled()

    // Unblock the fetch so the test can clean up
    unblockFetch()
    await expect(page.getByTestId('sync-button')).not.toBeDisabled({ timeout: 10000 })
  })

  test('button is disabled when sheet is reopened while sync is in progress', async ({ page }) => {
    let unblockFetch!: () => void
    const fetchBlocked = new Promise<void>((resolve) => { unblockFetch = resolve })

    await page.route('**/archive-api.open-meteo.com/**', async (route) => {
      await fetchBlocked
      await route.fulfill({ json: WEATHER_MOCK })
    })

    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [{ id: 'e1', date: '2026-06-01', text: '' }],
      { latitude: 47.6062, longitude: -122.3321 },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()

    // Close the sheet mid-run
    await page.getByRole('button', { name: 'Done' }).click()

    // Reopen the sheet
    await page.getByRole('button', { name: /Sync/ }).click()

    // Button should still be disabled (isRunning() returns true)
    await expect(page.getByTestId('sync-button')).toBeDisabled()

    unblockFetch()
    await expect(page.getByTestId('sync-button')).not.toBeDisabled({ timeout: 10000 })
  })
})

// ── Issue #131: SyncSheet prevents background touchmove while open ───────────

function dispatchTouchmove(page: Page) {
  return page.evaluate(() => {
    const event = new TouchEvent('touchmove', { cancelable: true, bubbles: true })
    document.dispatchEvent(event)
    return event.defaultPrevented
  })
}

test.describe('SyncSheet: background touchmove is blocked while sheet is open (issue #131)', () => {
  test('Sync locks the root and restores its previous overflow on backdrop dismissal', async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await expect(page.getByRole('button', { name: /Sync/ })).toBeVisible()
    const root = page.locator('html')
    await root.evaluate(el => { el.style.overflowY = 'scroll' })
    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(root).toHaveCSS('overflow-y', 'hidden')
    await page.mouse.click(8, 8)
    await expect(page.getByRole('heading', { name: 'Sync' })).toBeHidden()
    await expect(root).toHaveCSS('overflow-y', 'scroll')
  })

  test('touchmove on document is prevented while sheet is open and allowed after close', async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id: 'e1', date: '2026-06-01' }], {})
    await page.reload()

    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.getByRole('heading', { name: 'Sync' })).toBeVisible()
    expect(await dispatchTouchmove(page)).toBe(true)

    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('heading', { name: 'Sync' })).toHaveCount(0)
    expect(await dispatchTouchmove(page)).toBe(false)
  })

  test('touchmove originating inside the scroll list is not prevented', async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id: 'e1', date: '2026-06-01' }], {})
    await page.reload()

    await page.getByRole('button', { name: /Sync/ }).click()
    await expect(page.locator('[data-date="2026-06-01"]')).toBeVisible()

    const prevented = await page.evaluate(() => {
      const listItem = document.querySelector('[data-date="2026-06-01"]')
      if (!listItem) return null
      const event = new TouchEvent('touchmove', { cancelable: true, bubbles: true })
      listItem.dispatchEvent(event)
      return event.defaultPrevented
    })
    expect(prevented).toBe(false)
  })
})

// ── AC-16: Journal tab shows weather after sync ───────────────────────────────

test.describe('SyncSheet: Journal tab shows weather after sync', () => {
  test('weather icon appears on entry card after sync completes', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) =>
      route.fulfill({ json: WEATHER_MOCK }),
    )

    // Create entry via UI so it appears in the journal feed
    await page.goto(`${BASE}/journal/new/`)
    await page.getByPlaceholder('What happened in the garden today?').fill('My garden notes')
    await page.getByRole('button', { name: 'Save entry' }).click()
    await expect(page).toHaveURL(`${BASE}/journal/`)
    await page.getByTestId('loading').waitFor({ state: 'detached' })

    // Seed location settings
    await page.evaluate(() => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('garden-journal', 1)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction('settings', 'readwrite')
          tx.objectStore('settings').put(
            {
              locationName: 'Seattle',
              lastFrostDate: null,
              latitude: 47.6062,
              longitude: -122.3321,
              aiProvider: '',
              aiModel: '',
              apiKeys: {},
            },
            'settings',
          )
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
        req.onerror = () => reject(req.error)
      })
    })

    // Open sync sheet and run sync
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()
    await expect(page.getByTestId('sync-summary')).toBeVisible({ timeout: 10000 })

    // Close the sheet
    await page.getByRole('button', { name: 'Done' }).click()

    // The journal feed should now show weather on the entry card
    await expect(page.getByText('My garden notes')).toBeVisible()
    // Weather icon should now be visible (☀️ for code 0)
    await expect(page.getByText('18°')).toBeVisible()
  })
})

// ── TC-1: Reopen rebuilds rows from stored data (issue #49) ───────────────────

test.describe('SyncSheet reopen: persisted weather and AI state (issue #49 TC-1)', () => {
  test('reopened sheet shows Review when the in-flight extraction completes', async ({ page }) => {
    let releaseExtraction!: () => void
    const extractionBlocked = new Promise<void>((resolve) => { releaseExtraction = resolve })
    await page.route('https://api.anthropic.com/v1/messages', async (route) => {
      await extractionBlocked
      await route.fulfill({
        json: {
          content: [{
            type: 'tool_use',
            input: { events: [{
              eventType: 'treatment', matchedRosterName: null, linkedProblemRef: null,
              notes: 'Removed spotted leaves', eventDate: null, nurseryName: null, variety: null,
            }] },
          }],
        },
      })
    })

    const id = 'e-in-flight'
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: 'Removed spotted leaves' }], {
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
    await page.reload()
    await page.getByRole('button', { name: 'Sync entries' }).click()
    const syncButton = page.getByTestId('sync-button')
    const reviewLink = page.getByRole('link', { name: 'Review →' })
    try {
      const extractionRequest = page.waitForRequest('https://api.anthropic.com/v1/messages')
      await syncButton.click()
      await extractionRequest

      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect(syncButton).toHaveCount(0)
      await page.getByRole('button', { name: 'Sync entries' }).click()
      await expect(syncButton).toBeDisabled()
      await expect(page.getByTestId(`ai-status-${id}`)).toHaveAttribute('aria-label', 'AI: pending')
      await expect(reviewLink).toHaveCount(0)
    } finally {
      releaseExtraction()
    }

    await expect(syncButton).toBeEnabled()
    expect(await storedReviewData(page)).toMatchObject({
      extractions: [{ entryId: id }],
    })
    await expect(reviewLink).toBeVisible()
  })

  test('Sync Now recovers when the post-run extraction read fails', async ({ page }) => {
    await page.route('https://api.anthropic.com/v1/messages', async (route) => {
      // The orchestrator has already checked for an existing extraction.
      // Fail the next read of this store while allowing the extraction write.
      await page.evaluate(() => {
        const transaction = IDBDatabase.prototype.transaction
        IDBDatabase.prototype.transaction = function (storeNames, mode, options) {
          if (storeNames === 'pendingExtractions' && mode !== 'readwrite') {
            IDBDatabase.prototype.transaction = transaction
            throw new DOMException('Injected post-run extraction read failure', 'UnknownError')
          }
          return transaction.call(this, storeNames, mode, options)
        }
      })
      await route.fulfill({ json: { content: [{ type: 'tool_use', input: { events: [] } }] } })
    })

    const id = 'e-refresh-failure'
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: 'Checked tomato plants' }], {
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
    await page.reload()
    await page.getByRole('button', { name: 'Sync entries' }).click()

    const syncButton = page.getByTestId('sync-button')
    await syncButton.click()
    await expect(page.getByTestId(`ai-status-${id}`)).toHaveAttribute('aria-label', 'AI: review-pending')
    await expect(syncButton).toBeEnabled()
    await expect(page.getByTestId('sync-summary')).toContainText('AI: 1 queued')
    expect(await storedReviewData(page)).toMatchObject({ extractions: [{ entryId: id }] })

    await syncButton.click()
    await expect(page.getByRole('link', { name: 'Review →' })).toBeVisible()
  })

  test('weather shows synced and AI shows skipped on reopen after run with no AI config', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e-text', date: '2026-06-01', text: 'Planted tomatoes' },
        { id: 'e-no-text', date: '2026-06-02', text: null },
      ],
      { latitude: 47.6062, longitude: -122.3321 },  // no AI key
    )
    await page.reload()

    // Run full sync
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()
    await expect(page.getByTestId('sync-summary')).toBeVisible({ timeout: 10000 })

    // Close and reopen
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: /Sync/ }).click()

    // e-text: weather was synced, AI was skipped (no AI config)
    await expect(page.getByTestId('weather-status-e-text')).toHaveText('✓')
    await expect(page.getByTestId('weather-status-e-text')).toHaveAttribute('aria-label', 'weather: synced')
    await expect(page.getByTestId('ai-status-e-text')).toHaveText('–')
    await expect(page.getByTestId('ai-status-e-text')).toHaveAttribute('aria-label', 'AI: skipped')

    // e-no-text: entry was cleared from the unsynced list (applyNeedsSyncRule clears needsSync
    // when weatherC is set and there is no text), so it does not appear on reopen at all
    await expect(page.getByTestId('ai-status-e-no-text')).not.toBeVisible()
  })

  test('review-link is visible on reopen when PendingExtraction exists', async ({ page }) => {
    await page.route('**/archive-api.open-meteo.com/**', (route) => route.fulfill({ json: WEATHER_MOCK }))
    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [{ id: 'e-with-extraction', date: '2026-06-01', text: 'Has extraction' }],
      {
        latitude: 47.6062,
        longitude: -122.3321,
        aiProvider: 'anthropic',
        aiModel: 'claude-sonnet-4-6',
        apiKey: 'sk-ant-test',
      },
    )
    await seedPendingExtraction(page, 'e-with-extraction')
    await page.reload()

    // Run full sync
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()
    await expect(page.getByTestId('sync-summary')).toBeVisible({ timeout: 10000 })

    // Close and reopen
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: /Sync/ }).click()

    // PendingExtraction persists across close/reopen — review-link should be shown
    await expect(page.getByTestId('review-link-e-with-extraction')).toBeVisible()
    await expect(page.getByTestId('review-link-e-with-extraction')).toContainText('Review')
  })
})

// ── Issue #51: flushSync oracle — per-step intermediate state ─────────────────

test.describe('SyncSheet: per-step intermediate state is visible during sync (issue #51)', () => {
  test('weather-status updates per entry, not all at once when runSync resolves', async ({ page }) => {
    let requestCount = 0
    await page.route('**/archive-api.open-meteo.com/**', async (route) => {
      if (requestCount++ === 0) {
        await route.fulfill({ json: WEATHER_MOCK })         // e1: resolves immediately
      } else {
        await new Promise<void>((r) => setTimeout(r, 3000)) // e2: 3-second delay
        await route.fulfill({ json: WEATHER_MOCK })
      }
    })

    await page.goto(`${BASE}/journal/`)
    await seedDb(
      page,
      [
        { id: 'e1', date: '2026-06-01', text: 'Entry one' },
        { id: 'e2', date: '2026-06-02', text: 'Entry two' },
      ],
      { latitude: 47.6062, longitude: -122.3321 },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByTestId('sync-button').click()

    // e1 should finish and render before e2's 3-second delay expires
    await expect(page.getByTestId('weather-status-e1')).toHaveAttribute('aria-label', 'weather: synced')

    // e2 must still be mid-flight — without flushSync React batches both updates
    // and commits together when runSync resolves, at which point e2 is already synced
    await expect(page.getByTestId('weather-status-e2')).toHaveAttribute('aria-label', 'weather: fetching')

    await expect(page.getByTestId('sync-summary')).toBeVisible({ timeout: 10000 })
  })
})

// ── TC-2: Re-run: synced weather stays synced; no second weather request (issue #49) ─

test.describe('SyncSheet re-run: synced weather stays synced (issue #49 TC-2)', () => {
  test('second Sync Now leaves weather-status as ✓ and makes zero new weather requests', async ({ page }) => {
    let weatherCallCount = 0
    await page.route('**/archive-api.open-meteo.com/**', (route) => {
      weatherCallCount++
      return route.fulfill({ json: WEATHER_MOCK })
    })

    await page.goto(`${BASE}/journal/`)
    // Use a text entry so needsSync is NOT cleared after weather sync (stays in the unsynced
    // list for the second run, exercising the onProgress 'skipped' guard in handleSync)
    await seedDb(
      page,
      [{ id: 'e1', date: '2026-06-01', text: 'Entry that keeps needsSync after weather sync' }],
      { latitude: 47.6062, longitude: -122.3321 },
    )
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()

    // First sync: weather is fetched once
    await page.getByTestId('sync-button').click()
    await expect(page.getByTestId('sync-summary')).toContainText('Weather: 1 synced', { timeout: 10000 })
    expect(weatherCallCount).toBe(1)

    // Second sync: no close/reopen — press Sync Now again
    await page.getByTestId('sync-button').click()
    await expect(page.getByTestId('sync-summary')).toContainText('Weather: no updates needed', { timeout: 10000 })

    // Regression guard: synced weather must not flip to '–'
    await expect(page.getByTestId('weather-status-e1')).toHaveText('✓')

    // The orchestrator skips already-synced entries — no second weather request should be made
    expect(weatherCallCount).toBe(1)
  })
})

async function storedReviewData(page: Page) {
  return page.evaluate(() => new Promise<{ entries: unknown[]; logs: unknown[]; extractions: PendingExtraction[] }>((resolve, reject) => {
    const request = indexedDB.open('garden-journal', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['journalEntries', 'apiUsageLogs', 'pendingExtractions'])
      const entries = tx.objectStore('journalEntries').getAll()
      const logs = tx.objectStore('apiUsageLogs').getAll()
      const extractions = tx.objectStore('pendingExtractions').getAll()
      tx.oncomplete = () => {
        db.close()
        resolve({ entries: entries.result, logs: logs.result, extractions: extractions.result })
      }
      tx.onabort = () => reject(tx.error)
    }
  }))
}

test.describe('Read-only extraction review', () => {
  const id = 'review-entry'
  const entryText = 'Checked tomato plants today'
  const reviewUrl = `${BASE}/journal/sync/?id=${id}`

  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: entryText }], {})
  })

  test('review view shows read-only cards resolved from stored IDs', async ({ page }) => {
    await seedPendingExtraction(page, id, true)
    await page.goto(reviewUrl)
    await expect(page.getByText(entryText)).toBeVisible()
    const card = page.getByRole('article')
    await expect(card).toHaveCount(1)
    await expect(card.getByText('Tomato', { exact: true })).toBeVisible()
    await expect(card.getByText('Treatment', { exact: true })).toBeVisible()
    await expect(card.getByText('Removed spotted leaves')).toBeVisible()
    await expect(card.getByText(/Spotted leaves/)).toBeVisible()
    await expect(card.getByText(/Raw crop|P9/)).toHaveCount(0)
    await expect(card.getByRole('link')).toHaveCount(0)
    await expect(page.locator('input, textarea, [contenteditable="true"]')).toHaveCount(0)
    await expect(card.getByRole('button', { name: 'Confirm', exact: true })).toBeVisible()
    await expect(card.getByRole('button', { name: 'Dismiss', exact: true })).toBeVisible()
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`review text is readable in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await seedPendingExtraction(page, id, true)
      await page.goto(reviewUrl)

      const card = page.getByRole('article')
      const text = [
        page.getByText(entryText),
        card.getByText('Tomato', { exact: true }),
        card.getByText('Treatment', { exact: true }),
        card.getByText('Removed spotted leaves'),
        card.getByText(/Spotted leaves/),
      ]
      const failures: string[] = []
      for (const locator of text) {
        const { label, contrast } = await locator.evaluate(element => {
          function luminance(color: string) {
            const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(value => {
              const channel = Number(value) / 255
              return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
          }

          let surface = element
          while (surface.parentElement && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') {
            surface = surface.parentElement
          }
          const foreground = luminance(getComputedStyle(element).color)
          const background = luminance(getComputedStyle(surface).backgroundColor)
          return {
            label: element.textContent,
            contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
          }
        })
        if (contrast < 4.5) failures.push(`${label}: ${contrast.toFixed(2)}:1`)
      }
      expect(failures, 'Text below 4.5:1 contrast').toEqual([])
    })
  }

  test('reopening review makes no API call or new usage record', async ({ page }) => {
    await seedPendingExtraction(page, id, true)
    const requests: string[] = []
    await page.route(/https:\/\/api\.(openai|anthropic)\.com\//, route => {
      requests.push(route.request().url())
      return route.abort()
    })
    const before = await storedReviewData(page)
    await page.goto(reviewUrl)
    await expect(page.getByText('Removed spotted leaves')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Removed spotted leaves')).toBeVisible()
    expect(await storedReviewData(page)).toEqual(before)
    expect(requests).toEqual([])
  })

  test('row with pending extraction links to the review view', async ({ page }) => {
    await seedPendingExtraction(page, id, true)
    await page.reload()
    await page.getByRole('button', { name: /Sync/ }).click()
    await page.getByRole('link', { name: 'Review →' }).click()
    await expect(page).toHaveURL(url =>
      /\/journal\/sync\/?$/.test(url.pathname) && url.searchParams.get('id') === id,
    )
    await expect(page.getByText(entryText)).toBeVisible()
    await expect(page.getByText('Removed spotted leaves')).toBeVisible()
    await page.getByRole('link', { name: 'Back to Sync' }).click()
    await expect(page.getByRole('heading', { name: 'Sync', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Review →' })).toBeVisible()
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Sync', exact: true })).toHaveCount(0)
  })

  test('direct review entry returns to Journal with Sync closed', async ({ page }) => {
    await seedPendingExtraction(page, id, true)
    await page.goto(reviewUrl)
    await expect(page.getByText(entryText)).toBeVisible()
    await page.getByRole('link', { name: 'Back to Journal' }).click()
    await expect(page).toHaveURL(/\/journal\/?$/)
    await expect(page.getByRole('heading', { name: 'Journal', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sync', exact: true })).toHaveCount(0)
  })

  test('changing the review ID in place replaces the empty state and prior entry', async ({ page }) => {
    await seedPendingExtraction(page, id, true)
    await page.goto(`${BASE}/journal/sync/?id=missing`)
    await expect(page.getByText('No extraction to review')).toBeVisible()

    await page.evaluate(url => window.history.replaceState(null, '', url), reviewUrl)
    await expect(page.getByText(entryText)).toBeVisible({ timeout: 5000 })
    await expect(page.getByText('No extraction to review')).toHaveCount(0)

    await page.evaluate(() => window.history.replaceState(null, '', '?id=missing'))
    await expect(page.getByText('No extraction to review')).toBeVisible()
    await expect(page.getByText(entryText)).toHaveCount(0)
  })

  // CI serves the static export. The local dev server cannot register the production worker.
  if (process.env.CI) {
    test('offline reload preserves Review and the reopened SyncSheet', async ({ page, context }) => {
      await seedPendingExtraction(page, id, true)
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true)
      await page.getByRole('button', { name: /Sync/ }).click()
      await page.getByRole('link', { name: 'Review →' }).click()
      await expect(page.getByRole('link', { name: 'Back to Sync' })).toBeVisible()
      await expect(page.getByText(entryText)).toBeVisible()

      await context.setOffline(true)
      await page.reload()
      await expect(page.getByRole('link', { name: 'Back to Sync' })).toBeVisible({ timeout: 5000 })
      await expect(page.getByText(entryText)).toBeVisible()
      await page.getByRole('link', { name: 'Back to Sync' }).click()
      await expect(page.getByRole('heading', { name: 'Sync', exact: true })).toBeVisible()

      await page.reload()
      await expect(page.getByRole('heading', { name: 'Sync', exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Review →' }).click()
      await expect(page.getByRole('link', { name: 'Back to Sync' })).toBeVisible()
      await expect(page.getByText(entryText)).toBeVisible()
    })
  }

  test('missing review data shows the empty state and links to Journal', async ({ page }) => {
    const externalRequests: string[] = []
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === new URL(page.url()).origin) {
        return route.continue()
      }
      externalRequests.push(route.request().url())
      return route.abort()
    })
    const before = await storedReviewData(page)
    for (const url of [reviewUrl, `${BASE}/journal/sync/?id=missing`]) {
      await page.goto(url)
      await expect(page.getByText('No extraction to review')).toBeVisible()
      await expect(page.getByText(entryText)).toHaveCount(0)
      await expect(page.getByRole('article')).toHaveCount(0)
      expect(await storedReviewData(page)).toEqual(before)
      await page.getByRole('link', { name: 'Back to Journal' }).click()
      await expect(page).toHaveURL(/\/journal\/?$/)
    }
    expect(externalRequests).toEqual([])
  })
})

const tomatoInstance: CropInstance = {
  id: 'tomato-instance',
  cropTypeId: 'tomato',
  year: 2026,
  label: 'North bed',
  variety: 'Roma',
  source: { type: 'nursery', name: 'Existing nursery' },
  createdAt: '2026-05-01T12:00:00Z',
}

type ExtractedReviewCard = EventReview & { extracted: NonNullable<EventReview['extracted']> }

function reviewCard(
  notes: string,
  eventType: NonNullable<EventReview['extracted']>['eventType'] = 'observation',
  resolvedCropTypeId: string | null = null,
): ExtractedReviewCard {
  return {
    id: notes,
    status: 'pending',
    resolvedCropTypeId,
    resolvedInstanceId: null,
    resolvedLinkedProblemId: null,
    resolvedDate: '2026-06-01',
    extracted: {
      eventType, notes, matchedRosterName: null, linkedProblemRef: null,
      eventDate: null, nurseryName: null, variety: null,
    },
  }
}

async function storedTimeline(page: Page) {
  return page.evaluate(() => new Promise<{
    cropEvents: CropEvent[]
    generalNotes: unknown[]
    lessons: Pick<CropType, 'id' | 'lessons'>[]
  }>((resolve, reject) => {
    const request = indexedDB.open('garden-journal', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['cropEvents', 'generalNotes', 'cropTypes'])
      const cropEvents = tx.objectStore('cropEvents').getAll()
      const generalNotes = tx.objectStore('generalNotes').getAll()
      const cropTypes = tx.objectStore('cropTypes').getAll()
      tx.oncomplete = () => {
        db.close()
        resolve({
          cropEvents: cropEvents.result,
          generalNotes: generalNotes.result,
          lessons: cropTypes.result.map(({ id, lessons }) => ({ id, lessons })),
        })
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  }))
}

test.describe('Interactive review: card states and Done gate', () => {
  const id = 'interactive-review'
  const entryText = 'Garden observations to review'
  const reviewUrl = `${BASE}/journal/sync/?id=${id}`

  async function openReview(page: Page, events: EventReview[]) {
    await seedPendingExtraction(page, id, false, events, [tomatoInstance])
    await page.goto(reviewUrl)
    await expect(page.getByText(entryText, { exact: true })).toBeVisible()
  }

  function action(page: Page, card: ExtractedReviewCard, name: string) {
    return page.getByRole('article')
      .filter({ has: page.getByText(card.extracted.notes, { exact: true }) })
      .getByRole('button', { name, exact: true })
  }

  function done(page: Page) {
    return page.getByRole('button', { name: 'Done', exact: true })
  }

  async function expectPending(page: Page, card: ExtractedReviewCard) {
    await expect(action(page, card, 'Dismiss')).toBeEnabled()
    await expect(action(page, card, 'Undo confirmation')).toHaveCount(0)
    await expect(action(page, card, 'Undo dismissal')).toHaveCount(0)
  }

  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: entryText }], {
      latitude: 47.6062,
      longitude: -122.3321,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
  })

  test('card status persists across reload', async ({ page }) => {
    const confirmed = reviewCard('Confirmed observation', 'observation', 'tomato')
    const dismissed = reviewCard('Dismissed observation')
    await openReview(page, [confirmed, dismissed])

    await expect(action(page, confirmed, 'Confirm')).toBeEnabled()
    await action(page, confirmed, 'Confirm').click()
    await action(page, dismissed, 'Dismiss').click()
    await expect(done(page)).toBeEnabled()
    await expect.poll(() => storedReviewData(page)).toMatchObject({
      extractions: [{
        entryId: id,
        events: expect.arrayContaining([
          expect.objectContaining({ id: confirmed.id, status: 'confirmed' }),
          expect.objectContaining({ id: dismissed.id, status: 'dismissed' }),
        ]),
      }],
    })

    await page.reload()
    await expect(action(page, confirmed, 'Undo confirmation')).toBeVisible()
    await expect(action(page, dismissed, 'Undo dismissal')).toBeVisible()

    await action(page, confirmed, 'Undo confirmation').click()
    await expectPending(page, confirmed)
    await expect.poll(() => storedReviewData(page)).toMatchObject({
      extractions: [{
        entryId: id,
        events: expect.arrayContaining([
          expect.objectContaining({ id: confirmed.id, status: 'pending' }),
          expect.objectContaining({ id: dismissed.id, status: 'dismissed' }),
        ]),
      }],
    })
    await page.reload()
    await expectPending(page, confirmed)
    await expect(action(page, confirmed, 'Confirm')).toBeEnabled()
    await expect(action(page, dismissed, 'Undo dismissal')).toBeVisible()
  })

  test('Confirm is disabled for an unconfirmable card and enabled for a confirmable one', async ({ page }) => {
    const unresolved = reviewCard('Unresolved observation')
    const resolved = reviewCard('Tomato observation', 'observation', 'tomato')
    const general = reviewCard('General note', 'general')
    const lesson = reviewCard('Lesson without crop', 'lesson')
    await openReview(page, [unresolved, resolved, general, lesson])

    await expect(action(page, unresolved, 'Confirm')).toBeDisabled()
    for (const card of [resolved, general, lesson]) {
      await expect(action(page, card, 'Confirm')).toBeEnabled()
    }
  })

  test('Dismiss is enabled on every card regardless of resolution', async ({ page }) => {
    const unresolved = reviewCard('Unresolved observation')
    const resolved = reviewCard('Tomato observation', 'observation', 'tomato')
    const general = reviewCard('General note', 'general')
    const lesson = reviewCard('Lesson without crop', 'lesson')
    const cards = [unresolved, resolved, general, lesson]
    await openReview(page, cards)

    for (const card of cards) {
      await expect(action(page, card, 'Dismiss')).toBeEnabled()
    }
    await expect(action(page, unresolved, 'Confirm')).toBeDisabled()
    await action(page, unresolved, 'Dismiss').click()
    await expect(action(page, unresolved, 'Undo dismissal')).toBeVisible()
  })

  test('Undo returns a decided card to pending and re-disables Done while others stay decided', async ({ page }) => {
    const first = reviewCard('First general note', 'general')
    const second = reviewCard('Dismissed observation')
    const third = reviewCard('Last general note', 'general')
    await openReview(page, [first, second, third])

    for (const card of [first, second, third]) {
      await expectPending(page, card)
    }
    await action(page, first, 'Confirm').click()
    await action(page, second, 'Dismiss').click()
    await action(page, third, 'Confirm').click()
    await expect(action(page, first, 'Undo confirmation')).toBeVisible()
    await expect(action(page, second, 'Undo dismissal')).toBeVisible()
    await expect(done(page)).toBeEnabled()

    await action(page, first, 'Undo confirmation').click()
    await expectPending(page, first)
    await expect(action(page, second, 'Undo dismissal')).toBeVisible()
    await expect(action(page, third, 'Undo confirmation')).toBeVisible()
    await expect(done(page)).toBeDisabled()

    await action(page, first, 'Confirm').click()
    await expect(done(page)).toBeEnabled()
    await action(page, second, 'Undo dismissal').click()
    await expectPending(page, second)
    await expect(action(page, first, 'Undo confirmation')).toBeVisible()
    await expect(action(page, third, 'Undo confirmation')).toBeVisible()
    await expect(done(page)).toBeDisabled()
  })

  test('Done is gated on every card being decided', async ({ page }) => {
    const first = reviewCard('General note', 'general')
    const second = reviewCard('Unresolved observation')
    await openReview(page, [first, second])

    await expect(done(page)).toBeDisabled()
    await action(page, first, 'Confirm').click()
    await expect(action(page, first, 'Undo confirmation')).toBeVisible()
    await expect(done(page)).toBeDisabled()
    await action(page, second, 'Dismiss').click()
    await expect(done(page)).toBeEnabled()
  })

  test('confirming and dismissing write nothing to the timeline and make no network call', async ({ page }) => {
    const requests: string[] = []
    await page.route(/^https:\/\/(api\.(openai|anthropic)\.com|archive-api\.open-meteo\.com)\//, route => {
      requests.push(route.request().url())
      return route.abort()
    })

    const confirmed = [
      reviewCard('Confirmed crop observation', 'observation', 'tomato'),
      reviewCard('Confirmed general note', 'general'),
      reviewCard('Confirmed tomato lesson', 'lesson', 'tomato'),
    ]
    const dismissed = [
      reviewCard('Dismissed crop observation', 'observation', 'tomato'),
      reviewCard('Dismissed general note', 'general'),
      reviewCard('Dismissed tomato lesson', 'lesson', 'tomato'),
    ]
    await openReview(page, [...confirmed, ...dismissed])
    const before = await storedTimeline(page)
    expect(before).toMatchObject({
      cropEvents: [{ id: 'problem' }],
      generalNotes: [],
      lessons: [{ id: 'tomato', lessons: [] }],
    })

    for (const card of confirmed) {
      await expect(action(page, card, 'Confirm')).toBeEnabled()
      await action(page, card, 'Confirm').click()
      await expect(action(page, card, 'Undo confirmation')).toBeVisible()
    }
    for (const card of dismissed) {
      await action(page, card, 'Dismiss').click()
      await expect(action(page, card, 'Undo dismissal')).toBeVisible()
    }
    await expect(done(page)).toBeEnabled()
    await expect.poll(() => storedReviewData(page)).toMatchObject({
      extractions: [{
        entryId: id,
        events: expect.arrayContaining([
          ...confirmed.map(({ id }) => expect.objectContaining({ id, status: 'confirmed' })),
          ...dismissed.map(({ id }) => expect.objectContaining({ id, status: 'dismissed' })),
        ]),
      }],
    })
    expect(await storedTimeline(page)).toEqual(before)
    expect(requests).toEqual([])
  })

  test('Done is enabled on arrival for a zero-card extraction', async ({ page }) => {
    await openReview(page, [])

    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(done(page)).toBeEnabled()
  })

  test('failed card status save shows a retry message and retains the prior status', async ({ page }) => {
    const card = reviewCard('General note to fail', 'general')
    await openReview(page, [card])
    await expect(action(page, card, 'Confirm')).toBeEnabled()

    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (storeNames, mode, options) {
        if (storeNames === 'pendingExtractions' && mode === 'readwrite') {
          IDBDatabase.prototype.transaction = original
          throw new DOMException('Injected write failure', 'UnknownError')
        }
        return original.call(this, storeNames, mode, options)
      }
    })

    await action(page, card, 'Confirm').click()

    const alert = page.getByRole('alert').filter({ hasText: 'Could not save' })
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Could not save')
    await expectPending(page, card)
    await expect(action(page, card, 'Confirm')).toBeEnabled()
  })
})

test.describe('Interactive review: instance resolution', () => {
  const id = 'instance-resolution'
  const entryText = 'Garden observations about tomato plants'
  const card = reviewCard('Checked the tomato plants', 'observation', 'tomato')
  const pickup = {
    ...card,
    extracted: {
      ...card.extracted,
      eventType: 'nursery_pickup' as const,
      variety: 'Sungold',
      nurseryName: 'New nursery',
    },
  }

  async function openReview(page: Page, events: EventReview[], instances: CropInstance[] = []) {
    await seedPendingExtraction(page, id, false, events, instances)
    await page.goto(`${BASE}/journal/sync/?id=${id}`)
    await expect(page.getByText(entryText, { exact: true })).toBeVisible()
  }

  function article(page: Page, event: ExtractedReviewCard = card) {
    return page.getByRole('article').filter({
      hasText: event.extracted.notes,
    })
  }

  function confirm(page: Page, event: ExtractedReviewCard = card) {
    return article(page, event).getByRole('button', { name: 'Confirm', exact: true })
  }

  function notice(page: Page, event: ExtractedReviewCard = card) {
    return article(page, event).getByRole('button', { name: /instance/i })
  }

  async function expectStoredInstanceId(page: Page, event: EventReview, instanceId: string | null) {
    await expect.poll(async () => {
      const { events } = await storedInstanceReview(page)
      return events.find(({ id }) => id === event.id)?.resolvedInstanceId
    }).toBe(instanceId)
  }

  async function failNextReviewWrite(page: Page) {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
        if (this.name === 'pendingExtractions') {
          IDBObjectStore.prototype.put = put
          throw new DOMException('Test failure writing pending extraction', 'UnknownError')
        }
        return put.apply(this, args)
      }
    })
  }

  async function storedInstanceReview(page: Page) {
    return page.evaluate((entryId) => new Promise<{ events: EventReview[]; instances: CropInstance[] }>((resolve, reject) => {
      const request = indexedDB.open('garden-journal', 1)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction(['pendingExtractions', 'cropInstances'])
        const extraction: IDBRequest<PendingExtraction> = tx.objectStore('pendingExtractions').get(entryId)
        const instances: IDBRequest<CropInstance[]> = tx.objectStore('cropInstances').getAll()
        tx.oncomplete = () => {
          db.close()
          resolve({ events: extraction.result.events, instances: instances.result })
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
    }), id)
  }

  async function openQuickCreate(page: Page, event: ExtractedReviewCard = card) {
    await expect(notice(page, event)).toBeVisible()
    await notice(page, event).click()
    const form = page.getByRole('dialog')
    await expect(form).toBeVisible()
    return form
  }

  async function expectFixedCropAndYear(form: Awaited<ReturnType<typeof openQuickCreate>>) {
    await expect(form.getByText('Tomato', { exact: true })).toBeVisible()
    await expect(form.getByRole('combobox', { name: /crop|tomato/i })).toHaveCount(0)
    await expect(form.getByRole('button', { name: /crop|tomato/i })).toHaveCount(0)
    await expect(form.getByRole('button').filter({ hasText: /tomato/i })).toHaveCount(0)
    await expect(form.getByLabel(/year/i)).toHaveValue(String(tomatoInstance.year))
  }

  test.beforeEach(async ({ page }) => {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: entryText }], {
      latitude: 47.6062,
      longitude: -122.3321,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
  })

  test('a card whose crop has an instance for the year resolves it and shows no notice', async ({ page }) => {
    await openReview(page, [pickup], [tomatoInstance])

    await expectStoredInstanceId(page, pickup, tomatoInstance.id)
    await expect(notice(page, pickup)).toHaveCount(0)
    await expect(confirm(page, pickup)).toBeEnabled()
    expect((await storedInstanceReview(page)).instances).toEqual([tomatoInstance])
  })

  test('a failed instance backfill shows a reload alert and leaves the review unlinked', async ({ page }) => {
    await seedPendingExtraction(page, id, false, [card], [tomatoInstance])
    await failNextReviewWrite(page)
    await page.goto(`${BASE}/journal/sync/?id=${id}`)

    await expect(page.getByRole('alert').filter({ hasText: 'Could not load the review' }))
      .toHaveText('Could not load the review. Reload to try again.')
    await expect(confirm(page)).toHaveCount(0)
    await expectStoredInstanceId(page, card, null)
  })

  test('a card whose crop has no instance for the year shows the blocking notice and disabled Confirm', async ({ page }) => {
    await openReview(page, [card], [{ ...tomatoInstance, year: 2025 }])

    await expect(notice(page)).toBeVisible()
    await expect(confirm(page)).toBeDisabled()
    await expectStoredInstanceId(page, card, null)
  })

  test('nursery-pickup quick-create pre-fills variety and nursery name but gates Create on an empty label', async ({ page }) => {
    await openReview(page, [pickup])

    const form = await openQuickCreate(page, pickup)
    await expectFixedCropAndYear(form)
    await expect(form.getByLabel(/variety/i)).toHaveValue('Sungold')
    await expect(form.getByRole('button', { name: 'Nursery', exact: true, pressed: true })).toBeVisible()
    await expect(form.getByLabel(/nursery name/i)).toHaveValue('New nursery')
    const create = form.getByRole('button', { name: 'Create', exact: true })
    const label = form.getByLabel(/label/i)
    await expect(create).toBeDisabled()
    await expect(label).toHaveValue('')
    await label.fill('North bed')
    await expect(create).toBeEnabled()
    await create.click()
    await expect(confirm(page, pickup)).toBeEnabled()
    const { instances } = await storedInstanceReview(page)
    expect(instances).toHaveLength(1)
    expect(instances[0]).toMatchObject({
      label: 'North bed', variety: 'Sungold', source: { type: 'nursery', name: 'New nursery' },
    })
    await expectStoredInstanceId(page, pickup, instances[0].id)
  })

  test('creating the instance clears the notice, enables Confirm, and stores resolvedInstanceId with no network call', async ({ page }) => {
    await openReview(page, [card])
    const form = await openQuickCreate(page)
    const requests: string[] = []
    await page.route(/^https:\/\/(api\.(openai|anthropic)\.com|[\w-]+\.open-meteo\.com)\//, route => {
      requests.push(route.request().url())
      return route.abort()
    })
    const before = await storedTimeline(page)

    await form.getByLabel(/label/i).fill('North bed')
    await form.getByLabel(/variety/i).fill('Roma')
    await form.getByRole('button', { name: /^(create|save)( instance)?$/i }).click()

    await expect(form).toBeHidden()
    await expect(notice(page)).toHaveCount(0)
    await expect(confirm(page)).toBeEnabled()
    const { instances } = await storedInstanceReview(page)
    expect(instances).toEqual([
      expect.objectContaining({ cropTypeId: 'tomato', year: 2026, id: expect.any(String) }),
    ])
    await expectStoredInstanceId(page, card, instances[0].id)
    expect(await storedTimeline(page)).toEqual(before)
    expect(requests).toEqual([])
  })

  test('retrying a failed review link uses the already-created instance', async ({ page }) => {
    await failNextReviewWrite(page)
    await openReview(page, [card])
    const form = await openQuickCreate(page)

    await form.getByLabel(/label/i).fill('North bed')
    await form.getByLabel(/variety/i).fill('Roma')
    await form.getByRole('button', { name: 'Create', exact: true }).click()

    await expect(form.getByRole('alert')).toHaveText('Could not link the instance to the review. Try again.')
    await expect(form.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled()
    await expectStoredInstanceId(page, card, null)
    const { instances } = await storedInstanceReview(page)
    expect(instances).toHaveLength(1)

    await form.getByRole('button', { name: 'Retry', exact: true }).click()

    await expect(form).toBeHidden()
    await expect(notice(page)).toHaveCount(0)
    await expect(confirm(page)).toBeEnabled()
    await expectStoredInstanceId(page, card, instances[0].id)
    expect((await storedInstanceReview(page)).instances).toEqual(instances)
  })

  test('general and lesson cards skip the instance check', async ({ page }) => {
    const general = reviewCard('General note about the garden', 'general')
    const lesson = reviewCard('Tomato lesson', 'lesson', 'tomato')
    await openReview(page, [general, lesson])

    for (const event of [general, lesson]) {
      await expect(notice(page, event)).toHaveCount(0)
      await expect(confirm(page, event)).toBeEnabled()
      await expectStoredInstanceId(page, event, null)
    }

    // A matching instance must resolve an eligible card but still leave the lesson alone.
    await openReview(page, [general, lesson, card], [tomatoInstance])
    await expectStoredInstanceId(page, card, tomatoInstance.id)
    for (const event of [general, lesson]) {
      await expect(notice(page, event)).toHaveCount(0)
      await expect(confirm(page, event)).toBeEnabled()
      await expectStoredInstanceId(page, event, null)
    }
  })

  test('the notice opens InstanceQuickCreate with blank variety and Seed source when no nursery name or variety was extracted', async ({ page }) => {
    const emptyPickup = reviewCard('Picked up tomato plants', 'nursery_pickup', 'tomato')
    await openReview(page, [card, emptyPickup])

    for (const event of [card, emptyPickup]) {
      const form = await openQuickCreate(page, event)
      await expectFixedCropAndYear(form)
      await expect(form.getByLabel(/variety/i)).toHaveValue('')
      await expect(form.getByRole('button', { name: /seed/i, pressed: true })).toBeVisible()
      await form.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(form).toBeHidden()
    }
  })

  test('InstanceQuickCreate create button is gated on label and variety is optional', async ({ page }) => {
    await openReview(page, [card])
    const form = await openQuickCreate(page)
    const create = form.getByRole('button', { name: 'Create', exact: true })
    const label = form.getByLabel(/label/i)
    await expect(create).toBeDisabled()
    await expect(label).toHaveValue('')
    await label.fill('   ')
    await expect(create).toBeDisabled()
    await label.fill('North bed')
    await expect(form.getByLabel(/variety/i)).toHaveValue('')
    await expect(create).toBeEnabled()
    await create.click()
    await expect(confirm(page)).toBeEnabled()
    const { instances } = await storedInstanceReview(page)
    expect(instances).toHaveLength(1)
    expect(instances[0].label).toBe('North bed')
    expect(instances[0].variety).toBeUndefined()
    await expectStoredInstanceId(page, card, instances[0].id)
  })

  test('multiple instances require explicit selection on each fresh extraction', async ({ page }) => {
    const earliest = { ...tomatoInstance, id: 'b-earliest' }
    const tied = { ...earliest, id: 'c-tied', label: 'West bed', variety: 'Cherry' }
    const later = { ...earliest, id: 'a-later', label: 'East bed', variety: 'Sungold', createdAt: '2026-05-02T12:00:00Z' }
    const instances = [tied, later, earliest]
    const picker = article(page).getByRole('button', { name: /instance/i })

    async function freshExtraction() {
      await openReview(page, [card], instances)
      await expect(picker).toBeVisible()
      await expectStoredInstanceId(page, card, null)
      await expect(confirm(page)).toBeDisabled()
    }

    await freshExtraction()
    await picker.click()
    await page.getByRole('dialog').getByRole('button', { name: /East bed/ }).click()
    await expectStoredInstanceId(page, card, later.id)
    await expect(confirm(page)).toBeEnabled()
    await page.reload()
    await expect(confirm(page)).toBeEnabled()
    await expectStoredInstanceId(page, card, later.id)
    await freshExtraction()
  })

  test('InstanceQuickCreate locks the page and restores the previous overflow on cancel', async ({ page }) => {
    await openReview(page, [card])
    const root = page.locator('html')
    await root.evaluate(el => { el.style.overflowY = 'scroll' })

    const form = await openQuickCreate(page)
    await expect(root).toHaveCSS('overflow-y', 'hidden')
    await form.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(form).toBeHidden()
    await expect(root).toHaveCSS('overflow-y', 'scroll')
  })

  test('cancelling InstanceQuickCreate leaves the notice and disabled Confirm and creates no instance', async ({ page }) => {
    await openReview(page, [card])

    const form = await openQuickCreate(page)
    await form.getByRole('button', { name: 'Cancel', exact: true }).click()

    await expect(form).toBeHidden()
    await expect(notice(page)).toBeVisible()
    await expect(confirm(page)).toBeDisabled()
    expect((await storedInstanceReview(page)).instances).toEqual([])
    await expectStoredInstanceId(page, card, null)
  })
})

async function observeReviewWrites(page: Page) {
  return page.evaluateHandle(() => {
    const stores = new Set<string>()
    function recordWrite(store: IDBObjectStore) {
      if (store.transaction.db.name === 'garden-journal') {
        stores.add(store.name)
      }
    }

    for (const method of ['add', 'put', 'delete', 'clear'] as const) {
      const original = IDBObjectStore.prototype[method]
      IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: unknown[]) {
        recordWrite(this)
        return Reflect.apply(original, this, args)
      }
    }
    for (const method of ['update', 'delete'] as const) {
      const original = IDBCursor.prototype[method]
      IDBCursor.prototype[method] = function (this: IDBCursor, ...args: unknown[]) {
        const source = this.source
        recordWrite(source instanceof IDBIndex ? source.objectStore : source)
        return Reflect.apply(original, this, args)
      }
    }
    return stores
  })
}

test.describe('Interactive review: Edit Event screen', () => {
  const id = 'edit-event'
  const entryText = 'Garden notes to edit'
  const originalNotes = 'Checked the tomato leaves'
  const editedNotes = 'Prune the lower tomato leaves sooner'
  const observation = {
    ...reviewCard(originalNotes, 'observation', 'tomato'),
    resolvedInstanceId: tomatoInstance.id,
  }
  const treatment = { ...reviewCard('Removed damaged leaves', 'treatment', 'tomato'), resolvedInstanceId: tomatoInstance.id }
  const problem: CropEvent = {
    id: 'leaf-spots',
    entryId: 'earlier-entry',
    cropInstanceId: tomatoInstance.id,
    date: '2026-05-25',
    year: 2026,
    type: 'problem',
    notes: 'Spotted leaves on the lower branches',
    resolved: false,
    linkedProblemId: null,
    photos: [],
    weatherC: null,
    weatherIcon: null,
  }
  const otherProblem = { ...problem, id: 'leaf-curl', notes: 'Curling leaves near the stem' }
  const linkedTreatment = { ...treatment, resolvedLinkedProblemId: problem.id }

  const article = (page: Page) => page.getByRole('article')
  const confirm = (page: Page) => article(page).getByRole('button', { name: 'Confirm', exact: true })
  const dialog = (page: Page) => page.getByRole('dialog')
  const eventType = (page: Page) => dialog(page).getByLabel(/event type/i)
  const notes = (page: Page) => dialog(page).getByRole('textbox', { name: /notes/i })
  const linkage = (page: Page) => dialog(page).getByRole('combobox', { name: /problem/i })
  const cropLessonDestination = (page: Page) => dialog(page).getByText(/^Filed under Tomato\.?$/i)
  const generalLessonDestination = (page: Page) => dialog(page).getByText(/^Filed as a general lesson\.?$/i)
  const save = (page: Page) => dialog(page).getByRole('button', { name: 'Save', exact: true })

  async function openReview(
    page: Page,
    card: EventReview = observation,
    problems: CropEvent[] = [problem],
    instances: CropInstance[] = [tomatoInstance],
    pending: EventReview[] = [],
  ) {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: entryText }], {
      latitude: 47.6062,
      longitude: -122.3321,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
    await seedPendingExtraction(page, id, false, [card, ...pending], instances, problems)
    await page.goto(`${BASE}/journal/sync/?id=${id}`)
    await expect(page.getByText(entryText, { exact: true })).toBeVisible()
  }

  async function storedCard(page: Page) {
    const { extractions } = await storedReviewData(page)
    return extractions.find(extraction => extraction.entryId === id)?.events[0]
  }

  async function openEdit(page: Page) {
    await expect(article(page).getByRole('button', { name: 'Edit', exact: true })).toBeVisible()
    await article(page).getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(dialog(page)).toBeVisible()
  }

  async function saveEdit(page: Page) {
    await save(page).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  async function cancelEdit(page: Page) {
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  const doneButton = (page: Page) => page.getByRole('button', { name: 'Done', exact: true })
  const markResolved = (page: Page) => article(page).getByRole('checkbox', { name: 'Mark resolved' })

  test('Mark resolved appears only on a confirmed linked Treatment, unchecked by default', async ({ page }) => {
    await openReview(page, linkedTreatment, [problem], [tomatoInstance], [
      { ...treatment, id: 'unlinked', status: 'confirmed' },
      { ...observation, status: 'confirmed' },
    ])
    await expect(article(page)).toHaveCount(3)
    await expect(markResolved(page)).toHaveCount(0)
    await confirm(page).click()
    const linked = article(page).filter({ has: page.getByRole('button', { name: 'Undo' }) })
      .filter({ hasText: problem.notes })
    await expect(markResolved(page)).toHaveCount(1)
    const checkbox = linked.getByRole('checkbox', { name: 'Mark resolved' })
    await expect(checkbox).toBeVisible()
    await expect(checkbox).not.toBeChecked()
  })

  test('Mark resolved resets after Undo and re-confirming a linked treatment', async ({ page }) => {
    await openReview(page, { ...linkedTreatment, status: 'confirmed' })
    const checkbox = markResolved(page)
    await checkbox.check()
    await expect(checkbox).toBeChecked()

    await article(page).getByRole('button', { name: 'Undo confirmation' }).click()
    await expect(checkbox).toHaveCount(0)
    await confirm(page).click()
    await expect(checkbox).toBeVisible()
    await expect(checkbox).not.toBeChecked()
  })

  test('Mark resolved resets after saving a notes edit on a confirmed linked treatment', async ({ page }) => {
    await openReview(page, { ...linkedTreatment, status: 'confirmed' })
    const checkbox = markResolved(page)
    await checkbox.check()
    await expect(checkbox).toBeChecked()

    await openEdit(page)
    await notes(page).fill(editedNotes)
    await saveEdit(page)
    await expect(article(page)).toContainText(editedNotes)
    await expect(article(page)).toContainText(problem.notes)
    await confirm(page).click()
    await expect(checkbox).toBeVisible()
    await expect(checkbox).not.toBeChecked()
  })

  test('Done commits confirmed cards, deletes the extraction, and reopening makes no network call', async ({ page }) => {
    await openReview(page, { ...observation, status: 'confirmed' }, [], [tomatoInstance], [
      { ...treatment, status: 'dismissed' },
    ])
    const reviewUrl = page.url()
    const requests: string[] = []
    await page.route(/^https:\/\/(api\.(openai|anthropic)\.com|[\w-]+\.open-meteo\.com)\//, route => {
      requests.push(route.request().url())
      return route.abort()
    })
    await doneButton(page).click()
    await expect.poll(async () => (await storedTimeline(page)).cropEvents).toEqual([
      expect.objectContaining({ entryId: id, cropInstanceId: tomatoInstance.id, type: 'observation', notes: originalNotes }),
    ])
    expect((await storedReviewData(page)).extractions).toEqual([])
    await expect(page).toHaveURL(/\/journal\/?$/)
    await page.goto(reviewUrl)
    await expect(page.getByText('No extraction to review')).toBeVisible()
    await expect(article(page)).toHaveCount(0)
    expect(requests).toEqual([])
  })

  for (const checked of [false, true]) {
    test(`checking Mark resolved on Done sets the linked Problem resolved; unchecked leaves it open (checked=${checked})`, async ({ page }) => {
      await openReview(page, { ...linkedTreatment, status: 'confirmed' })
      if (checked) {
        await expect(markResolved(page)).toBeVisible()
        await markResolved(page).check()
      }
      await doneButton(page).click()
      await expect.poll(async () => (await storedTimeline(page)).cropEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: problem.id, resolved: checked }),
          expect.objectContaining({ entryId: id, type: 'treatment', linkedProblemId: problem.id }),
        ]),
      )
    })
  }

  test('a committed lesson appears on the Crop Type screen', async ({ page }) => {
    await openReview(page, reviewCard('Original lesson', 'lesson', 'tomato'), [])
    await openEdit(page)
    await notes(page).fill(editedNotes)
    await saveEdit(page)
    await confirm(page).click()
    await expect(doneButton(page)).toBeEnabled()
    const reviewUrl = page.url()
    await doneButton(page).click()
    await expect.soft(page).not.toHaveURL(reviewUrl)
    await page.goto(`${BASE}/crops/detail/?id=tomato`)
    await expect(page.getByText(editedNotes, { exact: true })).toBeVisible()
  })

  const commitAlert = (page: Page) => page.getByRole('alert', { includeHidden: true })
    .filter({ hasText: 'Could not save the review. Try again.' })

  async function failReviewCommit(page: Page) {
    await openReview(page, { ...observation, status: 'confirmed' }, [], [tomatoInstance], [
      { ...treatment, status: 'dismissed' },
    ])
    const before = await storedReviewData(page)
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add
      // Fail after the first card's CropEvent has been written in the transaction.
      let outcomes = 0
      IDBObjectStore.prototype.add = function (value, key) {
        if (this.name === 'reviewOutcomes' && ++outcomes === 2) {
          IDBObjectStore.prototype.add = add
          throw new DOMException('Injected outcome write failure', 'UnknownError')
        }
        return add.call(this, value, key)
      }
    })
    await doneButton(page).click()
    await expect(commitAlert(page)).toBeVisible()
    return before
  }

  test('a failed commit shows an error and leaves nothing committed', async ({ page }) => {
    const before = await failReviewCommit(page)
    await expect(article(page).getByText(originalNotes, { exact: true })).toBeVisible()
    const after = await storedReviewData(page)
    expect(after.extractions).toEqual(before.extractions)
    expect(after.entries).toEqual([expect.objectContaining({ id })])
    expect(after.entries[0]).not.toHaveProperty('extractionReviewedAt')
    expect((await storedTimeline(page)).cropEvents).toEqual([])
  })

  test('saving an edit clears the failed commit alert', async ({ page }) => {
    await failReviewCommit(page)
    await article(page).filter({ hasText: originalNotes }).getByRole('button', { name: 'Edit', exact: true }).click()
    await notes(page).fill(editedNotes)
    await saveEdit(page)
    await expect(article(page).getByText(editedNotes, { exact: true })).toBeVisible()
    await expect(commitAlert(page)).toHaveCount(0)
  })

  test('adding a missed event clears the failed commit alert', async ({ page }) => {
    await failReviewCommit(page)
    await page.getByRole('button', { name: 'Add missed event' }).click()
    await expect(dialog(page)).toBeVisible()
    await expect(commitAlert(page)).toHaveCount(0)
  })

  test('Edit Event can scroll to Save on a short viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 300 })
    await openReview(page, linkedTreatment, [problem, otherProblem])
    await openEdit(page)
    await expect(linkage(page)).toBeEnabled()
    await notes(page).fill(editedNotes)
    await expect(save(page)).not.toBeInViewport()

    await dialog(page).evaluate((element) => { element.scrollTop = element.scrollHeight })
    await expect(save(page)).toBeInViewport()
    await saveEdit(page)
    expect((await storedCard(page))?.edits?.notes).toBe(editedNotes)
  })

  test('Edit shows the effective event type and notes', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(eventType(page)).toHaveValue('observation')
    await expect(notes(page)).toHaveValue(originalNotes)
  })

  test('Edit re-opens with the previously saved effective values', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await notes(page).fill(editedNotes)
    await saveEdit(page)

    await openEdit(page)
    await expect(eventType(page)).toHaveValue('lesson')
    await expect(notes(page)).toHaveValue(editedNotes)
  })

  for (const status of ['confirmed', 'dismissed'] as const) {
    test(`saving stores edits beside extracted and returns a confirmed or dismissed card to pending (${status})`, async ({ page }) => {
      await openReview(page, { ...observation, status })
      const undo = status === 'confirmed' ? 'Undo confirmation' : 'Undo dismissal'
      await expect(article(page).getByRole('button', { name: undo })).toBeVisible()
      await openEdit(page)
      await eventType(page).selectOption('lesson')
      await notes(page).fill(editedNotes)
      await saveEdit(page)
      await expect.poll(() => storedCard(page)).toMatchObject({
        extracted: observation.extracted,
        edits: { eventType: 'lesson', notes: editedNotes },
        status: 'pending',
      })
      expect((await storedCard(page))?.extracted).toEqual(observation.extracted)
      await expect(confirm(page)).toBeEnabled()
    })
  }

  test('Cancel discards unsaved changes and leaves the card unchanged', async ({ page }) => {
    const card: EventReview = { ...observation, status: 'confirmed', edits: { notes: 'Previously edited notes' } }
    await openReview(page, card)
    await openEdit(page)
    await eventType(page).selectOption('treatment')
    await notes(page).fill(editedNotes)
    await linkage(page).selectOption(problem.id)
    await cancelEdit(page)
    expect(await storedCard(page)).toEqual(card)
    await expect(article(page).getByText('Previously edited notes', { exact: true })).toBeVisible()
    await expect(article(page).getByRole('button', { name: 'Undo confirmation' })).toBeVisible()
  })

  const pendingProblem = { ...reviewCard('Pending mildew', 'problem', 'tomato'), resolvedInstanceId: tomatoInstance.id }

  test('Treatment card: problem linkage lists open problems same-crop-first, excludes pending cards, and stores a manual selection', async ({ page }) => {
    const pea = { ...tomatoInstance, id: 'pea-instance', cropTypeId: 'pea' }
    await openReview(page, treatment, [
      { ...otherProblem, cropInstanceId: pea.id },
      problem,
      { ...problem, id: 'old-problem', year: 2025, date: '2025-05-25', notes: 'Last year leaf spots' },
      { ...problem, id: 'resolved-problem', resolved: true, notes: 'Resolved leaf spots' },
    ], [tomatoInstance, pea], [pendingProblem])
    await expect(article(page).filter({ hasText: pendingProblem.extracted.notes })).toBeVisible()
    expect((await storedCard(page))?.resolvedLinkedProblemId).toBeNull()
    await article(page).filter({ hasText: treatment.extracted.notes }).getByRole('button', { name: 'Edit' }).click()
    await expect(linkage(page).locator('option:checked')).toHaveText(/^no linked problem$/i)
    await expect(linkage(page).locator('option')).toHaveText([/^no linked problem$/i, problem.notes, otherProblem.notes])
    for (const openProblem of [problem, otherProblem]) {
      await expect(linkage(page).getByRole('option', { name: openProblem.notes })).toHaveCount(1)
    }
    await expect(linkage(page).getByRole('option', { name: /last year leaf spots|resolved leaf spots/i })).toHaveCount(0)
    await linkage(page).selectOption(problem.id)
    await saveEdit(page)
    await expect.poll(async () => (await storedCard(page))?.resolvedLinkedProblemId).toBe(problem.id)
    await expect(article(page).filter({ hasText: treatment.extracted.notes }).getByRole('button', { name: 'Confirm' })).toBeEnabled()
  })

  test('the gardener can keep, change, or clear the suggested link and the choice survives reopening', async ({ page }) => {
    await openReview(page, linkedTreatment, [problem, otherProblem])
    await openEdit(page)
    await expect(linkage(page)).toHaveValue(problem.id)
    for (const choice of [problem, otherProblem, null]) {
      if (choice === problem) await notes(page).fill('Applied neem')
      if (choice === otherProblem) await linkage(page).selectOption(otherProblem.id)
      if (!choice) {
        await expect(linkage(page).getByRole('option', { name: /^no linked problem$/i })).toHaveCount(1)
        await linkage(page).selectOption('')
      }
      await saveEdit(page)
      await expect.poll(async () => (await storedCard(page))?.resolvedLinkedProblemId).toBe(choice?.id ?? null)
      await openEdit(page)
      await expect(linkage(page).getByRole('option', { name: otherProblem.notes })).toHaveCount(1)
      await expect(linkage(page)).toHaveValue(choice?.id ?? '')
    }
    await expect(linkage(page).locator('option:checked')).toHaveText(/no linked problem/i)
  })

  test('dismissing a problem card does not affect treatment confirmation; Done still gates on all cards', async ({ page }) => {
    await openReview(page, treatment, [], [tomatoInstance], [pendingProblem])
    const done = page.getByRole('button', { name: 'Done', exact: true })
    const button = article(page).filter({ hasText: treatment.extracted.notes }).getByRole('button', { name: 'Confirm' })
    await expect(done).toBeDisabled()
    await expect(button).toBeEnabled()
    await article(page).filter({ hasText: pendingProblem.extracted.notes }).getByRole('button', { name: 'Dismiss' }).click()
    await expect.poll(async () => (await storedReviewData(page)).extractions[0].events[1].status).toBe('dismissed')
    await expect(button).toBeEnabled()
    await expect(done).toBeDisabled()
    await button.click()
    await expect(done).toBeEnabled()
  })

  test('clearing a suggested link enables Confirm and stores a null link', async ({ page }) => {
    await openReview(page, linkedTreatment, [problem])
    await openEdit(page)
    await expect(linkage(page)).toHaveValue(problem.id)
    await expect(linkage(page).getByRole('option', { name: /^no linked problem$/i })).toHaveCount(1)
    await linkage(page).selectOption('')
    await saveEdit(page)
    await expect.poll(async () => (await storedCard(page))?.resolvedLinkedProblemId).toBeNull()
    await expect(confirm(page)).toBeEnabled()
    await confirm(page).click()
    await expect.poll(() => storedCard(page)).toMatchObject({
      status: 'confirmed', resolvedLinkedProblemId: null,
    })
  })

  test('a saved link to a no-longer-open problem survives a notes-only save', async ({ page }) => {
    await openReview(page, linkedTreatment, [{ ...problem, resolved: true }, otherProblem])
    await openEdit(page)
    await expect(linkage(page)).toBeEnabled()
    await expect(linkage(page)).toHaveValue(problem.id)
    const selected = linkage(page).locator('option:checked')
    await expect(selected).toHaveText(problem.notes)
    await expect(selected).toHaveJSProperty('disabled', true)
    await notes(page).fill('Applied neem')
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      edits: { notes: 'Applied neem' }, resolvedLinkedProblemId: problem.id,
    })
  })

  test("Treatment card shows the linked problem's notes after linking", async ({ page }) => {
    await openReview(page, treatment, [otherProblem, problem])
    await expect(article(page).getByText(problem.notes, { exact: true })).toHaveCount(0)
    await openEdit(page)
    await linkage(page).selectOption(problem.id)
    await saveEdit(page)
    await expect(article(page).getByText(problem.notes, { exact: true })).toBeVisible()
    await expect(article(page).getByText(otherProblem.notes, { exact: true })).toHaveCount(0)
  })

  test('a treatment with no open problems can be confirmed without a link', async ({ page }) => {
    await openReview(page, treatment, [{ ...problem, year: 2025, date: '2025-05-25' }])
    await openEdit(page)
    await expect(dialog(page).getByText(/no (committed )?open problems/i)).toBeVisible()
    await cancelEdit(page)
    await expect(confirm(page)).toBeEnabled()
    await confirm(page).click()
    await expect.poll(() => storedCard(page)).toMatchObject({
      status: 'confirmed', resolvedLinkedProblemId: null,
    })
  })

  test('lesson-filing control appears only for lesson events', async ({ page }) => {
    await openReview(page, { ...observation, edits: { eventType: 'lesson' } })
    await openEdit(page)
    await expect(cropLessonDestination(page)).toBeVisible()
    await expect(generalLessonDestination(page)).toHaveCount(0)
    await cancelEdit(page)

    await openReview(page, { ...reviewCard(originalNotes), edits: { eventType: 'lesson' } })
    await openEdit(page)
    await expect(generalLessonDestination(page)).toBeVisible()
    await expect(cropLessonDestination(page)).toHaveCount(0)
    await cancelEdit(page)

    await openReview(page, { ...observation, extracted: { ...observation.extracted, eventType: 'lesson' }, edits: { eventType: 'observation' } })
    await openEdit(page)
    await expect(cropLessonDestination(page)).toHaveCount(0)
    await expect(generalLessonDestination(page)).toHaveCount(0)
  })

  test('instance-resolution notice follows the effective event type', async ({ page }) => {
    await openReview(page, { ...observation, resolvedInstanceId: null }, [], [])
    const notice = article(page).getByRole('button', { name: /no instance.*create instance/i })
    await expect(notice).toBeVisible()
    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await saveEdit(page)
    await expect(notice).toHaveCount(0)
  })

  test('review card shows the edited effective type and notes after save', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await notes(page).fill(editedNotes)
    await saveEdit(page)
    await expect(article(page).getByText('Lesson', { exact: true })).toBeVisible()
    await expect(article(page).getByText(editedNotes, { exact: true })).toBeVisible()
    await expect(article(page).getByText('Observation', { exact: true })).toHaveCount(0)
    await expect(article(page).getByText(originalNotes, { exact: true })).toHaveCount(0)
  })

  test('Treatment survives Edit and reload', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(eventType(page).getByRole('option', { name: 'Treatment', exact: true })).toHaveCount(1)
    await eventType(page).selectOption('treatment')
    await expect(linkage(page)).toBeVisible()
    await linkage(page).selectOption(problem.id)
    await saveEdit(page)
    await page.reload()
    await expect(article(page).getByText('Treatment', { exact: true })).toBeVisible()
    const stored = await storedCard(page)
    expect(stored?.extracted).toEqual(observation.extracted)
    expect(stored).toMatchObject({ edits: { eventType: 'treatment' }, resolvedLinkedProblemId: problem.id })
    await openEdit(page)
    await expect(eventType(page)).toHaveValue('treatment')
    await expect(linkage(page)).toHaveValue(problem.id)
  })

  test("changing a card's type to treatment in the Edit screen allows Confirm with or without a problem", async ({ page }) => {
    await openReview(page)
    await expect(confirm(page)).toBeEnabled()
    await openEdit(page)
    await eventType(page).selectOption('treatment')
    await saveEdit(page)
    await expect(confirm(page)).toBeEnabled()

    await openEdit(page)
    await linkage(page).selectOption(problem.id)
    await saveEdit(page)
    await expect(confirm(page)).toBeEnabled()
  })

  test('editing and saving a card leaves cropEvents, generalNotes, and CropType.lessons unchanged', async ({ page }) => {
    await openReview(page)
    const before = await storedTimeline(page)
    const writtenStores = await observeReviewWrites(page)
    const externalRequests: string[] = []
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === new URL(page.url()).origin) return route.continue()
      externalRequests.push(route.request().url())
      return route.abort()
    })

    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await notes(page).fill(editedNotes)
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      edits: { eventType: 'lesson', notes: editedNotes },
      status: 'pending',
    })
    expect(await storedTimeline(page)).toEqual(before)
    expect(await writtenStores.evaluate(stores => [...stores])).toEqual(['pendingExtractions'])
    expect(externalRequests).toEqual([])
  })

  test("changing a treatment card's type to a non-treatment type and saving clears resolvedLinkedProblemId", async ({ page }) => {
    await openReview(page, linkedTreatment)
    await openEdit(page)
    await eventType(page).selectOption('observation')
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      resolvedLinkedProblemId: null,
      edits: { eventType: 'observation' },
    })
  })

  test('Save is disabled until a value changes and a no-change Edit leaves the card unchanged', async ({ page }) => {
    const card: EventReview = { ...linkedTreatment, status: 'confirmed', edits: { notes: editedNotes } }
    await openReview(page, card, [problem, otherProblem])
    await openEdit(page)
    await expect(save(page)).toBeDisabled()

    await eventType(page).selectOption('lesson')
    await expect(save(page)).toBeEnabled()
    await eventType(page).selectOption('treatment')
    await expect(save(page)).toBeDisabled()

    await notes(page).fill('Temporary change')
    await expect(save(page)).toBeEnabled()
    await notes(page).fill(editedNotes)
    await expect(save(page)).toBeDisabled()

    await linkage(page).selectOption(otherProblem.id)
    await expect(save(page)).toBeEnabled()
    await linkage(page).selectOption(problem.id)
    await expect(save(page)).toBeDisabled()

    await cancelEdit(page)
    expect(await storedCard(page)).toEqual(card)
    await expect(article(page).getByRole('button', { name: 'Undo confirmation' })).toBeVisible()
  })

  test('problem-linkage control appears and disappears as the type picker changes within one Edit session', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(linkage(page)).toHaveCount(0)
    await eventType(page).selectOption('treatment')
    await expect(linkage(page)).toBeVisible()
    await eventType(page).selectOption('observation')
    await expect(linkage(page)).toHaveCount(0)
  })

  test('lesson-filing control appears and disappears as the type picker changes within one Edit session', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(cropLessonDestination(page)).toHaveCount(0)
    await expect(generalLessonDestination(page)).toHaveCount(0)
    await eventType(page).selectOption('lesson')
    await expect(cropLessonDestination(page)).toBeVisible()
    await eventType(page).selectOption('observation')
    await expect(cropLessonDestination(page)).toHaveCount(0)
    await expect(generalLessonDestination(page)).toHaveCount(0)
  })

  test('Edit re-opens a Treatment card with its linked problem pre-selected', async ({ page }) => {
    await openReview(page, linkedTreatment, [otherProblem, problem])
    await openEdit(page)
    await cancelEdit(page)
    await openEdit(page)
    await expect(linkage(page).getByRole('option', { name: otherProblem.notes, exact: true })).toHaveCount(1)
    await expect(linkage(page)).toHaveValue(problem.id)
  })

  test('notes-only save on a Treatment card preserves resolvedLinkedProblemId', async ({ page }) => {
    await openReview(page, linkedTreatment)
    await openEdit(page)
    await expect(eventType(page)).toHaveValue('treatment')
    await expect(linkage(page)).toHaveValue(problem.id)
    await notes(page).fill(editedNotes)
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      resolvedLinkedProblemId: problem.id,
      edits: { notes: editedNotes },
    })
    await expect(confirm(page)).toBeEnabled()
  })

  test("re-linking a Treatment card to a different open problem stores the new problem's id", async ({ page }) => {
    await openReview(page, linkedTreatment, [problem, otherProblem])
    await openEdit(page)
    await expect(linkage(page)).toHaveValue(problem.id)
    await linkage(page).selectOption(otherProblem.id)
    await saveEdit(page)
    await expect.poll(async () => (await storedCard(page))?.resolvedLinkedProblemId).toBe(otherProblem.id)
  })

  test('Edit Event locks background touchmove while open and restores it on close', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    expect(await dispatchTouchmove(page)).toBe(true)
    const insidePrevented = await page.evaluate(() => {
      const d = document.querySelector('dialog')
      if (!d) return null
      const e = new TouchEvent('touchmove', { cancelable: true, bubbles: true })
      d.dispatchEvent(e)
      return e.defaultPrevented
    })
    expect(insidePrevented).toBe(false)
    await cancelEdit(page)
    expect(await dispatchTouchmove(page)).toBe(false)
  })
})

test.describe('Interactive review: crop picker', () => {
  const id = 'crop-picker'
  const entryText = 'Garden notes with crops to review'
  const tomato: CropType = {
    id: 'tomato',
    name: 'Tomato',
    lessons: [{ id: 'tomato-lesson', text: 'Stake tomatoes early', createdAt: '2026-05-01T12:00:00Z' }],
  }
  const cherry: CropType = { id: 'cherry', name: 'Cherry Tomato', lessons: [] }
  const basil: CropType = { id: 'basil', name: 'Basil', lessons: [] }
  const cherryInstance = { ...tomatoInstance, id: 'cherry-instance', cropTypeId: cherry.id }
  const oldBasilInstance = { ...tomatoInstance, id: 'old-basil-instance', cropTypeId: basil.id, year: 2025 }
  const observation = reviewCard('Checked the leaves', 'observation', tomato.id)
  const resolvedCard: ExtractedReviewCard = {
    ...observation,
    extracted: { ...observation.extracted, matchedRosterName: tomato.name },
    resolvedInstanceId: tomatoInstance.id,
  }
  const unresolvedCard = reviewCard('Watered the plants')
  const anotherUnresolvedCard = reviewCard('Checked for pests')

  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Edit Event' })
  const search = (page: Page) => dialog(page).getByPlaceholder('Search crops…')
  const eventType = (page: Page) => dialog(page).getByLabel(/event type/i)
  const save = (page: Page) => dialog(page).getByRole('button', { name: 'Save', exact: true })
  const article = (page: Page, card = resolvedCard) => page.getByRole('article').filter({ hasText: card.extracted.notes })
  const confirm = (page: Page, card = resolvedCard) => article(page, card).getByRole('button', { name: 'Confirm', exact: true })
  const notice = (page: Page, card = resolvedCard) => article(page, card).getByRole('button', { name: /no instance for 2026.*create instance/i })
  const cropOption = (page: Page, name: string) => dialog(page).getByRole('option', { name, exact: true })
    .or(dialog(page).getByRole('radio', { name, exact: true }))
    .or(dialog(page).getByRole('button', { name, exact: true }))
  const selectedCrop = (page: Page) => dialog(page).locator('[role="option"][aria-selected="true"], [role="radio"][aria-checked="true"], input[type="radio"]:checked, button[aria-pressed="true"]')

  async function openReview(page: Page, cards = [resolvedCard]) {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date: '2026-06-01', text: entryText }], {
      latitude: 47.6062,
      longitude: -122.3321,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKey: 'sk-ant-test',
    })
    await seedPendingExtraction(page, id, false, cards, [tomatoInstance, cherryInstance, oldBasilInstance], [], [tomato, cherry, basil])
    await page.goto(`${BASE}/journal/sync/?id=${id}`)
    await expect(page.getByText(entryText, { exact: true })).toBeVisible()
  }

  async function openEdit(page: Page, card = resolvedCard) {
    await article(page, card).getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(dialog(page)).toBeVisible()
  }

  async function saveEdit(page: Page) {
    await save(page).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  async function storedCard(page: Page, card = resolvedCard) {
    const { extractions } = await storedReviewData(page)
    return extractions.find(extraction => extraction.entryId === id)?.events.find(event => event.id === card.id)
  }

  async function chooseCrop(page: Page, crop: CropType) {
    await expect(search(page)).toBeVisible()
    await search(page).fill(crop.name)
    await cropOption(page, crop.name).click()
  }

  async function createCrop(page: Page, name: string) {
    const create = dialog(page).getByRole('button', { name: 'Create new crop', exact: true })
    await expect(create).toBeVisible()
    await create.click()
    await dialog(page).getByPlaceholder('Crop name…').fill(name)
    await dialog(page).getByRole('button', { name: 'Add', exact: true }).click()
    await expect(dialog(page)).toBeVisible()
  }

  async function storedCrops(page: Page) {
    return page.evaluate(() => new Promise<CropType[]>((resolve, reject) => {
      const request = indexedDB.open('garden-journal', 1)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('cropTypes')
        const crops: IDBRequest<CropType[]> = tx.objectStore('cropTypes').getAll()
        tx.oncomplete = () => {
          db.close()
          resolve(crops.result)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
    }))
  }

  test('legacy general edits start with Save disabled despite a stale crop', async ({ page }) => {
    await openReview(page, [{ ...resolvedCard, edits: { eventType: 'general' } }])
    await openEdit(page)
    await expect(save(page)).toBeDisabled()
    await dialog(page).getByLabel('Notes').fill('Updated note')
    await saveEdit(page)
    expect(await storedCard(page)).toMatchObject({ resolvedCropTypeId: null, resolvedInstanceId: null })
  })

  test('selected crop remains visible outside filtered results', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await chooseCrop(page, cherry)
    await search(page).fill('Basil')
    await expect(cropOption(page, cherry.name)).toHaveCount(0)
    await expect(dialog(page).getByText('Selected crop: Cherry Tomato', { exact: true })).toBeVisible()
  })

  test('lesson edits keep only the crop type with or without a crop change', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await chooseCrop(page, cherry)
    await saveEdit(page)
    expect(await storedCard(page)).toMatchObject({ resolvedCropTypeId: cherry.id, resolvedInstanceId: null })
    await expect(confirm(page)).toBeEnabled()
    await openEdit(page)
    await eventType(page).selectOption('observation')
    await saveEdit(page)
    expect((await storedCard(page))?.resolvedInstanceId).toBe(cherryInstance.id)
    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await saveEdit(page)
    expect((await storedCard(page))?.resolvedInstanceId).toBeNull()
  })

  test('lesson filing shows Unknown crop for a missing crop record', async ({ page }) => {
    const lesson = reviewCard('Check spacing', 'lesson', 'missing-crop')
    await openReview(page, [lesson])
    await openEdit(page, lesson)
    await expect(dialog(page).getByText('Filed under Unknown crop', { exact: true })).toBeVisible()
    await chooseCrop(page, basil)
    await expect(dialog(page).getByText('Filed under Basil', { exact: true })).toBeVisible()
  })

  test('a second submit during inline creation adds only one crop', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await dialog(page).getByRole('button', { name: 'Create new crop' }).click()
    await dialog(page).getByLabel('Crop name').fill('Mint')
    const disabled = await dialog(page).locator('form').evaluate(async (form: HTMLFormElement) => {
      const add = form.querySelector('button[type="submit"]')!
      form.requestSubmit()
      // Let React disable the fieldset before IndexedDB completes. Submit directly
      // to exercise the handler guard even though a second click is blocked.
      await Promise.resolve()
      const pending = add.matches(':disabled')
      form.requestSubmit()
      return pending
    })
    expect(disabled).toBe(true)
    await expect(selectedCrop(page)).toHaveText('Mint')
    expect((await storedCrops(page)).filter(crop => crop.name === 'Mint')).toHaveLength(1)
  })

  test('Back to crops preserves selection after an inline creation failure', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await chooseCrop(page, cherry)
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add
      IDBObjectStore.prototype.add = function (...args) {
        if (this.name === 'cropTypes') {
          IDBObjectStore.prototype.add = add
          throw new DOMException('Storage full', 'QuotaExceededError')
        }
        return Reflect.apply(add, this, args)
      }
    })
    await createCrop(page, 'Mint')
    await expect(dialog(page).getByRole('alert')).toHaveText('Could not create the crop. Try again.')
    await dialog(page).getByRole('button', { name: 'Back to crops' }).click()
    await expect(selectedCrop(page)).toHaveText(cherry.name)
    await expect(search(page)).toHaveValue(cherry.name)
    expect(await storedCrops(page)).toHaveLength(3)
    await createCrop(page, 'Mint')
    await expect(selectedCrop(page)).toHaveText('Mint')
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  })

  test('crop changes use the entry year even when the resolved date differs', async ({ page }) => {
    await openReview(page, [{ ...resolvedCard, resolvedDate: '2025-12-31' }])
    await openEdit(page)
    await chooseCrop(page, cherry)
    await saveEdit(page)
    expect((await storedCard(page))?.resolvedInstanceId).toBe(cherryInstance.id)
  })

  test('crop picker is shown for every event type except general', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    for (const type of ['observation', 'problem', 'treatment', 'nursery_pickup', 'harvest', 'lesson', 'sown', 'transplanted']) {
      await eventType(page).selectOption(type)
      await expect(search(page), `crop search for ${type}`).toBeVisible()
    }
    await eventType(page).selectOption('general')
    await expect(search(page)).toBeHidden()
    await expect(dialog(page).getByRole('button', { name: 'Create new crop' })).toBeHidden()
  })

  test('changing the type to general clears and hides the crop picker; changing away shows it', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(selectedCrop(page).and(cropOption(page, tomato.name))).toBeVisible()
    await chooseCrop(page, cherry)
    await expect(selectedCrop(page).and(cropOption(page, cherry.name))).toBeVisible()
    await eventType(page).selectOption('general')
    await expect(search(page)).toBeHidden()
    await eventType(page).selectOption('observation')
    await expect(search(page)).toBeVisible()
    await expect(selectedCrop(page)).toHaveCount(0)
    await search(page).fill('')
    await expect(cropOption(page, tomato.name)).toBeVisible()
    await expect(save(page)).toBeEnabled()
  })

  test('saving a card changed to general clears the stored crop and instance', async ({ page }) => {
    await openReview(page)
    await expect(article(page).getByText(tomato.name, { exact: true })).toBeVisible()
    await openEdit(page)
    await eventType(page).selectOption('general')
    await expect(save(page)).toBeEnabled()
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      edits: { eventType: 'general' },
      resolvedCropTypeId: null,
      resolvedInstanceId: null,
    })
    await expect(article(page).getByText(tomato.name, { exact: true })).toHaveCount(0)
  })

  test('crop picker search filters existing crops only', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(search(page)).toBeVisible()
    const choices = dialog(page).getByRole('option').and(dialog(page).locator('[role="option"]'))
      .or(dialog(page).getByRole('radio'))
      .or(dialog(page).getByRole('button', { name: /^(?!(?:Create new crop|Save|Cancel|Close)$)/i }))
    await expect(choices).toHaveCount(3)
    for (const crop of [tomato, cherry, basil]) {
      await expect(cropOption(page, crop.name)).toBeVisible()
    }
    await search(page).fill('oMa')
    await expect(choices).toHaveCount(2)
    await expect(cropOption(page, tomato.name)).toBeVisible()
    await expect(cropOption(page, cherry.name)).toBeVisible()
    await expect(cropOption(page, basil.name)).toBeHidden()
    await search(page).fill('Unstored crop')
    await expect(choices).toHaveCount(0)
    expect(await storedCrops(page)).toHaveLength(3)
  })

  test('choosing an existing crop stores resolvedCropTypeId and shows the crop name', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await chooseCrop(page, cherry)
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      resolvedCropTypeId: cherry.id,
      extracted: resolvedCard.extracted,
    })
    await expect(article(page).getByText(cherry.name, { exact: true })).toBeVisible()
    await expect(article(page).getByText(tomato.name, { exact: true })).toHaveCount(0)
  })

  test('inline create adds a crop type, selects it, and stores its id on save', async ({ page }) => {
    await openReview(page)
    const before = await storedCrops(page)
    const name = 'Calendula'
    await openEdit(page)
    await createCrop(page, name)
    await expect(selectedCrop(page).and(cropOption(page, name))).toBeVisible()
    const after = await storedCrops(page)
    const created = after.find(crop => crop.name === name)
    expect(after).toHaveLength(before.length + 1)
    expect(after).toEqual(expect.arrayContaining(before))
    expect(created).toMatchObject({ name, lessons: [] })
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      resolvedCropTypeId: created?.id,
      resolvedInstanceId: null,
      extracted: resolvedCard.extracted,
    })
    await expect(article(page).getByText(name, { exact: true })).toBeVisible()
    await expect(notice(page)).toBeVisible()
    await expect(confirm(page)).toBeDisabled()
  })

  test('changing the crop re-resolves the instance and never keeps a stale one', async ({ page }) => {
    await openReview(page)
    expect((await storedCard(page))?.resolvedInstanceId).toBe(tomatoInstance.id)
    await openEdit(page)
    await chooseCrop(page, cherry)
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      resolvedCropTypeId: cherry.id,
      resolvedInstanceId: cherryInstance.id,
    })
    await expect(confirm(page)).toBeEnabled()

    await openEdit(page)
    await chooseCrop(page, basil)
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({
      resolvedCropTypeId: basil.id,
      resolvedInstanceId: null,
    })
    await expect(notice(page)).toBeVisible()
    await expect(confirm(page)).toBeDisabled()
  })

  test('Edit opens with the resolved crop selected in the picker', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(search(page)).toBeVisible()
    await expect(selectedCrop(page).and(cropOption(page, tomato.name))).toBeVisible()
    await expect(selectedCrop(page)).toHaveCount(1)
    await expect(dialog(page).getByRole('paragraph').and(dialog(page).getByText(tomato.name, { exact: true }))).toHaveCount(0)
  })

  test('a crop change enables Save and reverting it disables Save', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await expect(save(page)).toBeDisabled()
    await chooseCrop(page, cherry)
    await expect(save(page)).toBeEnabled()
    await chooseCrop(page, tomato)
    await expect(save(page)).toBeDisabled()
  })

  test('lesson-filing indicator follows the selected crop', async ({ page }) => {
    await openReview(page)
    await openEdit(page)
    await eventType(page).selectOption('lesson')
    await expect(dialog(page).getByText(/^Filed under Tomato\.?$/)).toBeVisible()
    await eventType(page).selectOption('general')
    await eventType(page).selectOption('lesson')
    await expect(dialog(page).getByText(/^Filed as a general lesson\.?$/)).toBeVisible()
    await chooseCrop(page, cherry)
    await expect(dialog(page).getByText(/^Filed under Cherry Tomato\.?$/)).toBeVisible()
    await expect(dialog(page).getByText(/^Filed as a general lesson\.?$/)).toHaveCount(0)
  })

  test('editing the crop leaves cropEvents, generalNotes, and lessons unchanged', async ({ page }) => {
    await openReview(page)
    const before = await storedTimeline(page)
    const writtenStores = await observeReviewWrites(page)
    const externalRequests: string[] = []
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === new URL(page.url()).origin) return route.continue()
      externalRequests.push(route.request().url())
      return route.abort()
    })

    await openEdit(page)
    await chooseCrop(page, cherry)
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({ resolvedCropTypeId: cherry.id })
    expect(await storedTimeline(page)).toEqual(before)
    expect(await writtenStores.evaluate(stores => [...stores])).toEqual(['pendingExtractions'])

    await writtenStores.evaluate(stores => stores.clear())
    await openEdit(page)
    const name = 'Calendula'
    await createCrop(page, name)
    const created = (await storedCrops(page)).find(crop => crop.name === name)
    expect(created).toBeDefined()
    await saveEdit(page)
    await expect.poll(() => storedCard(page)).toMatchObject({ resolvedCropTypeId: created?.id })
    const after = await storedTimeline(page)
    const priorCropIds = new Set(before.lessons.map(crop => crop.id))
    expect(after.lessons.filter(crop => priorCropIds.has(crop.id))).toEqual(before.lessons)
    expect(after.lessons.filter(crop => !priorCropIds.has(crop.id))).toEqual([{ id: created?.id, lessons: [] }])
    expect(after.cropEvents).toEqual(before.cropEvents)
    expect(after.generalNotes).toEqual(before.generalNotes)
    expect(await writtenStores.evaluate(stores => [...stores].sort())).toEqual(['cropTypes', 'pendingExtractions'])
    expect(externalRequests).toEqual([])
  })

  test("cancelling after inline create keeps the new crop but not the card's selection", async ({ page }) => {
    await openReview(page)
    const before = await storedCard(page)
    const name = 'Calendula'
    await openEdit(page)
    await createCrop(page, name)
    await expect(selectedCrop(page).and(cropOption(page, name))).toBeVisible()
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog(page)).toHaveCount(0)
    expect((await storedCrops(page)).filter(crop => crop.name === name)).toEqual([
      { id: expect.any(String), name, lessons: [] },
    ])
    expect(await storedCard(page)).toEqual(before)
    await expect(article(page).getByText(tomato.name, { exact: true })).toBeVisible()
  })

  test('Edit opens with no crop selected when the card has no resolved crop', async ({ page }) => {
    await openReview(page, [unresolvedCard])
    await openEdit(page, unresolvedCard)
    await expect(search(page)).toBeVisible()
    await expect(cropOption(page, basil.name)).toBeVisible()
    await expect(selectedCrop(page)).toHaveCount(0)
  })

  test('selecting a crop on a card that had none resolves (or fails to resolve) the instance', async ({ page }) => {
    await openReview(page, [unresolvedCard, anotherUnresolvedCard])
    await openEdit(page, unresolvedCard)
    await chooseCrop(page, cherry)
    await saveEdit(page)
    await expect.poll(() => storedCard(page, unresolvedCard)).toMatchObject({
      resolvedCropTypeId: cherry.id,
      resolvedInstanceId: cherryInstance.id,
    })
    await expect(confirm(page, unresolvedCard)).toBeEnabled()
    await expect(notice(page, unresolvedCard)).toHaveCount(0)

    await openEdit(page, anotherUnresolvedCard)
    await chooseCrop(page, basil)
    await saveEdit(page)
    await expect.poll(() => storedCard(page, anotherUnresolvedCard)).toMatchObject({
      resolvedCropTypeId: basil.id,
      resolvedInstanceId: null,
    })
    await expect(notice(page, anotherUnresolvedCard)).toBeVisible()
    await expect(confirm(page, anotherUnresolvedCard)).toBeDisabled()
  })
})

test.describe('Interactive review: add missed event', () => {
  const id = 'manual-review'
  const date = '2026-05-17'
  const text = 'Afternoon garden walk'
  const notes = 'First flowers opened'
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Edit Event' })
  const type = (page: Page) => dialog(page).getByLabel(/event type/i)
  const field = (page: Page) => dialog(page).getByRole('textbox', { name: /notes/i })
  const card = (page: Page) => page.getByRole('article')
  const confirm = (page: Page) => card(page).getByRole('button', { name: 'Confirm', exact: true })

  async function openReview(page: Page, events: EventReview[] = [], instances: CropInstance[] = [], problems: CropEvent[] = []) {
    await page.goto(`${BASE}/journal/`)
    await seedDb(page, [{ id, date, text }], {
      latitude: 47.6062, longitude: -122.3321,
      aiProvider: 'anthropic', aiModel: 'claude-sonnet-4-6', apiKey: 'sk-ant-test',
    })
    await seedPendingExtraction(page, id, false, events, instances, problems, [{
      id: 'tomato', name: 'Tomato',
      lessons: [{ id: 'stake', text: 'Stake early', createdAt: '2026-05-01T12:00:00Z' }],
    }])
    await page.goto(`${BASE}/journal/sync/?id=${id}`)
    await expect(page.getByText(text, { exact: true })).toBeVisible()
  }

  async function storedEvents(page: Page) {
    const { extractions } = await storedReviewData(page)
    return extractions.find(record => record.entryId === id)!.events
  }

  async function add(page: Page) {
    const button = page.getByRole('button', { name: 'Add missed event' })
    await expect(button).toBeVisible()
    await button.click()
    await expect(dialog(page)).toBeVisible()
  }

  async function save(page: Page) {
    await dialog(page).getByRole('button', { name: 'Save', exact: true }).click()
    await expect(dialog(page)).toBeHidden()
  }

  async function addCard(page: Page, eventType: 'general' | 'observation' = 'general', value = notes) {
    await add(page)
    await type(page).selectOption(eventType)
    await field(page).fill(value)
    if (eventType === 'observation') {
      await dialog(page).getByRole('button', { name: 'Tomato', exact: true }).click()
    }
    await save(page)
  }

  async function leave(page: Page, action: 'Cancel' | 'Escape') {
    if (action === 'Escape') await page.keyboard.press('Escape')
    else await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog(page)).toBeHidden()
  }

  test('a manually added treatment can be confirmed without a link', async ({ page }) => {
    await openReview(page, [], [tomatoInstance])
    await add(page)
    await type(page).selectOption('treatment')
    await field(page).fill('Applied neem')
    await dialog(page).getByRole('button', { name: 'Tomato', exact: true }).click()
    await save(page)
    await expect(confirm(page)).toBeEnabled()
    await confirm(page).click()
    await expect.poll(() => storedEvents(page)).toMatchObject([{
      extracted: null, edits: { eventType: 'treatment', notes: 'Applied neem' },
      resolvedCropTypeId: 'tomato', resolvedInstanceId: tomatoInstance.id,
      status: 'confirmed', resolvedLinkedProblemId: null,
    }])
  })

  test('manual Treatment allows an optional linked Problem', async ({ page }) => {
    const problem: CropEvent = {
      id: 'aphids', entryId: 'earlier', cropInstanceId: tomatoInstance.id,
      date: '2026-05-10', year: 2026, type: 'problem', notes: 'Aphids',
      resolved: false, linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null,
    }
    await openReview(page, [], [tomatoInstance], [problem])
    await add(page)
    await expect(type(page).getByRole('option', { name: 'Treatment', exact: true })).toHaveCount(1)
    await expect(type(page).getByRole('option', { name: 'Fix', exact: true })).toHaveCount(0)
    await type(page).selectOption('treatment')
    await field(page).fill(notes)
    await dialog(page).getByRole('button', { name: 'Tomato', exact: true }).click()
    await save(page)
    expect(await storedEvents(page)).toMatchObject([{
      extracted: null, edits: { eventType: 'treatment', notes }, resolvedCropTypeId: 'tomato',
      resolvedInstanceId: tomatoInstance.id, resolvedLinkedProblemId: null,
    }])
    await expect(confirm(page)).toBeEnabled()
    await card(page).getByRole('button', { name: 'Edit' }).click()
    await dialog(page).getByRole('combobox', { name: /problem/i }).selectOption(problem.id)
    await save(page)
    await expect(confirm(page)).toBeEnabled()
    expect(await storedEvents(page)).toMatchObject([{
      extracted: null, edits: { eventType: 'treatment', notes }, resolvedLinkedProblemId: problem.id,
    }])
  })

  test('Add missed event adds a pending card with null extracted and stores edits on save', async ({ page }) => {
    await openReview(page)
    await add(page)
    await expect(type(page)).toHaveValue('')
    await expect(field(page)).toHaveValue('')
    await field(page).fill(notes)
    await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeDisabled()
    await type(page).selectOption('general')
    expect(await storedEvents(page)).toEqual([])
    await save(page)
    expect(await storedEvents(page)).toEqual([expect.objectContaining({
      id: expect.stringMatching(/\S/), extracted: null, status: 'pending', resolvedDate: date,
      resolvedCropTypeId: null, resolvedInstanceId: null, resolvedLinkedProblemId: null,
      edits: expect.objectContaining({ eventType: 'general', notes }),
    })])
  })

  test('leaving the Add missed event screen without saving removes the card', async ({ page }) => {
    await openReview(page)
    for (const action of ['Cancel', 'Escape'] as const) {
      await add(page)
      await type(page).selectOption('general')
      await field(page).fill(notes)
      await leave(page, action)
      await expect(card(page)).toHaveCount(0)
      expect(await storedEvents(page)).toEqual([])
    }
  })

  test('a manually added card shows its edited event type and notes', async ({ page }) => {
    await openReview(page)
    await addCard(page, 'observation')
    await expect(card(page).getByText('Observation', { exact: true })).toBeVisible()
    await expect(card(page).getByText(notes, { exact: true })).toBeVisible()
  })

  test('Confirm on a manually added card is gated on event type and notes', async ({ page }) => {
    await openReview(page)
    await addCard(page, 'general', '')
    await expect(confirm(page)).toBeDisabled()
    await card(page).getByRole('button', { name: 'Edit' }).click()
    await field(page).fill(notes)
    await save(page)
    await expect(confirm(page)).toBeEnabled()
    await confirm(page).click()
    await expect.poll(async () => (await storedEvents(page))[0].status).toBe('confirmed')
  })

  test('a manually added crop card follows instance resolution', async ({ page }) => {
    await openReview(page)
    await addCard(page, 'observation')
    const notice = card(page).getByRole('button', { name: /no instance for 2026.*create instance/i })
    await expect(notice).toBeVisible()
    await expect(confirm(page)).toBeDisabled()
    expect((await storedEvents(page))[0]).toMatchObject({ resolvedCropTypeId: 'tomato', resolvedInstanceId: null })
    await notice.click()
    await page.getByRole('dialog').getByLabel(/label/i).fill('North bed')
    await page.getByRole('dialog').getByLabel(/variety/i).fill('Roma')
    await page.getByRole('dialog').getByRole('button', { name: /^(create|save)( instance)?$/i }).click()
    await expect(notice).toHaveCount(0)
    await expect(confirm(page)).toBeEnabled()
    await expect.poll(async () => (await storedEvents(page))[0].resolvedInstanceId).toMatch(/\S/)
  })

  test('adding a manual card writes only to pendingExtractions and makes no network call', async ({ page }) => {
    await openReview(page, [], [tomatoInstance])
    const before = await storedTimeline(page)
    const writes = await observeReviewWrites(page)
    const requests: string[] = []
    await page.route(/^https:\/\/(api\.(openai|anthropic)\.com|[\w-]+\.open-meteo\.com)\//, route => {
      requests.push(route.request().url())
      return route.abort()
    })
    await addCard(page, 'observation')
    expect((await storedEvents(page))[0]).toMatchObject({ extracted: null, resolvedCropTypeId: 'tomato' })
    expect(await storedTimeline(page)).toEqual(before)
    expect(await writes.evaluate(stores => [...stores])).toEqual(['pendingExtractions'])
    expect(requests).toEqual([])
  })

  test('a pending manually added card disables Done until it is decided', async ({ page }) => {
    await openReview(page)
    const done = page.getByRole('button', { name: 'Done', exact: true })
    await expect(done).toBeEnabled()
    await addCard(page)
    await expect(done).toBeDisabled()
    await confirm(page).click()
    await expect(done).toBeEnabled()
  })

  test('a saved manual card is not removed when a later edit is cancelled', async ({ page }) => {
    await openReview(page)
    await addCard(page)
    const saved = await storedEvents(page)
    expect(saved).toMatchObject([{ edits: { eventType: 'general', notes } }])
    for (const action of ['Cancel', 'Escape'] as const) {
      await card(page).getByRole('button', { name: 'Edit' }).click()
      await field(page).fill('Discard this change')
      await leave(page, action)
      await expect(card(page).getByText(notes, { exact: true })).toBeVisible()
      expect(await storedEvents(page)).toEqual(saved)
    }
  })

  test('adding a manual card appends to an existing extraction without altering the other cards', async ({ page }) => {
    const original: EventReview[] = [
      reviewCard('Watered beds', 'general'),
      { ...reviewCard('Plant earlier', 'lesson'), status: 'dismissed' },
    ]
    await openReview(page, original)
    await addCard(page)
    const events = await storedEvents(page)
    expect(events).toEqual([...original, expect.objectContaining({
      id: expect.stringMatching(/\S/), extracted: null, edits: expect.objectContaining({ eventType: 'general', notes }),
    })])
    expect(new Set(events.map(event => event.id)).size).toBe(events.length)
  })

  test.describe('Edit Event scrolling', () => {
    test.use({ isMobile: false, hasTouch: true, viewport: { width: 740, height: 300 } })

    for (const action of ['Add missed event', 'Edit']) {
      test(`${action} keeps the page stationary during backdrop swipes`, async ({ page, browserName }) => {
        await openReview(page, Array.from({ length: 8 }, (_, i) => reviewCard(`Note ${i}`, 'general')))
        const root = page.locator('html')
        await root.evaluate(el => { el.style.overflowY = 'scroll' })
        const trigger = page.getByRole('button', { name: action, exact: true }).last()
        await trigger.evaluate(el => el.scrollIntoView({ block: 'center' }))
        const position = () => page.evaluate(() => window.scrollY)
        const start = await position()
        expect(start).toBeGreaterThan(200)
        await trigger.click()
        const modal = dialog(page)
        await expect(modal).toBeVisible()
        await expect(root).toHaveCSS('overflow-y', 'hidden')
        expect(await position()).toBe(start)

        // CDP delivers trusted touch input. WebKit uses wheel input at the same coordinates.
        const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null
        async function swipe(x: number, down: boolean) {
          if (cdp) {
            for (let i = 0; i <= 10; i++) {
              const y = down ? 70 + i * 16 : 230 - i * 16
              await cdp.send('Input.dispatchTouchEvent', {
                type: i === 0 ? 'touchStart' : 'touchMove', touchPoints: [{ x, y }],
              })
            }
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          } else {
            await page.mouse.move(x, 150)
            await page.mouse.wheel(0, down ? -300 : 300)
          }
          // Let the compositor apply the gesture before checking for unwanted motion.
          await page.evaluate(() => new Promise<void>(resolve =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        }

        expect((await modal.boundingBox())!.x).toBeGreaterThan(40)
        await swipe(40, true)
        await expect(modal).toBeVisible()
        expect(await position()).toBe(start)
        await swipe(370, true)
        expect(await position()).toBe(start)
        const submit = modal.getByRole('button', { name: 'Save', exact: true })
        await expect(submit).not.toBeInViewport()
        await swipe(370, false)
        await expect(submit).toBeInViewport({ ratio: 1 })
        await swipe(370, false)
        expect(await position()).toBe(start)
        await modal.getByRole('button', { name: 'Cancel', exact: true }).click()
        await expect(modal).toBeHidden()
        await expect(root).toHaveCSS('overflow-y', 'scroll')
        expect(await position()).toBe(start)
        await swipe(40, true)
        await expect.poll(position).toBeLessThan(start)
      })
    }
  })

  test('Edit Event opened for a missed event locks background touchmove while open', async ({ page }) => {
    await openReview(page)
    await add(page)
    expect(await dispatchTouchmove(page)).toBe(true)
    await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(dialog(page)).toBeHidden()
    expect(await dispatchTouchmove(page)).toBe(false)
  })
})
