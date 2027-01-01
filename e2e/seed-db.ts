import { type Page } from '@playwright/test'

export const DB_NAME = 'garden-journal'
export const DB_VERSION = 1

export interface SeedCropOptions {
  cropTypeId: string
  cropTypeName: string
  instanceId: string
  label: string
  variety?: string
  year?: number
  source?: { type: 'seed' } | { type: 'nursery'; name: string }
}

export async function seedCrop(page: Page, opts: SeedCropOptions) {
  const year = opts.year ?? new Date().getFullYear()
  const source = opts.source ?? { type: 'seed' }
  await page.evaluate(
    (o) => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(o.dbName, o.dbVersion)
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
    { ...opts, year, source, dbName: DB_NAME, dbVersion: DB_VERSION },
  )
}

export async function seedEntry(
  page: Page,
  entry: { id: string; date: string; text: string; nextSeasonNote?: string },
) {
  await page.evaluate(
    (e) => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(e.dbName, e.dbVersion)
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('journalEntries', 'readwrite')
        tx.objectStore('journalEntries').put({
          id: e.id,
          date: e.date,
          yearMonth: e.date.slice(0, 7),
          text: e.text,
          nextSeasonNote: e.nextSeasonNote ?? '',
          weatherC: null,
          weatherIcon: null,
          photoIds: [],
          needsSync: 1,
          createdAt: e.date + 'T10:00:00Z',
          updatedAt: e.date + 'T10:00:00Z',
        })
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => { db.close(); reject(tx.error) }
      }
    }),
    { ...entry, dbName: DB_NAME, dbVersion: DB_VERSION },
  )
}
