import { test, expect, type Page } from '@playwright/test'
import type { CropEvent, CropInstance, CropType } from '../lib/db'
import { BASE_PATH as BASE } from '../base-path.mjs'

const createdAt = '2026-03-01T12:00:00Z'
const crop: CropType = {
  id: 'tomato', name: 'Tomato',
  lessons: ['Stake earlier', 'Mulch deeply'].map((text, i) => ({ id: String(i), text, createdAt })),
}
const plant: CropInstance = {
  id: 'red', cropTypeId: crop.id, label: 'North bed', variety: 'Roma', year: 2026, source: { type: 'seed' }, createdAt,
}
const other = { ...plant, id: 'other', label: 'South bed', variety: undefined, year: 2025 }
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

async function seedDb(page: Page, events: CropEvent[], source = plant.source, sibling: CropInstance = other) {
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
        for (const instance of [plant, other]) tx.objectStore('cropInstances').put({ ...instance, varietyKey: instance.variety ?? '' })
        for (const record of events) tx.objectStore('cropEvents').put(record)
        tx.objectStore('entryPhotos').put({
          id: 'cover', entryId: 'entry', cropTypeIds: [crop.id], entryDate: '2026-03-01',
          createdAt, data, mimeType: 'image/png',
        })
      }
    })
  }, { crop, plant: { ...plant, source }, other: sibling, events, createdAt })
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

test('same bed varieties keep independent timelines', async ({ page }) => {
  const sun = { ...plant, id: 'sun', variety: 'Sungold' }
  await seedDb(page, [growth, { ...harvest, cropInstanceId: sun.id }], plant.source, sun)
  for (const [instance, record] of [[plant, growth], [sun, harvest]] as const) {
    await page.goto(url(instance.id))
    await expect(page.getByText('2026 · North bed · ' + instance.variety, { exact: true })).toBeVisible()
    await expect(cards(page)).toHaveCount(1)
    await expect(cards(page)).toContainText(record.notes)
  }
})

test('timeline header shows colour swatch when the instance has no photo', async ({ page }) => {
  // The tagged image in seedDb belongs to no event.
  await open(page, [growth])
  await expect(title(page)).toBeVisible()
  const cover = page.getByTestId('timeline-cover')
  await expect(cover).toBeVisible()
  await expect(cover).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(cover.locator('img')).toHaveCount(0)
})

test('timeline header shows the label', async ({ page }) => {
  await open(page, [{ ...growth, photos: ['cover'] }])
  await expect(title(page)).toBeVisible()
  await expect(page.getByText('2026 · North bed · Roma', { exact: true })).toBeVisible()
  const cover = page.getByTestId('timeline-cover')
  await expect(cover.locator('img')).toBeVisible()
  await expect(cover.locator('img')).toHaveJSProperty('naturalWidth', 4)
  await page.goto(url(other.id))
  await expect(title(page)).toBeVisible()
  await expect(page.getByText('2025 · South bed', { exact: true })).toBeVisible()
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

test('shows Add planting date when no planting event exists', async ({ page }) => {
  await open(page, [harvest])
  await expect(summary(page).getByText('First harvest')).toBeVisible()
  await expect(summary(page).getByText('Last harvest')).toBeVisible()
  await expect(summary(page).getByText(/Sowed|Picked up|Transplanted/i)).toHaveCount(0)
  const action = summary(page).getByRole('button', { name: 'Add planting date' })
  await expect(action).toBeVisible()
  await expect(action).toBeEnabled()
  await expect(summary(page).locator(':scope > *').first()).toContainText('Add planting date')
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

const addPlanting = (page: Page) => page.getByRole('button', { name: /add planting date/i })
const plantingType = (page: Page) => page.getByRole('combobox', { name: /planting type/i })
const day = (page: Page) => page.getByRole('combobox', { name: /day/i })
const month = (page: Page) => page.getByRole('combobox', { name: /month/i })
const year = (page: Page) => page.getByRole('combobox', { name: /year/i })
const confirm = (page: Page) => page.getByRole('button', { name: /^confirm$/i })

async function showPicker(page: Page) {
  await expect(summary(page)).toBeVisible()
  await expect(addPlanting(page)).toBeVisible()
  await addPlanting(page).click()
  await expect(day(page)).toBeVisible()
}

async function chooseDate(page: Page, yyyy: string, monthName: string, dd: string) {
  await year(page).selectOption({ label: yyyy })
  await expect(day(page)).toBeVisible()
  await month(page).selectOption({ label: monthName })
  await expect(day(page)).toBeVisible()
  await day(page).selectOption({ label: dd })
}

async function storedEvents(page: Page) {
  return page.evaluate(() => new Promise<CropEvent[]>((resolve, reject) => {
    const request = indexedDB.open('garden-journal', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const read = db.transaction('cropEvents').objectStore('cropEvents').getAll()
      read.onerror = () => reject(read.error)
      read.onsuccess = () => resolve(read.result)
      db.close()
    }
  }))
}

async function confirmDate(page: Page, date: string) {
  await expect(confirm(page)).toBeEnabled()
  await confirm(page).click()
  await expect(cards(page)).toHaveCount(2)
  const records = await storedEvents(page)
  expect(records).toHaveLength(2)
  expect(records).toContainEqual(harvest)
  const added = records.find(record => record.id !== harvest.id)
  expect(added).toMatchObject({ date, cropInstanceId: plant.id })
  return added
}

for (const source of [{ type: 'seed' }, { type: 'nursery', name: 'Green Farm' }] as const) {
  test.describe(source.type, () => {
    test('Add planting date offers exactly two types with the source default', async ({ page }) => {
      await seedDb(page, [harvest], source)
      await page.goto(url())
      await showPicker(page)
      const selector = plantingType(page)
      const defaultType = source.type === 'seed' ? 'sown' : 'nursery_pickup'
      await expect(selector).toHaveValue(defaultType)
      await expect(selector.locator('option')).toHaveCount(2)
      await expect(selector.getByRole('option', {
        name: source.type === 'seed' ? 'Sown' : 'Nursery pickup', exact: true,
      })).toHaveAttribute('value', defaultType)
      await selector.selectOption({ label: 'Transplanted' })
      await expect(selector).toHaveValue('transplanted')
    })
  })
}

test('Add planting date writes a planting event with a null entryId', async ({ page }) => {
  await open(page, [harvest])
  await showPicker(page)
  await chooseDate(page, '2026', 'April', '17')
  await plantingType(page).selectOption('transplanted')
  const added = await confirmDate(page, '2026-04-17')
  expect(added).toMatchObject({
    entryId: null, type: 'transplanted', notes: '', linkedProblemId: null, photos: [],
  })
  const card = cards(page).filter({ hasText: 'Transplanted' })
  await expect(card).toBeVisible()
  await expect(card.locator('time')).toHaveAttribute('datetime', '2026-04-17')
  await expect(summary(page)).toContainText(/Transplanted\s*Apr 17/)
  await expect(addPlanting(page)).toHaveCount(0)
})

test('Add planting date keeps the picker open across month and year changes', async ({ page }) => {
  await open(page, [harvest])
  await showPicker(page)
  const original = await Promise.all([year(page), month(page), day(page)].map(el => el.inputValue()))
  await chooseDate(page, '2025', 'February', '28')
  await expect(confirm(page)).toBeEnabled()
  expect(await storedEvents(page)).toEqual([harvest])
  await page.getByRole('button', { name: /^(cancel|dismiss)$/i }).click()
  await expect(day(page)).toBeHidden()
  expect(await storedEvents(page)).toEqual([harvest])
  await showPicker(page)
  await expect(year(page)).toHaveValue(original[0])
  await expect(month(page)).toHaveValue(original[1])
  await expect(day(page)).toHaveValue(original[2])
  await chooseDate(page, '2024', 'February', '29')
  expect(await storedEvents(page)).toEqual([harvest])
  await confirmDate(page, '2024-02-29')
})

for (const [yyyy, start, dd, destination, expected] of [
  ['2025', 'January', '31', 'February', '2025-02-28'],
  ['2024', 'January', '31', 'February', '2024-02-29'],
  ['2024', 'February', '29', '2025', '2025-02-28'],
  ['2026', 'March', '31', 'April', '2026-04-30'],
]) {
  test.describe(`${start} ${dd} to ${expected}`, () => {
    test('Add planting date clamps an invalid day to the last valid day of the destination month', async ({ page }) => {
      await open(page, [harvest])
      await showPicker(page)
      await chooseDate(page, yyyy, start, dd)
      const control = start === 'February' ? year(page) : month(page)
      await control.selectOption({ label: destination })
      await expect(day(page)).toBeVisible()
      await expect(day(page).locator('option:checked')).toHaveText(expected.slice(-2))
      await confirmDate(page, expected)
    })
  })
}

async function expectNoPlantingAction(page: Page) {
  await expect(page.getByText(/add planting date/i)).toHaveCount(0)
  await expect(addPlanting(page)).toHaveCount(0)
  await expect(page.getByRole('link', { name: /add planting date/i })).toHaveCount(0)
}

for (const type of ['sown', 'transplanted', 'nursery_pickup'] as const) {
  test.describe(type, () => {
    test('no Add planting date when a planting event exists', async ({ page }) => {
      await open(page, [{ ...pickup, type }])
      await expect(summary(page)).toBeVisible()
      await expect(cards(page)).toHaveCount(1)
      await expectNoPlantingAction(page)
    })
  })
}

test('Add planting date controls render at >= 16px font-size', async ({ page }) => {
  await open(page, [harvest])
  await showPicker(page)
  for (const control of [day(page), month(page), year(page), plantingType(page)]) {
    await expect(control).toBeVisible()
    const size = await control.evaluate(node => parseFloat(getComputedStyle(node).fontSize))
    expect(size).toBeGreaterThanOrEqual(16)
  }
})

test('no Add planting date CTA on an empty timeline', async ({ page }) => {
  await open(page, [])
  await expect(page.getByText(empty)).toBeVisible()
  await expect(summary(page)).toHaveCount(0)
  await expectNoPlantingAction(page)
})

test('Add planting date allows retry after a failed write', async ({ page }) => {
  await open(page, [harvest])
  await showPicker(page)
  await chooseDate(page, '2026', 'April', '17')
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'cropEvents') {
        IDBObjectStore.prototype.add = add
        throw new DOMException('Write failed', 'QuotaExceededError')
      }
      return add.apply(this, args)
    }
  })
  await confirm(page).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Couldn’t save the planting date. Please try again.')
  expect(await storedEvents(page)).toEqual([harvest])
  await confirmDate(page, '2026-04-17')
})

test('Add planting date offers no retry after a failed refresh following a save', async ({ page }) => {
  await open(page, [harvest])
  await showPicker(page)
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === 'cropTypes') {
        IDBObjectStore.prototype.get = get
        throw new DOMException('Refresh failed', 'UnknownError')
      }
      return get.call(this, key)
    }
  })
  await confirm(page).click()
  await expect(page.getByRole('alert').filter({ hasText: 'timeline' })).toHaveText('Couldn’t load the timeline. Please reload.')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(addPlanting(page)).toHaveCount(0)
  expect((await storedEvents(page)).filter(event => event.entryId === null)).toHaveLength(1)
})
