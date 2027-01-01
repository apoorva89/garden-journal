import { openDB, unwrap } from 'idb'
import type { IDBPDatabase, DBSchema } from 'idb'
import { nanoid } from 'nanoid'
import type { ExtractedEvent } from './ai/extractionSpec'
import { effectiveEvent, reviewOutcomeValue } from './review/cardState'

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface Lesson {
  id: string
  text: string
  createdAt: string
}

export interface CropType {
  id: string
  name: string
  lessons: Lesson[]
}

export interface CropInstance {
  id: string
  cropTypeId: string
  label: string
  variety?: string
  year: number
  source: { type: 'nursery'; name: string } | { type: 'seed' }
  createdAt: string
}

export interface EntryPhoto {
  id: string
  entryId: string
  data: Blob
  createdAt: string
  entryDate?: string
}

// Stored in IDB as ArrayBuffer (Blob IDB storage is unreliable in WebKit)
interface StoredEntryPhoto {
  id: string
  entryId: string
  data: ArrayBuffer
  mimeType: string
  createdAt: string
  entryDate?: string
}

async function toStored(photo: EntryPhoto): Promise<StoredEntryPhoto> {
  const { id, entryId, createdAt, entryDate, data } = photo
  return { id, entryId, createdAt, entryDate, data: await data.arrayBuffer(), mimeType: data.type || 'image/jpeg' }
}

function fromStored({ data, mimeType, id, entryId, createdAt, entryDate }: StoredEntryPhoto): EntryPhoto {
  return { id, entryId, createdAt, entryDate, data: new Blob([data], { type: mimeType }) }
}

export interface JournalEntry {
  id: string
  date: string
  yearMonth: string
  text: string
  nextSeasonNote: string
  weatherC: number | null
  weatherIcon: string | null
  photoIds: string[]
  /** Present (value 1) = awaiting sync; absent = synced. Sparse index lets IDB skip synced entries entirely. */
  needsSync?: 1
  createdAt: string
  updatedAt: string
  /** Set in the Done transaction (8e-5). Part of the D-097 needsSync clearing rule. */
  extractionReviewedAt?: string
}

export interface CropEvent {
  id: string
  entryId: string | null
  cropInstanceId: string
  readonly cropTypeId?: string
  date: string
  year: number
  type: 'observation' | 'problem' | 'treatment' | 'nursery_pickup' | 'sown' | 'transplanted' | 'harvest' | 'lesson' | 'photo'
  notes: string
  linkedProblemId: string | null
  photos: string[]
  weatherC: number | null
  weatherIcon: string | null
  /** Meaningful only for type: 'problem'. Defaults false; set true only by explicit user confirmation. */
  resolved: boolean
}

export interface CareTask {
  id: string
  cropInstanceId: string
  name: string
  schedule: string
  product: string
  dosage: string
}

export type CardStatus = 'pending' | 'confirmed' | 'dismissed'

export interface EventReview {
  id: string
  status: CardStatus
  extracted: ExtractedEvent | null
  resolvedCropTypeId: string | null
  resolvedInstanceId: string | null
  resolvedLinkedProblemId: string | null
  resolvedDate: string
  edits?: Partial<ExtractedEvent>
}

export type ReviewOutcomeValue = 'confirmed_as_is' | 'confirmed_after_edit' | 'dismissed' | 'added_manually'

export interface ReviewOutcome {
  id: string
  entryId: string
  outcome: ReviewOutcomeValue
  extracted: ExtractedEvent | null
  edits?: Partial<ExtractedEvent>
}

export interface ApiUsageLog {
  id: string
  entryId: string
  date: string
  provider: string
  model: string
  inputTokens: number
  outputTokens: number
  rawUsage: Record<string, number>
}

export interface PendingExtraction {
  entryId: string
  events: EventReview[]
  usage: { inputTokens: number; outputTokens: number } | null
  createdAt: string
  acknowledged?: boolean
}

export interface GeneralNote {
  id: string
  entryId: string
  date: string
  text: string
  isLesson?: boolean
}

export interface Settings {
  locationName: string
  lastFrostDate: string | null
  latitude: number | null
  longitude: number | null
  aiProvider: string
  aiModel: string
  apiKeys: Record<string, string | undefined>
}

// ── DB Schema (internal) ──────────────────────────────────────────────────────

interface GardenDBSchema extends DBSchema {
  cropTypes: {
    key: string
    value: CropType
  }
  cropInstances: {
    key: string
    value: CropInstance & { varietyKey: string }
    indexes: { 'by-cropTypeId': string; 'by-cropType-label-variety-year': [string, string, string, number] }
  }
  journalEntries: {
    key: string
    value: JournalEntry
    indexes: { 'by-yearMonth': string; 'by-needsSync': number }
  }
  entryPhotos: {
    key: string
    value: StoredEntryPhoto
    indexes: { 'by-entryId': string }
  }
  cropEvents: {
    key: string
    value: CropEvent
    indexes: { 'by-cropInstanceId': string; 'by-cropTypeId': string; 'by-type': string; 'by-entryId': string }
  }
  careTasks: {
    key: string
    value: CareTask
    indexes: { 'by-cropInstanceId': string }
  }
  settings: {
    key: string
    value: Settings
  }
  apiUsageLogs: {
    key: string
    value: ApiUsageLog
    indexes: { 'by-entryId': string }
  }
  pendingExtractions: {
    key: string
    value: PendingExtraction
  }
  reviewOutcomes: {
    key: string
    value: ReviewOutcome
  }
  generalNotes: {
    key: string
    value: GeneralNote
    indexes: { 'by-entryId': string }
  }
}

export type GardenDB = IDBPDatabase<GardenDBSchema>

// ── Schema definition ─────────────────────────────────────────────────────────
// Single source of truth for stores and indexes. upgrade() loops over this,
// and isSchemaValid() checks against it — adding a store is one edit.

interface IndexSpec { keyPath: string | string[]; options?: IDBIndexParameters }
interface StoreSpec { options?: IDBObjectStoreParameters; indexes?: Record<string, IndexSpec> }

export const SCHEMA: Record<string, StoreSpec> = {
  cropTypes: { options: { keyPath: 'id' } },
  cropInstances: {
    options: { keyPath: 'id' },
    indexes: {
      'by-cropTypeId': { keyPath: 'cropTypeId' },
      'by-cropType-label-variety-year': { keyPath: ['cropTypeId', 'label', 'varietyKey', 'year'], options: { unique: true } },
    },
  },
  journalEntries: {
    options: { keyPath: 'id' },
    indexes: {
      'by-yearMonth': { keyPath: 'yearMonth' },
      'by-needsSync': { keyPath: 'needsSync' },
    },
  },
  entryPhotos: {
    options: { keyPath: 'id' },
    indexes: {
      'by-entryId': { keyPath: 'entryId' },
    },
  },
  cropEvents: {
    options: { keyPath: 'id' },
    indexes: {
      'by-cropInstanceId': { keyPath: 'cropInstanceId' },
      'by-cropTypeId': { keyPath: 'cropTypeId' },
      'by-type': { keyPath: 'type' },
      'by-entryId': { keyPath: 'entryId' },
    },
  },
  careTasks: {
    options: { keyPath: 'id' },
    indexes: { 'by-cropInstanceId': { keyPath: 'cropInstanceId' } },
  },
  settings: {},
  apiUsageLogs: {
    options: { keyPath: 'id' },
    indexes: { 'by-entryId': { keyPath: 'entryId' } },
  },
  pendingExtractions: { options: { keyPath: 'entryId' } },
  reviewOutcomes: { options: { keyPath: 'id' } },
  generalNotes: {
    options: { keyPath: 'id' },
    indexes: { 'by-entryId': { keyPath: 'entryId' } },
  },
}

export function isSchemaValid(database: GardenDB): boolean {
  try {
    const raw = unwrap(database)
    for (const [storeName, spec] of Object.entries(SCHEMA)) {
      if (!raw.objectStoreNames.contains(storeName)) return false
      const indexNames = Object.keys(spec.indexes ?? {})
      if (indexNames.length > 0) {
        const tx = raw.transaction(storeName)
        const store = tx.objectStore(storeName)
        for (const name of indexNames) {
          if (!store.indexNames.contains(name)) return false
        }
      }
    }
    return true
  } catch {
    return false
  }
}

// ── Open / Singleton ──────────────────────────────────────────────────────────

export async function openGardenDB(idbFactory?: IDBFactory): Promise<GardenDB> {
  if (idbFactory) {
    // Allow tests to inject a fresh fake-indexeddb IDBFactory.
    // idb's openDB reads the global indexedDB, so we swap it here.
    ;(globalThis as Record<string, unknown>)['indexedDB'] = idbFactory
  }

  return openDB<GardenDBSchema>('garden-journal', 1, {
    upgrade(database) {
      for (const [storeName, spec] of Object.entries(SCHEMA)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const store = (database as IDBPDatabase<any>).createObjectStore(storeName, spec.options)
        for (const [indexName, { keyPath, options }] of Object.entries(spec.indexes ?? {})) {
          store.createIndex(indexName, keyPath, options)
        }
      }
    },
  })
}

export const db: Promise<GardenDB> =
  typeof indexedDB !== 'undefined'
    ? openGardenDB()
    : Promise.reject(new Error('IndexedDB is not available in this environment'))

db.catch(() => {})

async function resolveDb(database?: GardenDB): Promise<GardenDB> {
  return database ?? db
}

// ── CropType CRUD ─────────────────────────────────────────────────────────────

export async function getAllCropTypes(database?: GardenDB): Promise<CropType[]> {
  return (await resolveDb(database)).getAll('cropTypes')
}

export async function getCropTypeById(id: string, database?: GardenDB): Promise<CropType | undefined> {
  return (await resolveDb(database)).get('cropTypes', id)
}

export async function createCropType(data: Omit<CropType, 'id'>, database?: GardenDB): Promise<CropType> {
  const d = await resolveDb(database)
  const record: CropType = { ...data, id: nanoid() }
  await d.add('cropTypes', record)
  return record
}

export async function updateCropType(cropType: CropType, database?: GardenDB): Promise<CropType> {
  await (await resolveDb(database)).put('cropTypes', cropType)
  return cropType
}

export async function deleteCropType(id: string, database?: GardenDB): Promise<CropType | undefined> {
  const d = await resolveDb(database)
  const record = await d.get('cropTypes', id)
  await d.delete('cropTypes', id)
  return record
}

// ── CropInstance CRUD ─────────────────────────────────────────────────────────

export async function getAllCropInstances(database?: GardenDB): Promise<CropInstance[]> {
  return (await resolveDb(database)).getAll('cropInstances')
}

export async function getCropTypeIdsForInstances(
  instanceIds: readonly string[],
  database?: GardenDB,
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (!instanceIds.length) return result

  const requested = new Set(instanceIds)
  for (const instance of await getAllCropInstances(database)) {
    if (requested.has(instance.id)) result.set(instance.id, instance.cropTypeId)
  }
  return result
}

export async function getCropInstanceById(id: string, database?: GardenDB): Promise<CropInstance | undefined> {
  return (await resolveDb(database)).get('cropInstances', id)
}

function instanceRecord({ variety, ...instance }: CropInstance) {
  const label = instance.label.trim()
  if (!label) throw new Error('Label is required')
  // IndexedDB skips compound keys with a missing component.
  const varietyKey = variety?.trim() ?? ''
  return { ...instance, label, varietyKey, ...(varietyKey && { variety: varietyKey }) }
}

export async function createCropInstance(data: Omit<CropInstance, 'id'>, database?: GardenDB): Promise<CropInstance> {
  const record = instanceRecord({ ...data, id: nanoid() })
  await (await resolveDb(database)).add('cropInstances', record)
  return record
}

export async function updateCropInstance(cropInstance: CropInstance, database?: GardenDB): Promise<CropInstance> {
  const record = instanceRecord(cropInstance)
  await (await resolveDb(database)).put('cropInstances', record)
  return record
}

export async function deleteCropInstance(id: string, database?: GardenDB): Promise<CropInstance | undefined> {
  const d = await resolveDb(database)
  const record = await d.get('cropInstances', id)
  await d.delete('cropInstances', id)
  return record
}

// ── JournalEntry CRUD ─────────────────────────────────────────────────────────

export async function getAllJournalEntries(database?: GardenDB): Promise<JournalEntry[]> {
  return (await resolveDb(database)).getAll('journalEntries')
}

export async function getJournalEntryById(id: string, database?: GardenDB): Promise<JournalEntry | undefined> {
  return (await resolveDb(database)).get('journalEntries', id)
}

export async function createJournalEntry(
  data: Omit<JournalEntry, 'id' | 'yearMonth' | 'needsSync' | 'updatedAt'>,
  database?: GardenDB,
): Promise<JournalEntry> {
  const d = await resolveDb(database)
  const record: JournalEntry = { ...data, id: nanoid(), yearMonth: data.date.slice(0, 7), needsSync: 1, updatedAt: new Date().toISOString() }
  await d.add('journalEntries', record)
  return record
}

export async function updateJournalEntry(entry: JournalEntry, database?: GardenDB): Promise<JournalEntry> {
  const updated = { ...entry, updatedAt: new Date().toISOString() }
  await (await resolveDb(database)).put('journalEntries', updated)
  return updated
}

export async function deleteJournalEntry(id: string, database?: GardenDB): Promise<JournalEntry | undefined> {
  const d = await resolveDb(database)
  const record = await d.get('journalEntries', id)
  await d.delete('journalEntries', id)
  return record
}

// ── EntryPhoto CRUD ───────────────────────────────────────────────────────────

export async function createEntryPhoto(data: Omit<EntryPhoto, 'id'>, database?: GardenDB): Promise<EntryPhoto> {
  const d = await resolveDb(database)
  const record = await toStored({ ...data, id: nanoid() })
  await d.add('entryPhotos', record)
  return fromStored(record)
}

export async function getEntryPhotosByEntry(entryId: string, database?: GardenDB): Promise<EntryPhoto[]> {
  const records = await (await resolveDb(database)).getAllFromIndex('entryPhotos', 'by-entryId', entryId)
  return records.map(fromStored)
}

export async function updateEntryPhoto(photo: EntryPhoto, database?: GardenDB): Promise<EntryPhoto> {
  await (await resolveDb(database)).put('entryPhotos', await toStored(photo) as StoredEntryPhoto)
  return photo
}

export async function deleteEntryPhoto(id: string, database?: GardenDB): Promise<EntryPhoto | undefined> {
  const d = await resolveDb(database)
  const stored = await d.get('entryPhotos', id)
  await d.delete('entryPhotos', id)
  return stored ? fromStored(stored) : undefined
}

// ── CropEvent CRUD ────────────────────────────────────────────────────────────

export async function getAllCropEvents(database?: GardenDB): Promise<CropEvent[]> {
  return (await resolveDb(database)).getAll('cropEvents')
}

export async function getCropEventById(id: string, database?: GardenDB): Promise<CropEvent | undefined> {
  return (await resolveDb(database)).get('cropEvents', id)
}

export async function getCropEventsByEntryId(entryId: string, database?: GardenDB): Promise<CropEvent[]> {
  return (await resolveDb(database)).getAllFromIndex('cropEvents', 'by-entryId', entryId)
}

export async function createCropEvent(data: Omit<CropEvent, 'id' | 'year' | 'resolved' | 'cropTypeId'>, database?: GardenDB): Promise<CropEvent> {
  const d = await resolveDb(database)
  const instance = await d.get('cropInstances', data.cropInstanceId)
  const record: CropEvent = { ...data, cropTypeId: instance?.cropTypeId, id: nanoid(), year: Number(data.date.slice(0, 4)), resolved: false }
  await d.add('cropEvents', record)
  return record
}

export async function updateCropEvent(event: CropEvent, database?: GardenDB): Promise<CropEvent> {
  await (await resolveDb(database)).put('cropEvents', event)
  return event
}

export async function deleteCropEvent(id: string, database?: GardenDB): Promise<CropEvent | undefined> {
  const d = await resolveDb(database)
  const record = await d.get('cropEvents', id)
  await d.delete('cropEvents', id)
  return record
}

// ── CareTask CRUD ─────────────────────────────────────────────────────────────

export async function getAllCareTasks(database?: GardenDB): Promise<CareTask[]> {
  return (await resolveDb(database)).getAll('careTasks')
}

export async function getCareTaskById(id: string, database?: GardenDB): Promise<CareTask | undefined> {
  return (await resolveDb(database)).get('careTasks', id)
}

export async function createCareTask(data: Omit<CareTask, 'id'>, database?: GardenDB): Promise<CareTask> {
  const d = await resolveDb(database)
  const record: CareTask = { ...data, id: nanoid() }
  await d.add('careTasks', record)
  return record
}

export async function updateCareTask(task: CareTask, database?: GardenDB): Promise<CareTask> {
  await (await resolveDb(database)).put('careTasks', task)
  return task
}

export async function deleteCareTask(id: string, database?: GardenDB): Promise<CareTask | undefined> {
  const d = await resolveDb(database)
  const record = await d.get('careTasks', id)
  await d.delete('careTasks', id)
  return record
}

// ── Settings ──────────────────────────────────────────────────────────────────

export async function getSettings(database?: GardenDB): Promise<Settings | null> {
  const result = await (await resolveDb(database)).get('settings', 'settings')
  return result ?? null
}

export async function saveSettings(settings: Settings, database?: GardenDB): Promise<Settings> {
  await (await resolveDb(database)).put('settings', settings, 'settings')
  return settings
}

// ── Query Functions ───────────────────────────────────────────────────────────

export async function getEntriesByMonth(
  year: number,
  month: number,
  database?: GardenDB,
): Promise<JournalEntry[]> {
  const d = await resolveDb(database)
  const yearMonth = `${year}-${String(month).padStart(2, '0')}`
  const entries = await d.getAllFromIndex('journalEntries', 'by-yearMonth', yearMonth)
  return entries.sort((a, b) => b.date.localeCompare(a.date) || a.createdAt.localeCompare(b.createdAt))
}

export async function getUnsyncedEntries(database?: GardenDB): Promise<JournalEntry[]> {
  return (await resolveDb(database)).getAllFromIndex('journalEntries', 'by-needsSync', 1)
}

export async function getCropInstancesByType(
  cropTypeId: string,
  database?: GardenDB,
): Promise<CropInstance[]> {
  return (await resolveDb(database)).getAllFromIndex('cropInstances', 'by-cropTypeId', cropTypeId)
}

export async function getEventsByInstance(
  cropInstanceId: string,
  database?: GardenDB,
): Promise<CropEvent[]> {
  return (await resolveDb(database)).getAllFromIndex('cropEvents', 'by-cropInstanceId', cropInstanceId)
}

export async function getCareTasksByInstance(
  cropInstanceId: string,
  database?: GardenDB,
): Promise<CareTask[]> {
  return (await resolveDb(database)).getAllFromIndex('careTasks', 'by-cropInstanceId', cropInstanceId)
}

export async function getOpenProblemsByType(
  cropTypeId: string,
  database?: GardenDB,
): Promise<CropEvent[]> {
  const d = await resolveDb(database)

  const instances = await d.getAllFromIndex('cropInstances', 'by-cropTypeId', cropTypeId)
  const instanceIds = new Set(instances.map((i) => i.id))

  const allProblems = await d.getAllFromIndex('cropEvents', 'by-type', 'problem')
  const relevantProblems = allProblems.filter((e) => instanceIds.has(e.cropInstanceId))

  const allTreatments = await d.getAllFromIndex('cropEvents', 'by-type', 'treatment')
  const linkedProblemIds = new Set(
    allTreatments.flatMap((treatment) => (treatment.linkedProblemId ? [treatment.linkedProblemId] : [])),
  )

  return relevantProblems.filter((p) => !linkedProblemIds.has(p.id))
}

async function latestEventPhoto(
  index: 'by-cropTypeId' | 'by-cropInstanceId',
  key: string,
  database?: GardenDB,
): Promise<EntryPhoto | null> {
  const d = await resolveDb(database)
  const events = await d.getAllFromIndex('cropEvents', index, key)
  const latest = events
    .sort((a, b) => b.date.localeCompare(a.date))
    .find(event => event.photos.length > 0)
  if (!latest) return null

  const photo = await d.get('entryPhotos', latest.photos[0])
  return photo ? fromStored(photo) : null
}

export function getLatestPhotoByCropType(cropTypeId: string, database?: GardenDB): Promise<EntryPhoto | null> {
  return latestEventPhoto('by-cropTypeId', cropTypeId, database)
}

export function getLatestPhotoByInstance(instanceId: string, database?: GardenDB): Promise<EntryPhoto | null> {
  return latestEventPhoto('by-cropInstanceId', instanceId, database)
}

export async function updateJournalEntryAndPhotoDates(entry: JournalEntry, database?: GardenDB): Promise<JournalEntry> {
  const d = await resolveDb(database)
  const tx = d.transaction(['journalEntries', 'entryPhotos'], 'readwrite')
  const entryStore = tx.objectStore('journalEntries')
  const photoStore = tx.objectStore('entryPhotos')
  await entryStore.put(entry)
  for (const photoId of entry.photoIds) {
    const stored = await photoStore.get(photoId)
    if (stored) await photoStore.put({ ...stored, entryDate: entry.date })
  }
  await tx.done
  return entry
}

export async function resetDatabase(): Promise<void> {
  const conn = await db.catch(() => null)
  conn?.close()
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('garden-journal')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
  await openGardenDB()
}

export async function getAllOpenProblems(targetYear: number, database?: GardenDB): Promise<CropEvent[]> {
  const d = await resolveDb(database)
  const allProblems = await d.getAllFromIndex('cropEvents', 'by-type', 'problem')
  return allProblems.filter((e) => e.resolved === false && e.year === targetYear)
}

export async function getOpenProblemsForLinking(targetYear: number, database?: GardenDB) {
  const problems = await getAllOpenProblems(targetYear, database)
  const cropIds = await getCropTypeIdsForInstances(problems.map(problem => problem.cropInstanceId), database)
  return problems.map(problem => ({
    ...problem,
    resolvedCropTypeId: cropIds.get(problem.cropInstanceId) ?? null,
  }))
}

export async function addLessonToCropType(cropTypeId: string, text: string, database?: GardenDB): Promise<Lesson> {
  const d = await resolveDb(database)
  const cropType = await d.get('cropTypes', cropTypeId)
  if (!cropType) throw new Error(`CropType not found: ${cropTypeId}`)
  const lesson: Lesson = { id: nanoid(), text, createdAt: new Date().toISOString() }
  await d.put('cropTypes', { ...cropType, lessons: [...cropType.lessons, lesson] })
  return lesson
}

// ── Sync helpers ──────────────────────────────────────────────────────────────

export async function applyNeedsSyncRule(entryId: string, database?: GardenDB): Promise<JournalEntry> {
  const d = await resolveDb(database)
  const entry = await d.get('journalEntries', entryId)
  if (!entry) throw new Error(`JournalEntry not found: ${entryId}`)
  const shouldClear = entry.weatherC != null && (!entry.text || !!entry.extractionReviewedAt)
  if (shouldClear) {
    // omit needsSync so the stored record has it absent, not 0/false (§9 invariant 8)
    const cleared = Object.fromEntries(Object.entries(entry).filter(([k]) => k !== 'needsSync')) as JournalEntry
    await d.put('journalEntries', cleared)
    return cleared
  }
  return entry
}

export async function writeEntryWeather(
  entryId: string,
  weather: { weatherC: number; weatherIcon: string },
  database?: GardenDB,
): Promise<JournalEntry> {
  const d = await resolveDb(database)
  const entry = await d.get('journalEntries', entryId)
  if (!entry) throw new Error(`JournalEntry not found: ${entryId}`)
  // Write without touching updatedAt (D-085: updatedAt bumped only by text/nextSeasonNote/date edits)
  await d.put('journalEntries', { ...entry, weatherC: weather.weatherC, weatherIcon: weather.weatherIcon })
  return applyNeedsSyncRule(entryId, database)
}

export async function getPendingExtractionByEntryId(
  entryId: string,
  database?: GardenDB,
): Promise<PendingExtraction | undefined> {
  return (await resolveDb(database)).get('pendingExtractions', entryId)
}

export async function savePendingExtraction(
  record: PendingExtraction,
  database?: GardenDB,
): Promise<PendingExtraction> {
  await (await resolveDb(database)).put('pendingExtractions', record)
  return record
}

export async function addReviewOutcome(
  data: Omit<ReviewOutcome, 'id'>,
  database?: GardenDB,
): Promise<ReviewOutcome> {
  const record: ReviewOutcome = { ...data, id: nanoid() }
  await (await resolveDb(database)).add('reviewOutcomes', record)
  return record
}

export async function getReviewOutcomeById(
  id: string,
  database?: GardenDB,
): Promise<ReviewOutcome | undefined> {
  return (await resolveDb(database)).get('reviewOutcomes', id)
}

export async function addApiUsageLog(
  log: Omit<ApiUsageLog, 'id'>,
  database?: GardenDB,
): Promise<ApiUsageLog> {
  const d = await resolveDb(database)
  const record: ApiUsageLog = { ...log, id: nanoid() }
  await d.put('apiUsageLogs', record)
  return record
}

export async function commitReview(
  entryId: string,
  markResolved: ReadonlySet<string>,
  database?: GardenDB,
) {
  const d = await resolveDb(database)
  const tx = d.transaction([
    'cropEvents', 'generalNotes', 'cropTypes', 'journalEntries', 'pendingExtractions', 'reviewOutcomes',
  ], 'readwrite')
  const entries = tx.objectStore('journalEntries')
  const extractions = tx.objectStore('pendingExtractions')
  const events = tx.objectStore('cropEvents')
  const crops = tx.objectStore('cropTypes')
  const cropEvents: CropEvent[] = []
  const generalNotes: GeneralNote[] = []
  const reviewOutcomes: ReviewOutcome[] = []
  const updatedCropTypes = new Map<string, CropType>()
  const resolvedProblems = new Map<string, CropEvent>()

  try {
    const entry = await entries.get(entryId)
    if (!entry) throw new Error(`JournalEntry not found: ${entryId}`)
    const pending = await extractions.get(entryId)
    if (!pending) throw new Error(`PendingExtraction not found: ${entryId}`)

    for (const review of pending.events) {
      const outcome: ReviewOutcome = {
        id: nanoid(), entryId, outcome: reviewOutcomeValue(review), extracted: review.extracted,
        ...(review.edits && { edits: review.edits }),
      }
      await tx.objectStore('reviewOutcomes').add(outcome)
      reviewOutcomes.push(outcome)
      if (review.status !== 'confirmed') continue

      const { eventType, notes } = effectiveEvent(review)
      if (!eventType || notes === undefined) throw new Error(`Incomplete card: ${review.id}`)
      const { resolvedDate: date, resolvedCropTypeId, resolvedInstanceId } = review
      if (eventType === 'lesson' && resolvedCropTypeId !== null) {
        const crop = await crops.get(resolvedCropTypeId)
        if (!crop) throw new Error(`CropType not found: ${resolvedCropTypeId}`)
        crop.lessons.push({ id: nanoid(), text: notes, createdAt: new Date().toISOString() })
        await crops.put(crop)
        updatedCropTypes.set(crop.id, crop)
      } else if (eventType === 'general' || eventType === 'lesson') {
        const note: GeneralNote = {
          id: nanoid(), entryId, date, text: notes, ...(eventType === 'lesson' && { isLesson: true }),
        }
        await tx.objectStore('generalNotes').add(note)
        generalNotes.push(note)
      } else {
        if (resolvedInstanceId === null) throw new Error(`Missing instance for card: ${review.id}`)
        const linkedProblemId = eventType === 'treatment' ? review.resolvedLinkedProblemId : null
        const event: CropEvent = {
          id: nanoid(), entryId, cropInstanceId: resolvedInstanceId, date, year: Number(date.slice(0, 4)),
          type: eventType, notes, linkedProblemId, photos: [], weatherC: null, weatherIcon: null, resolved: false,
        }
        await events.add(event)
        cropEvents.push(event)
        if (linkedProblemId !== null && markResolved.has(review.id)) {
          const problem = await events.get(linkedProblemId)
          if (problem?.type !== 'problem') throw new Error(`Problem not found: ${linkedProblemId}`)
          problem.resolved = true
          await events.put(problem)
          resolvedProblems.set(problem.id, problem)
        }
      }
    }

    entry.extractionReviewedAt = new Date().toISOString()
    // With extractionReviewedAt set, only weather remains to check in applyNeedsSyncRule (D-097).
    if (entry.weatherC != null) delete entry.needsSync
    else entry.needsSync = 1
    await entries.put(entry)
    await extractions.delete(entryId)
    await tx.done
    return {
      entry, deletedPendingExtraction: pending, cropEvents, generalNotes, reviewOutcomes,
      updatedCropTypes: [...updatedCropTypes.values()], resolvedProblems: [...resolvedProblems.values()],
    }
  } catch (error) {
    // Synchronous exceptions need an explicit abort. A failed request may already have aborted.
    try { tx.abort() } catch { /* transaction already finished */ }
    await tx.done.catch(() => undefined)
    throw error
  }
}
