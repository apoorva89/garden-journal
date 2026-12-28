import { test, expect, type Page } from '@playwright/test'
import type { CropEvent, CropInstance, CropType } from '../lib/db'
import { BASE_PATH as BASE } from '../base-path.mjs'

const createdAt = '2026-03-01T12:00:00Z'
const crop: CropType = {
  id: 'tomato', name: 'Tomato',
  lessons: ['Stake earlier', 'Mulch deeply'].map((text, i) => ({ id: String(i), text, createdAt })),
}
const plant: CropInstance = {
  id: 'red', cropTypeId: crop.id, variety: 'Roma', year: 2026, source: { type: 'seed' }, createdAt,
}
const other = { ...plant, id: 'other', variety: '', year: 2025 }
const empty = 'No events yet. Events appear after you sync and review a journal entry.'

function event(id: string, type: CropEvent['type'], date: string, notes: string): CropEvent {
  return {
    id, type, date, notes, year: Number(date.slice(0, 4)), cropInstanceId: plant.id,
    entryId: 'entry', photos: [], resolved: false, linkedProblemId: null,
    weatherC: null, weatherIcon: null,
  }
}

const pickup = event('z', 'nursery_pickup', '2026-03-10', 'Collected seedlings')
const growth = event('a', 'observation', '2026-05-02', 'First flowers')
const harvest = event('b', 'harvest', '2026-07-15', 'Six tomatoes')
const season = [harvest, growth, pickup]
const treatments = [
  event('spots', 'problem', '2026-05-01', 'Leaf spots'),
  { ...event('spray', 'treatment', '2026-05-02', 'Applied spray'), linkedProblemId: 'spots' },
  event('trim', 'treatment', '2026-05-03', 'Pruned stems'),
]

async function seedDb(page: Page, events: CropEvent[]) {
  await page.goto(`${BASE}/crops/`)
  await expect(page.getByText('No crops yet')).toBeVisible()
  await page.evaluate(({ crop, plant, other, events, createdAt }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 3
    canvas.getContext('2d')!.fillRect(0, 0, 4, 3)
    const data = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0)).buffer
    return new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('garden-journal', 1)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(['cropTypes', 'cropInstances', 'cropEvents', 'entryPhotos'], 'readwrite')
        tx.onabort = () => reject(tx.error)
        tx.oncomplete = () => { db.close(); resolve() }
        tx.objectStore('cropTypes').put(crop)
        tx.objectStore('cropTypes').put({ ...crop, id: 'pepper', name: 'Pepper' })
        for (const instance of [plant, other]) tx.objectStore('cropInstances').put(instance)
        for (const record of events) tx.objectStore('cropEvents').put(record)
        tx.objectStore('entryPhotos').put({
          id: 'cover', entryId: 'entry', cropTypeIds: [crop.id], entryDate: '2026-03-01',
          createdAt, data, mimeType: 'image/png',
        })
      }
    })
  }, { crop, plant, other, events, createdAt })
}

function url(instanceId = plant.id, cropTypeId = crop.id) {
  return `${BASE}/crline/?cropTypeId=${cropTypeId}&instanceId=${instanceId}`
}

async function open(page: Page, events: CropEvent[]) {
  await seedDb(page, events)
  await page.goto(url())
}

const cards = (page: Page) => page.getByTestId('event-card')
const summary = (page: Page) => page.getByTestId('season-summary')
const strip = (page: Page) => page.getByTestId('month-strip')
const filter = (page: Page) => page.getByTestId('event-filter')
const title = (page: Page) => page.getByRole('heading', { level: 1, name: crop.name, exact: true })
const lessons = (page: Page) => page.getByTestId('next-season')

async function expectSeason(page: Page) {
  await expect(cards(page)).toHaveCount(3)
  for (const [i, record] of [pickup, growth, harvest].entries()) {
    await expect(cards(page).nth(i).getByText(record.notes, { exact: true })).toBeVisible()
  }
}

test("lists only the instance's events, oldest to newest", async ({ page }) => {
  const foreign = event('foreign', 'observation', '2025-04-01', 'Other crop instance')
  await open(page, [...season, { ...foreign, cropInstanceId: other.id }])
  await expectSeason(page)
  await expect(page.getByText(foreign.notes)).toHaveCount(0)
})

test('header shows crop name, year and variety, and year alone when variety is empty', async ({ page }) => {
  await open(page, [])
  await expect(title(page)).toBeVisible()
  await expect(page.getByText('2026 · Roma', { exact: true })).toBeVisible()
  const cover = page.getByTestId('timeline-cover')
  await expect(cover.locator('img')).toBeVisible()
  await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 4)
  await page.goto(url(other.id))
  await expect(title(page)).toBeVisible()
  await expect(page.getByText('2025', { exact: true })).toBeVisible()
  await expect(page.getByText(/2025\s*·/)).toHaveCount(0)
  await expect(cover).toBeVisible()
  await expect(cover.locator('img')).toHaveCount(0)
  await expect(cover).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

async function expectTreatments(page: Page) {
  const linked = cards(page).filter({ hasText: 'Applied spray' })
  const unlinked = cards(page).filter({ hasText: 'Pruned stems' })
  for (const card of [linked, unlinked]) {
    await expect(card.getByText('Treatment', { exact: true })).toBeVisible()
  }
  await expect(linked.getByText('Leaf spots', { exact: true })).toBeVisible()
  await expect(unlinked.getByText('Unlinked', { exact: true })).toBeVisible()
}

test('event cards show status chip, linked problem, and notes', async ({ page }) => {
  await open(page, [
    ...treatments, { ...event('wilt', 'problem', '2026-05-04', 'Wilt'), resolved: true },
    event('blank', 'observation', '2026-05-05', ''),
  ])
  await expect(cards(page)).toHaveCount(5)
  await expect(cards(page).first().getByText('Open', { exact: true })).toBeVisible()
  await expect(cards(page).first().getByTestId('event-notes')).toHaveText('Leaf spots')
  await expect(cards(page).filter({ hasText: 'Wilt' }).getByText('Resolved')).toBeVisible()
  await expectTreatments(page)
  const muted = cards(page).getByText('Unlinked', { exact: true })
  expect(await muted.evaluate(el => getComputedStyle(el).color))
    .not.toBe(await cards(page).nth(2).getByTestId('event-notes').evaluate(el => getComputedStyle(el).color))
  await expect(cards(page).last().getByText('Observation')).toBeVisible()
  await expect(cards(page).last().getByTestId('event-notes')).toHaveCount(0)
})

async function selectType(page: Page, label: string) {
  await filter(page).selectOption({ label })
}

test('filter narrows the list to one type and back to all', async ({ page }) => {
  await open(page, season)
  await expectSeason(page)
  await selectType(page, 'Harvest')
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page).getByText(harvest.notes)).toBeVisible()
  await selectType(page, 'All')
  await expectSeason(page)
})

test('empty state hides summary, month strip, and filter but keeps header and lessons', async ({ page }) => {
  await open(page, [])
  await expect(page.getByText(empty)).toBeVisible()
  for (const region of [summary(page), strip(page), filter(page)]) await expect(region).toHaveCount(0)
  await expect(title(page)).toBeVisible()
  await expect(lessons(page).getByText('For next season')).toBeVisible()
})

test('for next season lists the crop lessons', async ({ page }) => {
  await open(page, season)
  await expect(lessons(page).getByText('For next season')).toBeVisible()
  for (const lesson of crop.lessons) await expect(lessons(page).getByText(lesson.text)).toBeVisible()
})

test('month strip spans first-to-last with a minimum of three months', async ({ page }) => {
  await seedDb(page, [...season, { ...event('solo', 'harvest', '2025-06-02', 'Solo'), cropInstanceId: other.id }])
  await page.goto(url(other.id))
  await expect(strip(page)).toBeVisible()
  const months = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi
  const names = (text: string) => (text.match(months) ?? []).map(m => m.slice(0, 3).toLowerCase())
  const short = new Set(names(await strip(page).innerText()))
  expect(short.has('jun')).toBe(true)
  expect(short.size).toBeGreaterThanOrEqual(3)
  await page.goto(url())
  await expect(strip(page)).toBeVisible()
  expect(names(await strip(page).innerText())).toEqual(['mar', 'apr', 'may', 'jun', 'jul'])
})

test('no Add planting date CTA when no planting event', async ({ page }) => {
  await open(page, [harvest])
  await expect(summary(page).getByText('First harvest')).toBeVisible()
  await expect(summary(page).getByText('Last harvest')).toBeVisible()
  await expect(summary(page).getByText(/Sowed|Picked up|Transplanted|Add planting date/i)).toHaveCount(0)
  await expect(summary(page).locator('button, a, [role=button], [role=link], [aria-label="Add planting date"]')).toHaveCount(0)
})

test('linked and unlinked treatments both appear', async ({ page }) => {
  await open(page, treatments)
  await expectTreatments(page)
})

test('opening an instance from the Crop Type screen shows its events oldest to newest', async ({ page }) => {
  await seedDb(page, season)
  await page.goto(`${BASE}/crops/detail/?id=tomato`)
  await page.getByRole('link').filter({ hasText: '2026' }).click()
  await expect(page).toHaveURL(url())
  await expectSeason(page)
})

test('redirects to /crops when either record is missing', async ({ page }) => {
  await seedDb(page, season)
  for (const path of [url('missing'), url(plant.id, 'missing')]) {
    await page.goto(path)
    await expect.soft(page).toHaveURL(`${BASE}/crops/`)
  }
})

test('filtering to a type with no matching events shows a filtered-empty message and keeps the summary', async ({ page }) => {
  await open(page, season)
  await expectSeason(page)
  await selectType(page, 'Problem')
  const message = page.getByTestId('filtered-empty')
  await expect(message).toBeVisible()
  await expect(message).toHaveText(/\S/)
  await expect(page.getByText(/No events yet/i)).toHaveCount(0)
  await expect(cards(page)).toHaveCount(0)
  for (const region of [title(page), summary(page), strip(page), filter(page), lessons(page)]) {
    await expect(region).toBeVisible()
  }
  await selectType(page, 'All')
  await expect(message).toHaveCount(0)
  await expectSeason(page)
})

test('a missing linked problem is distinct from an unlinked treatment', async ({ page }) => {
  await open(page, [treatments[1]])
  await expect(cards(page)).toContainText('Problem unavailable')
})

test('controlled: missing params redirect to /crops under service-worker control', async ({ page }) => {
  test.skip(!process.env.CI, 'Service worker only registers in production builds')
  await seedDb(page, season)
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15_000 })
  for (const path of [url('missing'), url(plant.id, 'missing')]) {
    await page.goto(path)
    await expect(page).toHaveURL(`${BASE}/crops/`)
  }
})

test('controlled: valid timeline URL loads the timeline under service-worker control', async ({ page }) => {
  test.skip(!process.env.CI, 'Service worker only registers in production builds')
  await seedDb(page, season)
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15_000 })
  await page.goto(url())
  await expect(page.getByTestId('season-summary')).toBeVisible()
})

test('a linked problem without notes still shows a link', async ({ page }) => {
  await open(page, [{ ...treatments[0], notes: '' }, treatments[1]])
  await expect(cards(page).filter({ hasText: 'Applied spray' })).toContainText('Problem · No notes')
})

test('redirects when the stored instance belongs to a different crop', async ({ page }) => {
  await seedDb(page, season)
  await page.goto(url(plant.id, 'pepper'))
  await expect(page).toHaveURL(`${BASE}/crops/`)
})

test('a failed crop read shows the timeline reload alert', async ({ page }) => {
  await seedDb(page, season)
  // Patch only this test page after seeding. idb turns the synchronous throw
  // into a rejected read, while other stores still use the native method.
  await page.addInitScript(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === 'cropTypes') throw new DOMException('Crop read failed', 'UnknownError')
      return get.call(this, key)
    }
  })
  await page.goto(url())
  await expect(page.getByRole('alert').filter({ hasText: 'timeline' })).toHaveText('Couldn’t load the timeline. Please reload.')
})

test('event filter excludes crop-level lessons', async ({ page }) => {
  await open(page, season)
  await expect(filter(page).locator('option')).toHaveText([
    'All', 'Observation', 'Problem', 'Treatment', 'Nursery pickup', 'Sown', 'Transplanted', 'Harvest',
  ])
})

test('timeline announces when the crop has loaded', async ({ page }) => {
  await open(page, season)
  await expect(title(page)).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: crop.name })).toHaveText(`${crop.name} timeline loaded`)
})
