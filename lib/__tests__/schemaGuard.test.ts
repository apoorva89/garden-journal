import { describe, it, expect } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { openDB, unwrap } from 'idb'
import { openGardenDB, isSchemaValid, SCHEMA } from '../db'
import type { GardenDB } from '../db'

describe('isSchemaValid', () => {
  it('cropInstances has a unique compound by-cropType-label-variety-year index', async () => {
    const db = await openGardenDB(new IDBFactory())
    const store = unwrap(db).transaction('cropInstances').objectStore('cropInstances')
    expect(store.indexNames.contains('by-cropType-label-variety-year')).toBe(true)
    const index = store.index('by-cropType-label-variety-year')
    expect(index.keyPath).toEqual(['cropTypeId', 'label', 'varietyKey', 'year'])
    expect(index.unique).toBe(true)
    expect(isSchemaValid(db)).toBe(true)
  })

  it('returns true for a fresh DB created from SCHEMA', async () => {
    const db = await openGardenDB(new IDBFactory())
    expect(isSchemaValid(db)).toBe(true)
  })

  it('returns false when a store is missing', async () => {
    // Create a DB that is missing all but one store
    const idb = new IDBFactory()
    ;(globalThis as Record<string, unknown>).indexedDB = idb
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = await openDB<any>('test-missing-store', 1, {
      upgrade(database) {
        database.createObjectStore('cropTypes', { keyPath: 'id' })
        // All other SCHEMA stores intentionally absent
      },
    })
    expect(isSchemaValid(db as unknown as GardenDB)).toBe(false)
  })

  it('returns false when an index is missing', async () => {
    // Create all stores from SCHEMA but omit all indexes on cropInstances
    const idb = new IDBFactory()
    ;(globalThis as Record<string, unknown>).indexedDB = idb
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = await openDB<any>('test-missing-index', 1, {
      upgrade(database) {
        for (const [storeName, spec] of Object.entries(SCHEMA)) {
          const store = database.createObjectStore(storeName, spec.options)
          if (storeName === 'cropInstances') continue // skip its indexes
          for (const [indexName, { keyPath, options }] of Object.entries(spec.indexes ?? {})) {
            store.createIndex(indexName, keyPath, options)
          }
        }
      },
    })
    expect(isSchemaValid(db as unknown as GardenDB)).toBe(false)
  })

  it('creates the reviewOutcomes store on a fresh DB', async () => {
    const db = await openGardenDB(new IDBFactory())
    expect(unwrap(db).objectStoreNames.contains('reviewOutcomes')).toBe(true)
  })

  it('creates a single-field cropEvents by-entryId index on a fresh DB', async () => {
    const db = await openGardenDB(new IDBFactory())
    const store = unwrap(db).transaction('cropEvents').objectStore('cropEvents')
    expect(store.indexNames.contains('by-entryId')).toBe(true)
    expect(store.index('by-entryId').keyPath).toBe('entryId')
  })

  it('returns false when the check throws', () => {
    expect(isSchemaValid(null as unknown as GardenDB)).toBe(false)
  })
})

it('new schema drops entryPhotos by-cropTypeId, adds cropEvents by-cropTypeId read index, and passes isSchemaValid', async () => {
  const db = await openGardenDB(new IDBFactory())
  const tx = unwrap(db).transaction(['entryPhotos', 'cropEvents'])
  expect(isSchemaValid(db)).toBe(true)
  expect.soft(tx.objectStore('entryPhotos').indexNames.contains('by-cropTypeId')).toBe(false)
  const events = tx.objectStore('cropEvents')
  expect(events.indexNames.contains('by-cropTypeId')).toBe(true)
  const index = events.index('by-cropTypeId')
  expect(index.keyPath).toBe('cropTypeId')
  expect(index.multiEntry).toBe(false)
  expect(index.unique).toBe(false)
})
