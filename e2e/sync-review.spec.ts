import { expect, test, type Page } from '@playwright/test'
import { BASE_PATH } from '../base-path.mjs'
import type { CropEvent, CropInstance, PendingExtraction } from '../lib/db'

const roma: CropInstance = {
  id: 'roma', cropTypeId: 'tomato', label: 'North bed', variety: 'Roma', year: 2026,
  source: { type: 'seed' }, createdAt: '2026-04-01T12:00:00Z',
}
const cherry: CropInstance = {
  ...roma, id: 'cherry', label: 'South bed', variety: 'Cherry', source: { type: 'nursery', name: 'Green Nursery' },
  createdAt: '2026-05-01T12:00:00Z',
}
const card = (page: Page) => page.getByRole('article')
const confirm = (page: Page) => card(page).getByRole('button', { name: 'Confirm', exact: true })
const picker = (page: Page) => card(page).getByRole('button', { name: /instance/i })
const dialog = (page: Page) => page.getByRole('dialog')

async function openReview(page: Page, instances = [roma, cherry], staleType?: 'general' | 'lesson') {
  await page.goto(`${BASE_PATH}/journal/`)
  const date = '2026-06-01'
  const pending: PendingExtraction = {
    entryId: 'entry', createdAt: date + 'T12:00:00Z', usage: null,
    events: [{
      id: 'card', status: 'pending', resolvedCropTypeId: 'tomato', resolvedInstanceId: staleType ? roma.id : null,
      resolvedDate: date, resolvedLinkedProblemId: null,
      extracted: {
        eventType: staleType ?? 'sown', matchedRosterName: 'Tomato', notes: 'Tomatoes in bed one',
        eventDate: null, linkedProblemRef: null, nurseryName: null, variety: null,
      },
    }],
  }
  await page.evaluate(({ instances, date, pending }) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('garden-journal', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction(['journalEntries', 'cropTypes', 'cropInstances', 'pendingExtractions'], 'readwrite')
      tx.objectStore('journalEntries').put({
        id: pending.entryId, date, yearMonth: date.slice(0, 7), text: 'Garden review',
        nextSeasonNote: '', photoIds: [], weatherC: null, weatherIcon: null, needsSync: 1,
        createdAt: pending.createdAt, updatedAt: pending.createdAt,
      })
      tx.objectStore('cropTypes').put({ id: 'tomato', name: 'Tomato', lessons: [] })
      for (const instance of instances) tx.objectStore('cropInstances').put({ ...instance, varietyKey: instance.variety ?? '' })
      tx.objectStore('pendingExtractions').put(pending)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  }), { instances, date, pending })
  await page.goto(`${BASE_PATH}/journal/sync/?id=entry`)
  await expect(confirm(page)).toBeVisible()
}

async function stored(page: Page) {
  return page.evaluate(() => new Promise<{
    pending?: PendingExtraction, instances: CropInstance[], events: CropEvent[]
  }>((resolve, reject) => {
    const req = indexedDB.open('garden-journal', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction(['pendingExtractions', 'cropInstances', 'cropEvents'])
      const pending = tx.objectStore('pendingExtractions').get('entry')
      const instances = tx.objectStore('cropInstances').getAll()
      const events = tx.objectStore('cropEvents').getAll()
      tx.oncomplete = () => resolve({ pending: pending.result, instances: instances.result, events: events.result })
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  }))
}

async function resolution(page: Page, id: string | null) {
  if (id === null) await expect(confirm(page)).toBeDisabled()
  else await expect(confirm(page)).toBeEnabled()
  await expect.poll(async () => (await stored(page)).pending?.events[0].resolvedInstanceId).toBe(id)
}

async function openPicker(page: Page) {
  await expect(picker(page)).toBeVisible()
  await picker(page).click()
  await expect(dialog(page).getByRole('button', { name: 'Create new instance' })).toBeVisible()
}

async function choose(page: Page, instance: CropInstance) {
  await dialog(page).getByRole('button', { name: new RegExp(instance.label) }).click()
  await resolution(page, instance.id)
}

async function create(page: Page, source: 'Seed' | 'Nursery' = 'Seed') {
  const form = dialog(page).filter({ hasText: 'Create instance' })
  await form.getByLabel(/label/i).fill('West bed')
  await form.getByLabel(/variety/i).fill('Sungold')
  await form.getByRole('button', { name: source, exact: true }).click()
  if (source === 'Nursery') await form.getByLabel(/nursery name/i).fill('Hill Farm')
  await form.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(form).toBeHidden()
  const created = (await stored(page)).instances.filter(i => i.variety === 'Sungold')
  expect(created).toHaveLength(1)
  expect(created[0]).toMatchObject({ cropTypeId: 'tomato', year: 2026, source: { type: source.toLowerCase() } })
  await resolution(page, created[0].id)
  return created[0].id
}

async function createFromPicker(page: Page, source: 'Seed' | 'Nursery' = 'Seed') {
  await openPicker(page)
  await dialog(page).getByRole('button', { name: 'Create new instance' }).click()
  return create(page, source)
}

test('single instance auto-selects with no picker', async ({ page }) => {
  await openReview(page, [roma])
  await resolution(page, roma.id)
  await expect(picker(page)).toHaveCount(0)
  await expect(card(page).getByRole('combobox')).toHaveCount(0)
})

test('multiple instances show a picker that gates Confirm until one is chosen', async ({ page }) => {
  await openReview(page)
  await resolution(page, null)
  await openPicker(page)
  for (const instance of [roma, cherry]) {
    const option = dialog(page).getByRole('button', { name: new RegExp(instance.label) })
    await expect(option).toContainText(instance.label)
    await expect(option).toContainText('2026')
    await expect(option).toContainText(new RegExp(instance.source.type, 'i'))
  }
  await choose(page, cherry)
})

test('create new instance from the multi-instance picker', async ({ page }) => {
  await openReview(page)
  await createFromPicker(page)
})

test.describe('instance selection never changes or warns about the event type', () => {
  const combos: Array<['sown' | 'nursery_pickup' | 'transplanted', 'Seed' | 'Nursery']> = [
    ['sown', 'Seed'],
    ['nursery_pickup', 'Nursery'],
  ]
  for (const [type, source] of combos) {
    test(`${type} with ${source}`, async ({ page }) => {
      await openReview(page)
      if (type !== 'sown') {
        await card(page).getByRole('button', { name: 'Edit' }).click()
        await dialog(page).getByLabel(/event type/i).selectOption(type)
        await dialog(page).getByRole('button', { name: 'Save', exact: true }).click()
        await expect(dialog(page)).toBeHidden()
      }

      async function unchanged() {
        const review = (await stored(page)).pending?.events[0]
        expect(review?.edits?.eventType ?? review?.extracted?.eventType).toBe(type)
        await expect(card(page).getByText(type.replace('_', ' '), { exact: false })).toBeVisible()
        await expect(card(page).getByRole('alert')).toHaveCount(0)
        await expect(page.getByText(/suggest|recommend|mismatch|instead|did you mean|warning|change (the )?(event )?type/i)).toHaveCount(0)
      }

      await unchanged()
      for (const instance of source === 'Seed' ? [roma, cherry] : [cherry, roma]) {
        await openPicker(page)
        await choose(page, instance)
        await unchanged()
      }
      const id = await createFromPicker(page, source)
      await unchanged()
      await confirm(page).click()
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await expect.poll(async () => (await stored(page)).events).toEqual([
        expect.objectContaining({ type, cropInstanceId: id, entryId: 'entry' }),
      ])
    })
  }
})

test('zero instances show the single quick-create gate, not the picker', async ({ page }) => {
  await openReview(page, [{ ...roma, year: 2025 }])
  await resolution(page, null)
  await expect(picker(page)).toHaveCount(1)
  await expect(card(page).getByText('Create new instance')).toHaveCount(0)
  await card(page).getByRole('button', { name: /Create instance/i }).click()
  await create(page)
})

test('single resolved instance shows its label and year on the card', async ({ page }) => {
  await openReview(page, [roma])
  await resolution(page, roma.id)
  await expect(card(page)).toContainText(/North bed · Roma · 2026/)
  await expect(picker(page)).toHaveCount(0)
  await expect(card(page).getByRole('combobox')).toHaveCount(0)
})

test('multi-instance picker selection persists across a reload', async ({ page }) => {
  await openReview(page)
  await openPicker(page)
  await choose(page, cherry)
  await page.reload()
  await resolution(page, cherry.id)
})

test('dismissing the multi-instance picker without selecting leaves the card unresolved and Confirm blocked', async ({ page }) => {
  await openReview(page)
  await openPicker(page)
  await dialog(page).getByRole('button', { name: /cancel|dismiss|close/i }).click()
  await expect(dialog(page)).toBeHidden()
  await resolution(page, null)
  expect((await stored(page)).instances).toHaveLength(2)
  await openPicker(page)
})

test('instance created from the multi-instance picker persists across a reload', async ({ page }) => {
  await openReview(page)
  const id = await createFromPicker(page)
  await page.reload()
  await resolution(page, id)
})

test('switching from one instance to another leaves the later one resolved across a reload', async ({ page }) => {
  await openReview(page)
  await openPicker(page)
  await choose(page, roma)
  await openPicker(page)
  await choose(page, cherry)
  await page.reload()
  await resolution(page, cherry.id)
})

test('general and lesson events with a stale instance ID skip instance reads', async ({ page }) => {
  await page.addInitScript(() => {
    const original = IDBIndex.prototype.getAll
    IDBIndex.prototype.getAll = function (...args) {
      if (this.objectStore.name === 'cropInstances') performance.mark('instance-read')
      return original.apply(this, args)
    }
  })
  for (const type of ['general', 'lesson'] as const) {
    await openReview(page, [roma, cherry], type)
    expect(await page.evaluate(() => performance.getEntriesByName('instance-read').length)).toBe(0)
    await expect(picker(page)).toHaveCount(0)
    await page.evaluate(() => performance.clearMarks('instance-read'))
  }
})

test('review card shows the resolved date in the header', async ({ page }) => {
  await openReview(page, [roma])
  const dateEl = card(page).getByRole('time')
  await expect(dateEl).toBeVisible()
  await expect(dateEl).toHaveAttribute('dateTime', '2026-06-01')
  await expect(dateEl).toContainText(/Jun/)
})

test('failed picker save leaves Confirm blocked and allows retry', async ({ page }) => {
  await openReview(page)
  await openPicker(page)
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
  await dialog(page).getByRole('button', { name: /South bed/ }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Could not save the card. Try again.' })).toBeVisible()
  await resolution(page, null)
  await openPicker(page)
  await choose(page, cherry)
})

test('quick-create duplicate label keeps the card unresolved and the modal open', async ({ page }) => {
  await openReview(page)
  await resolution(page, null)
  await openPicker(page)
  await dialog(page).getByRole('button', { name: 'Create new instance' }).click()
  const form = dialog(page).filter({ hasText: 'Create instance' })
  const label = form.getByLabel(/label/i)
  await expect(label).toBeVisible()
  await label.fill(roma.label)
  await form.getByLabel(/variety/i).fill(' Roma ')
  await form.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(form.getByText("You already have a Tomato labeled 'North bed' (Roma) for 2026")).toBeVisible()
  await expect(form).toBeVisible()
  await expect(label).toHaveValue(roma.label)
  await resolution(page, null)
  expect((await stored(page)).instances).toHaveLength(2)
})

test('review card and picker show the instance label', async ({ page }) => {
  await openReview(page, [roma, { ...roma, id: 'sun', variety: 'Sungold' }, { ...roma, id: 'plain', variety: undefined }])
  for (const [id, text] of [['roma', 'North bed · Roma'], ['sun', 'North bed · Sungold'], ['plain', 'North bed']]) {
    await openPicker(page)
    await dialog(page).getByRole('button', { name: text + ' · 2026 · Seed', exact: true }).click()
    await resolution(page, id)
    await expect(card(page).getByText(text + ' · 2026', { exact: true })).toBeVisible()
  }
})
