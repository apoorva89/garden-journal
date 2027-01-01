import { describe, it, expect, expectTypeOf, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import {
  openGardenDB,
  createJournalEntry,
  updateJournalEntry,
  updateJournalEntryAndPhotoDates,
  createEntryPhoto,
  getEntryPhotosByEntry,
  createCropType,
  createCropInstance,
  getCropInstanceById,
  createCropEvent,
  getCropEventById,
  updateCropEvent,
  getEntriesByMonth,
  getUnsyncedEntries,
  getLatestPhotoByCropType,
  getOpenProblemsByType,
  getAllOpenProblems,
  addLessonToCropType,
  getSettings,
  saveSettings,
  writeEntryWeather,
  applyNeedsSyncRule,
  getPendingExtractionByEntryId,
  addApiUsageLog,
  savePendingExtraction,
} from '../db'
import * as gardenDb from '../db'
import type { EventReview, CropEvent, PendingExtraction } from '../db'
import type { ExtractedEvent } from '../ai/extractionSpec'

function freshDb() {
  return openGardenDB(new IDBFactory())
}

// ── createCropInstance ────────────────────────────────────────────────────────

describe('createCropInstance', () => {
  const planting = {
    cropTypeId: 'tomato', label: 'North bed', year: 2026,
    source: { type: 'seed' as const }, createdAt: '2026-04-01T00:00:00Z',
  }

  it('createCropInstance saves with only a label and no variety', async () => {
    const db = await freshDb()
    const created = await createCropInstance({ ...planting, label: '  North bed  ' }, db)
    expect(created).toMatchObject(planting)
    const stored = await getCropInstanceById(created.id, db)
    expect(stored).toEqual(created)
    expect(stored?.variety).toBeUndefined()
  })

  it('createCropInstance enforces uniqueness by cropTypeId, label, variety and year', async () => {
    const db = await freshDb()
    const input = { ...planting, variety: 'Roma' }
    const ids = new Set<string>()
    for (const change of [{}, { variety: 'Sungold' }, { cropTypeId: 'pepper' }, { label: 'South bed' }, { year: 2025 }]) {
      const record = await createCropInstance({ ...input, ...change }, db)
      ids.add(record.id)
      expect(await getCropInstanceById(record.id, db)).toMatchObject({ ...input, ...change })
    }
    expect(ids.size).toBe(5)
    await expect(createCropInstance(input, db)).rejects.toMatchObject({ name: 'ConstraintError' })
    await expect(createCropInstance({ ...input, variety: ' Roma ' }, db))
      .rejects.toMatchObject({ name: 'ConstraintError' })
  })

  it('indexes absent and blank varieties together and recomputes keys on update', async () => {
    const db = await freshDb()
    const blank = await createCropInstance({ ...planting, variety: '  ' }, db)
    expect(blank).not.toHaveProperty('variety')
    expect(await getCropInstanceById(blank.id, db)).toMatchObject({ varietyKey: '' })
    await expect(createCropInstance(planting, db)).rejects.toMatchObject({ name: 'ConstraintError' })
    const roma = await createCropInstance({ ...planting, variety: ' Roma ' }, db)
    expect(roma).toMatchObject({ variety: 'Roma', varietyKey: 'Roma' })
    await expect(gardenDb.updateCropInstance({ ...roma, variety: undefined }, db))
      .rejects.toMatchObject({ name: 'ConstraintError' })
    expect(await getCropInstanceById(roma.id, db)).toEqual(roma)
    const changed = await gardenDb.updateCropInstance({ ...roma, variety: ' Sungold ' }, db)
    expect(changed).toMatchObject({ variety: 'Sungold', varietyKey: 'Sungold' })
    await expect(createCropInstance({ ...planting, variety: 'Sungold' }, db))
      .rejects.toMatchObject({ name: 'ConstraintError' })
  })

  it.each(['', '   '])('createCropInstance requires a non-blank label (%j)', async label => {
    const db = await freshDb()
    await expect(createCropInstance({ ...planting, label, variety: 'Roma' }, db))
      .rejects.toThrow('Label is required')
  })

  it('trims label before storage even when variety is supplied', async () => {
    const db = await freshDb()
    const created = await createCropInstance({ ...planting, label: '  North bed  ', variety: 'Roma' }, db)
    expect(created.label).toBe('North bed')
    expect((await getCropInstanceById(created.id, db))?.label).toBe('North bed')
  })
})

// ── getEntriesByMonth ─────────────────────────────────────────────────────────

describe('getEntriesByMonth', () => {
  it('returns only entries whose date falls in the requested month', async () => {
    const db = await freshDb()
    await createJournalEntry(
      { date: '2026-06-14', text: 'June', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-14T10:00:00Z' },
      db,
    )
    await createJournalEntry(
      { date: '2026-07-01', text: 'July', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-07-01T10:00:00Z' },
      db,
    )
    const entries = await getEntriesByMonth(2026, 6, db)
    expect(entries).toHaveLength(1)
    expect(entries[0].date).toBe('2026-06-14')
  })

  it('returns entries sorted newest-first', async () => {
    const db = await freshDb()
    await createJournalEntry(
      { date: '2026-06-01', text: 'first', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    await createJournalEntry(
      { date: '2026-06-20', text: 'third', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-20T10:00:00Z' },
      db,
    )
    await createJournalEntry(
      { date: '2026-06-10', text: 'second', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-10T10:00:00Z' },
      db,
    )
    const entries = await getEntriesByMonth(2026, 6, db)
    expect(entries).toHaveLength(3)
    expect(entries[0].date).toBe('2026-06-20')
    expect(entries[1].date).toBe('2026-06-10')
    expect(entries[2].date).toBe('2026-06-01')
  })

  it('returns empty array for a month with no entries', async () => {
    const db = await freshDb()
    await createJournalEntry(
      { date: '2026-06-14', text: 'June', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-14T10:00:00Z' },
      db,
    )
    const entries = await getEntriesByMonth(2026, 1, db)
    expect(entries).toHaveLength(0)
  })
})

// ── getUnsyncedEntries ────────────────────────────────────────────────────────

describe('getUnsyncedEntries', () => {
  it('returns entries where needsSync is 1', async () => {
    const db = await freshDb()
    await createJournalEntry(
      { date: '2026-06-01', text: 'unsynced', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const results = await getUnsyncedEntries(db)
    expect(results).toHaveLength(1)
    expect(results[0].needsSync).toBe(1)
  })

  it('does not return entries where needsSync has been cleared', async () => {
    const db = await freshDb()
    const synced = await createJournalEntry(
      { date: '2026-06-01', text: 'synced', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    await createJournalEntry(
      { date: '2026-06-02', text: 'unsynced', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-02T10:00:00Z' },
      db,
    )
    // Clear the flag to mark as synced
    await updateJournalEntry({ ...synced, needsSync: undefined }, db)
    const results = await getUnsyncedEntries(db)
    expect(results).toHaveLength(1)
    expect(results[0].text).toBe('unsynced')
  })
})

// ── getOpenProblemsByType ─────────────────────────────────────────────────────

describe('getOpenProblemsByType', () => {
  it('returns problem events for crop instances of the given cropTypeId', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    const instance = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z' },
      db,
    )
    await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-01', type: 'problem', notes: 'Aphids!', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    const problems = await getOpenProblemsByType(cropType.id, db)
    expect(problems).toHaveLength(1)
    expect(problems[0].type).toBe('problem')
    expect(problems[0].notes).toBe('Aphids!')
  })

  it('does not return non-problem events', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    const instance = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z' },
      db,
    )
    await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-01', type: 'observation', notes: 'Looking healthy', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-02', type: 'harvest', notes: 'First tomatoes', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    const problems = await getOpenProblemsByType(cropType.id, db)
    expect(problems).toHaveLength(0)
  })

  it('linked treatment excludes only its Problem', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    const instance = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z' },
      db,
    )
    const problem = await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-01', type: 'problem', notes: 'Aphids!', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    // Open problem — no treatment yet
    const openProblem = await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-02', type: 'problem', notes: 'Blight', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    // Treatment linked to the first problem
    const treatment = await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-05', type: 'treatment', notes: 'Sprayed neem', linkedProblemId: problem.id, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    expect(await getCropEventById(treatment.id, db)).toMatchObject({
      type: 'treatment', linkedProblemId: problem.id,
    })
    const problems = await getOpenProblemsByType(cropType.id, db)
    expect(problems).toHaveLength(1)
    expect(problems[0].id).toBe(openProblem.id)
  })
})

// ── getAllOpenProblems ────────────────────────────────────────────────────────

describe('getAllOpenProblems', () => {
  it('returns unresolved problems matching the target year', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    const instance = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z' },
      db,
    )
    await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-01', type: 'problem', notes: 'Aphids', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    const problems = await getAllOpenProblems(2026, db)
    expect(problems).toHaveLength(1)
    expect(problems[0].type).toBe('problem')
    expect(problems[0].resolved).toBe(false)
    expect(problems[0].year).toBe(2026)
  })

  it('excludes problems that have been explicitly resolved', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    const instance = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z' },
      db,
    )
    const problem = await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: instance.id, date: '2026-06-01', type: 'problem', notes: 'Aphids', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    await updateCropEvent({ ...problem, resolved: true }, db)
    const problems = await getAllOpenProblems(2026, db)
    expect(problems).toHaveLength(0)
  })

  it('excludes problems from other years', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    const inst25 = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2025, source: { type: 'seed' }, createdAt: '2025-04-01T00:00:00Z' },
      db,
    )
    const inst26 = await createCropInstance(
      { cropTypeId: cropType.id, label: 'North bed', variety: 'Sungold', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z' },
      db,
    )
    await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: inst25.id, date: '2025-06-01', type: 'problem', notes: 'Old blight', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    await createCropEvent(
      { entryId: 'entry-1', cropInstanceId: inst26.id, date: '2026-06-01', type: 'problem', notes: 'Current aphids', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null },
      db,
    )
    const problems = await getAllOpenProblems(2026, db)
    expect(problems).toHaveLength(1)
    expect(problems[0].notes).toBe('Current aphids')
  })
})

// ── addLessonToCropType ───────────────────────────────────────────────────────

describe('addLessonToCropType', () => {
  it('appends a lesson to the crop type', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Tomatoes', lessons: [] }, db)
    await addLessonToCropType(cropType.id, 'Water deeply, not often', db)
    const updated = await db.get('cropTypes', cropType.id)
    expect(updated!.lessons).toHaveLength(1)
    expect(updated!.lessons[0].text).toBe('Water deeply, not often')
    expect(updated!.lessons[0].id).toBeTruthy()
    expect(updated!.lessons[0].createdAt).toBeTruthy()
  })

  it('appends multiple lessons in order', async () => {
    const db = await freshDb()
    const cropType = await createCropType({ name: 'Peppers', lessons: [] }, db)
    await addLessonToCropType(cropType.id, 'First lesson', db)
    await addLessonToCropType(cropType.id, 'Second lesson', db)
    const updated = await db.get('cropTypes', cropType.id)
    expect(updated!.lessons).toHaveLength(2)
    expect(updated!.lessons[0].text).toBe('First lesson')
    expect(updated!.lessons[1].text).toBe('Second lesson')
  })

  it('throws when cropTypeId does not exist', async () => {
    const db = await freshDb()
    await expect(addLessonToCropType('nonexistent', 'text', db)).rejects.toThrow('CropType not found')
  })
})

// ── updateJournalEntryAndPhotoDates ───────────────────────────────────────────

describe('updateJournalEntryAndPhotoDates', () => {
  it('cascades new date to all photos in the same transaction', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: 'Test', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const p1 = await createEntryPhoto(
      { entryId: entry.id, data: new Blob(['a']), createdAt: '2026-06-01T10:00:00Z', entryDate: '2026-06-01' },
      db,
    )
    const p2 = await createEntryPhoto(
      { entryId: entry.id, data: new Blob(['b']), createdAt: '2026-06-01T10:01:00Z', entryDate: '2026-06-01' },
      db,
    )
    const updatedEntry = { ...entry, date: '2026-07-15', yearMonth: '2026-07', photoIds: [p1.id, p2.id] }
    await updateJournalEntryAndPhotoDates(updatedEntry, db)

    const photos = await getEntryPhotosByEntry(entry.id, db)
    expect(photos.every((p) => p.entryDate === '2026-07-15')).toBe(true)

    const saved = await db.get('journalEntries', entry.id)
    expect(saved!.date).toBe('2026-07-15')
  })

  it('handles an entry with no photos', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: 'No photos', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const updated = { ...entry, date: '2026-07-01', yearMonth: '2026-07' }
    await expect(updateJournalEntryAndPhotoDates(updated, db)).resolves.toEqual(updated)
  })
})

// ── getSettings / saveSettings ────────────────────────────────────────────────

describe('getSettings / saveSettings', () => {
  it('returns null on a fresh database', async () => {
    const db = await freshDb()
    expect(await getSettings(db)).toBeNull()
  })

  it('round-trips all fields', async () => {
    const db = await freshDb()
    const s = {
      locationName: 'Seattle, WA',
      lastFrostDate: '2026-04-15',
      latitude: 47.6062,
      longitude: -122.3321,
      aiProvider: 'anthropic',
      aiModel: 'claude-sonnet-4-6',
      apiKeys: { anthropic: 'sk-ant-test', openai: 'sk-test' },
    }
    await saveSettings(s, db)
    expect(await getSettings(db)).toEqual(s)
  })

  it('overwrites on a second save', async () => {
    const db = await freshDb()
    await saveSettings(
      { locationName: 'Portland, OR', lastFrostDate: null, latitude: 45.52, longitude: -122.68, aiProvider: '', aiModel: '', apiKeys: {} },
      db,
    )
    await saveSettings(
      { locationName: 'Tucson, AZ', lastFrostDate: '2026-03-01', latitude: 32.22, longitude: -110.97, aiProvider: 'openai', aiModel: 'gpt-4o', apiKeys: { openai: 'sk-new' } },
      db,
    )
    const result = await getSettings(db)
    expect(result?.locationName).toBe('Tucson, AZ')
    expect(result?.aiProvider).toBe('openai')
  })
})

// ── writeEntryWeather ─────────────────────────────────────────────────────────

describe('writeEntryWeather', () => {
  it('does not bump updatedAt', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: '', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const before = entry.updatedAt
    await writeEntryWeather(entry.id, { weatherC: 18, weatherIcon: '☀️' }, db)
    const stored = await db.get('journalEntries', entry.id)
    expect(stored!.updatedAt).toBe(before)
  })

  it('writes weatherC and weatherIcon', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: '', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    await writeEntryWeather(entry.id, { weatherC: 22, weatherIcon: '🌤️' }, db)
    const stored = await db.get('journalEntries', entry.id)
    expect(stored!.weatherC).toBe(22)
    expect(stored!.weatherIcon).toBe('🌤️')
  })
})

// ── applyNeedsSyncRule ────────────────────────────────────────────────────────

describe('applyNeedsSyncRule', () => {
  it('clears needsSync for no-text entry with weather', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: '', nextSeasonNote: '', weatherC: 18, weatherIcon: '☀️', photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result.needsSync).toBeUndefined()
    const stored = await db.get('journalEntries', entry.id)
    expect(stored!.needsSync).toBeUndefined()
  })

  it('keeps needsSync for no-text entry without weather', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: '', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result.needsSync).toBe(1)
  })

  it('keeps needsSync for text entry with weather but no extractionReviewedAt', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: 'Planted tomatoes', nextSeasonNote: '', weatherC: 18, weatherIcon: '☀️', photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result.needsSync).toBe(1)
  })

  it('keeps needsSync for text entry with extractionReviewedAt but no weather', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: 'Planted tomatoes', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    // Manually set extractionReviewedAt (simulating what 8e-5 will do)
    await db.put('journalEntries', { ...entry, extractionReviewedAt: '2026-06-01T11:00:00Z' })
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result.needsSync).toBe(1)
  })

  it('clears needsSync for text entry with both conditions met: weather then extractionReviewedAt', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: 'Planted tomatoes', nextSeasonNote: '', weatherC: 18, weatherIcon: '☀️', photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    // weather already set; now set extractionReviewedAt
    await db.put('journalEntries', { ...entry, weatherC: 18, weatherIcon: '☀️', extractionReviewedAt: '2026-06-01T11:00:00Z' })
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result.needsSync).toBeUndefined()
    const stored = await db.get('journalEntries', entry.id)
    expect(stored!.needsSync).toBeUndefined()
  })

  it('clears needsSync for text entry with both conditions met: extractionReviewedAt then weather', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: 'Planted tomatoes', nextSeasonNote: '', weatherC: null, weatherIcon: null, photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    // Set extractionReviewedAt first; weather will be set below
    await db.put('journalEntries', { ...entry, extractionReviewedAt: '2026-06-01T11:00:00Z', weatherC: 18, weatherIcon: '☀️' })
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result.needsSync).toBeUndefined()
  })

  it('returns updated JournalEntry', async () => {
    const db = await freshDb()
    const entry = await createJournalEntry(
      { date: '2026-06-01', text: '', nextSeasonNote: '', weatherC: 18, weatherIcon: '☀️', photoIds: [], createdAt: '2026-06-01T10:00:00Z' },
      db,
    )
    const result = await applyNeedsSyncRule(entry.id, db)
    expect(result).toMatchObject({ id: entry.id, date: '2026-06-01', weatherC: 18 })
    expect(result.needsSync).toBeUndefined()
  })
})

// ── getPendingExtractionByEntryId ─────────────────────────────────────────────

describe('getPendingExtractionByEntryId', () => {
  it('returns the record when a PendingExtraction exists for the entry', async () => {
    const db = await freshDb()
    const extraction: PendingExtraction = {
      entryId: 'entry-1',
      events: [],
      usage: { inputTokens: 100, outputTokens: 50 },
      createdAt: '2026-06-01T10:00:00Z',
    }
    await db.put('pendingExtractions', extraction)
    const result = await getPendingExtractionByEntryId('entry-1', db)
    expect(result).toEqual(extraction)
  })

  it('returns undefined when no PendingExtraction exists for the entry', async () => {
    const db = await freshDb()
    const result = await getPendingExtractionByEntryId('nonexistent', db)
    expect(result).toBeUndefined()
  })
})

// ── addApiUsageLog ────────────────────────────────────────────────────────────

describe('addApiUsageLog', () => {
  it('writes and returns the record', async () => {
    const db = await freshDb()
    const log = await addApiUsageLog(
      {
        entryId: 'entry-01',
        date: '2026-05-01T10:00:00Z',
        provider: 'anthropic',
        model: 'claude-sonnet-4-6',
        inputTokens: 100,
        outputTokens: 50,
        rawUsage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 20, cache_creation_input_tokens: 0 },
      },
      db,
    )
    expect(log.id).toBeTruthy()
    expect(log.entryId).toBe('entry-01')
    expect(log.inputTokens).toBe(100)
    const byId = await db.get('apiUsageLogs', log.id)
    expect(byId).toEqual(log)
    const byEntry = await db.getAllFromIndex('apiUsageLogs', 'by-entryId', 'entry-01')
    expect(byEntry).toHaveLength(1)
    expect(byEntry[0].id).toBe(log.id)
  })
})

it('savePendingExtraction returns and persists the record', async () => {
  const db = await freshDb()
  const record: PendingExtraction = {
    entryId: 'entry', events: [], usage: null, createdAt: '2026-06-01T11:00:00Z',
  }
  expect(await savePendingExtraction(record, db)).toEqual(record)
  expect(await getPendingExtractionByEntryId(record.entryId, db)).toEqual(record)
})

const extractedObservation: ExtractedEvent = {
  eventType: 'observation',
  matchedRosterName: 'Tomato',
  linkedProblemRef: null,
  notes: 'First flowers',
  eventDate: null,
  nurseryName: null,
  variety: null,
}

it('addReviewOutcome stores and reads back an outcome with its extracted snapshot and edits', async () => {
  const db = await freshDb()
  const input = {
    entryId: 'entry-1',
    outcome: 'confirmed_after_edit',
    extracted: extractedObservation,
    edits: { notes: 'First yellow flowers' },
  } as const

  expect(gardenDb.addReviewOutcome).toBeTypeOf('function')
  const created = await gardenDb.addReviewOutcome(input, db)
  expect(gardenDb.getReviewOutcomeById).toBeTypeOf('function')
  expect(await gardenDb.getReviewOutcomeById(created.id, db)).toEqual({
    ...input,
    id: created.id,
  })
})

it('addReviewOutcome stores an outcome with a null extracted snapshot', async () => {
  const db = await freshDb()
  const input = {
    entryId: 'entry-1',
    outcome: 'added_manually',
    extracted: null,
    edits: extractedObservation,
  } as const

  expect(gardenDb.addReviewOutcome).toBeTypeOf('function')
  const created = await gardenDb.addReviewOutcome(input, db)
  expect(gardenDb.getReviewOutcomeById).toBeTypeOf('function')
  expect(await gardenDb.getReviewOutcomeById(created.id, db)).toEqual({
    ...input,
    id: created.id,
  })
})

it('addReviewOutcome returns the created record', async () => {
  const db = await freshDb()
  const dismissedInput = {
    entryId: 'entry-1',
    outcome: 'dismissed',
    extracted: extractedObservation,
  } as const
  const manualInput = {
    entryId: 'entry-1',
    outcome: 'added_manually',
    extracted: null,
    edits: extractedObservation,
  } as const

  expect(gardenDb.addReviewOutcome).toBeTypeOf('function')
  const dismissed = await gardenDb.addReviewOutcome(dismissedInput, db)
  const manual = await gardenDb.addReviewOutcome(manualInput, db)

  expect(dismissed.id).not.toBe(manual.id)
  expect(dismissed).toStrictEqual({ ...dismissedInput, id: expect.stringMatching(/.+/) })
  expect(manual).toStrictEqual({ ...manualInput, id: expect.stringMatching(/.+/) })
  expect(await gardenDb.getReviewOutcomeById(dismissed.id, db)).toEqual(dismissed)
  expect(await gardenDb.getReviewOutcomeById(manual.id, db)).toEqual(manual)
})

const cropEventInput = {
  entryId: 'entry-1',
  cropInstanceId: 'crop-instance-1',
  date: '2026-06-01',
  type: 'observation' as const,
  notes: 'First flowers',
  linkedProblemId: null,
  photos: [],
  weatherC: null,
  weatherIcon: null,
}

it('createCropEvent stores and retrieves sown and transplanted events', async () => {
  const db = await freshDb()
  for (const type of ['sown', 'transplanted'] as const) {
    const created = await createCropEvent({ ...cropEventInput, type }, db)
    const stored = await getCropEventById(created.id, db)
    expect(stored).toMatchObject({ type })
    expect(created).toEqual(stored)
  }
})

it('createCropEvent stores a null entryId', async () => {
  const db = await freshDb()
  const event = await createCropEvent({ ...cropEventInput, type: 'sown', entryId: null }, db)
  expect(await getCropEventById(event.id, db)).toHaveProperty('entryId', null)
})

it('createCropEvent stores entryId and photo references', async () => {
  expectTypeOf<CropEvent>().toHaveProperty('entryId').toEqualTypeOf<string | null>()
  expectTypeOf<Parameters<typeof createCropEvent>[0]>().toHaveProperty('entryId').toEqualTypeOf<string | null>()
  const db = await freshDb()
  const photos = ['photo-1', 'photo-2']
  const event = await createCropEvent({ ...cropEventInput, photos }, db)
  expect(await getCropEventById(event.id, db)).toMatchObject({
    entryId: cropEventInput.entryId,
    photos,
  })
})

it('getCropEventsByEntryId returns events for the entry and excludes others', async () => {
  const db = await freshDb()
  const first = await createCropEvent(cropEventInput, db)
  const second = await createCropEvent({ ...cropEventInput, notes: 'More flowers' }, db)
  await createCropEvent({ ...cropEventInput, entryId: 'entry-2' }, db)

  expect(gardenDb.getCropEventsByEntryId).toBeTypeOf('function')
  const events = await gardenDb.getCropEventsByEntryId(cropEventInput.entryId, db)
  expect(events).toHaveLength(2)
  expect(events).toEqual(expect.arrayContaining([first, second]))
})

it('savePendingExtraction records and returns the acknowledged flag', async () => {
  expectTypeOf<PendingExtraction>().toHaveProperty('acknowledged').toEqualTypeOf<boolean | undefined>()
  const db = await freshDb()
  const unacknowledged: PendingExtraction = {
    entryId: 'entry-1',
    events: [],
    usage: null,
    createdAt: '2026-06-01T11:00:00Z',
  }
  const acknowledged = { ...unacknowledged, entryId: 'entry-2', acknowledged: true }
  await savePendingExtraction(unacknowledged, db)
  await savePendingExtraction(acknowledged, db)

  expect(await getPendingExtractionByEntryId(acknowledged.entryId, db)).toHaveProperty('acknowledged', true)
  const savedWithoutFlag = await getPendingExtractionByEntryId(unacknowledged.entryId, db)
  expect(savedWithoutFlag).toEqual(unacknowledged)
  expect(savedWithoutFlag).not.toHaveProperty('acknowledged')
})

it('addReviewOutcome stores an outcome with no edits', async () => {
  const db = await freshDb()
  const input = {
    entryId: 'entry-1',
    outcome: 'confirmed_as_is',
    extracted: extractedObservation,
  } as const

  expect(gardenDb.addReviewOutcome).toBeTypeOf('function')
  const created = await gardenDb.addReviewOutcome(input, db)
  expect(gardenDb.getReviewOutcomeById).toBeTypeOf('function')
  const saved = await gardenDb.getReviewOutcomeById(created.id, db)
  expect(saved).toEqual({ ...input, id: created.id })
  expect(saved).not.toHaveProperty('edits')
})

it('getCropEventsByEntryId returns an empty array for an entry with no events', async () => {
  const db = await freshDb()
  await createCropEvent(cropEventInput, db)

  expect(gardenDb.getCropEventsByEntryId).toBeTypeOf('function')
  expect(await gardenDb.getCropEventsByEntryId('entry-with-no-events', db)).toEqual([])
})

describe('getOpenProblemsForLinking', () => {
  it('returns only open problems for the year with crop IDs or null for missing instances', async () => {
    const db = await freshDb()
    const crop = await createCropType({ name: 'Tomato', lessons: [] }, db)
    const instance = await createCropInstance({
      cropTypeId: crop.id, label: 'North bed', variety: 'Test Variety', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z',
    }, db)
    const add = (cropInstanceId: string, date = '2026-06-01') => createCropEvent({
      entryId: 'entry', cropInstanceId, date, type: 'problem', notes: 'Aphids',
      linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null,
    }, db)
    const open = await add(instance.id)
    const orphan = await add('missing')
    await updateCropEvent({ ...await add(instance.id), resolved: true }, db)
    await add('previous', '2025-06-01')

    expect(gardenDb.getOpenProblemsForLinking).toBeTypeOf('function')
    const problems = await gardenDb.getOpenProblemsForLinking(2026, db)
    expect(problems).toHaveLength(2)
    expect(problems).toEqual(expect.arrayContaining([
      { ...open, resolvedCropTypeId: crop.id },
      { ...orphan, resolvedCropTypeId: null },
    ]))
  })
})

it('getCropTypeIdsForInstances returns only distinct found IDs and handles empty input', async () => {
  const db = await freshDb()
  const add = (cropTypeId: string) => createCropInstance({
    cropTypeId, label: 'North bed', variety: 'Test Variety', year: 2026, source: { type: 'seed' }, createdAt: '2026-04-01T00:00:00Z',
  }, db)
  const tomato = await add('tomato')
  const pea = await add('pea')
  await add('bean')
  expect(gardenDb.getCropTypeIdsForInstances).toBeTypeOf('function')
  expect(await gardenDb.getCropTypeIdsForInstances([tomato.id, 'missing', pea.id, tomato.id], db))
    .toEqual(new Map([[tomato.id, 'tomato'], [pea.id, 'pea']]))
  expect(await gardenDb.getCropTypeIdsForInstances([], db)).toEqual(new Map())
})

async function reviewFixture(weatherC: number | null = null) {
  const db = await freshDb()
  const createdAt = '2026-01-02T12:00:00Z'
  const entry = await createJournalEntry({
    date: '2026-01-02', text: 'Garden notes', nextSeasonNote: '', weatherC,
    weatherIcon: null, photoIds: [], createdAt,
  }, db)
  const crop = await createCropType({
    name: 'Tomato', lessons: [{ id: 'old', text: 'Start early', createdAt }],
  }, db)
  const instance = await createCropInstance({
    cropTypeId: crop.id, label: 'North bed', variety: 'Test Variety', year: 2026, source: { type: 'seed' }, createdAt,
  }, db)
  function card(id: string, eventType: ExtractedEvent['eventType'] = 'observation'): EventReview {
    const general = eventType === 'general'
    return {
      id, status: 'confirmed', extracted: { ...extractedObservation, eventType, notes: id },
      resolvedDate: entry.date, resolvedLinkedProblemId: null,
      resolvedCropTypeId: general ? null : crop.id,
      resolvedInstanceId: general || eventType === 'lesson' ? null : instance.id,
    }
  }
  const seed = (events: EventReview[]) =>
    savePendingExtraction({ entryId: entry.id, events, createdAt, usage: null }, db)
  const commit = (ids: string[] = []) => gardenDb.commitReview?.(entry.id, new Set(ids), db)
  return { db, entry, crop, instance, card, seed, commit }
}

it('commitReview writes sown and transplanted cards as crop events', async () => {
  const { db, entry, instance, card, seed, commit } = await reviewFixture()
  await seed([
    { ...card('seeds', 'sown'), resolvedLinkedProblemId: 'stale', resolvedDate: '2025-12-01' },
    { ...card('plant', 'treatment'), resolvedLinkedProblemId: 'stale', edits: { eventType: 'transplanted' } },
  ])
  const result = await commit()
  const events = await db.getAll('cropEvents')
  const ids = { entryId: entry.id, cropInstanceId: instance.id }
  expect(events).toHaveLength(2)
  expect(events).toContainEqual(expect.objectContaining({
    ...ids, type: 'sown', linkedProblemId: null, date: '2025-12-01', year: 2025,
  }))
  expect(events).toContainEqual(expect.objectContaining({
    ...ids, type: 'transplanted', linkedProblemId: null, date: entry.date, year: 2026,
  }))
  expect(result?.cropEvents).toHaveLength(2)
  expect(result?.cropEvents).toEqual(expect.arrayContaining(events))
})

it('commitReview writes a CropEvent for a confirmed standard card using edited values and nothing for a dismissed card', async () => {
  const { db, entry, instance, card, seed, commit } = await reviewFixture()
  await seed([
    { ...card('original'), resolvedDate: '2025-12-31', edits: { eventType: 'harvest', notes: 'Last fruit' } },
    { ...card('ignored'), status: 'dismissed' },
  ])
  const result = await commit()
  const events = await db.getAll('cropEvents')
  expect(events).toMatchObject([{
    entryId: entry.id, cropInstanceId: instance.id, date: '2025-12-31', year: 2025,
    type: 'harvest', notes: 'Last fruit', linkedProblemId: null, photos: [], resolved: false,
  }])
  expect(result?.cropEvents).toEqual(events)
})

it('commitReview routes general and lesson cards to GeneralNote and CropType.lessons', async () => {
  const { db, entry, crop, card, seed, commit } = await reviewFixture()
  await seed([
    { ...card('a', 'general'), edits: { notes: 'Rain' } },
    { ...card('b', 'lesson'), resolvedCropTypeId: null, resolvedDate: '2026-01-01', edits: { notes: 'Mulch' } },
    { ...card('c', 'lesson'), edits: { notes: 'Stake tomatoes' } },
  ])
  const result = await commit()
  const notes = await db.getAll('generalNotes')
  expect(notes).toHaveLength(2)
  const general = notes.find(note => note.text === 'Rain')
  expect(general).toMatchObject({ entryId: entry.id, date: entry.date })
  expect(general).not.toHaveProperty('isLesson')
  expect(notes).toContainEqual(expect.objectContaining({
    entryId: entry.id, date: '2026-01-01', text: 'Mulch', isLesson: true,
  }))
  const crops = await db.getAll('cropTypes')
  expect(crops).toMatchObject([{ id: crop.id, lessons: [...crop.lessons, { text: 'Stake tomatoes' }] }])
  expect(result?.generalNotes).toHaveLength(2)
  expect(result?.generalNotes).toEqual(expect.arrayContaining(notes))
  expect(result?.updatedCropTypes).toEqual(crops)
})

it('commitReview links a Treatment to its Problem and marks the Problem resolved only when requested', async () => {
  for (const resolve of [false, true]) {
    const { db, instance, entry, card, seed, commit } = await reviewFixture()
    const problem = await createCropEvent({
      ...cropEventInput, cropInstanceId: instance.id, date: '2026-01-01', type: 'problem',
    }, db)
    await seed([
      card('alone', 'treatment'),
      { ...card('linked', 'treatment'), resolvedLinkedProblemId: problem.id },
    ])
    const result = await commit(resolve ? ['linked'] : [])
    const events = await gardenDb.getCropEventsByEntryId(entry.id, db)
    expect(events).toHaveLength(2)
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'treatment', notes: 'alone', linkedProblemId: null }),
      expect.objectContaining({ type: 'treatment', notes: 'linked', linkedProblemId: problem.id }),
    ]))
    const stored = await getCropEventById(problem.id, db)
    expect(stored?.resolved).toBe(resolve)
    if (resolve) expect(result?.resolvedProblems).toEqual([stored])
  }
})

it('commitReview commits a manually added card with the entry date', async () => {
  const { db, entry, card, seed, commit } = await reviewFixture()
  await seed([{ ...card('manual'), extracted: null, edits: { eventType: 'problem', notes: 'Rust' } }])
  await commit()
  expect(await db.getAll('cropEvents')).toMatchObject([{ date: entry.date, year: 2026 }])
})

it('commitReview writes one outcome per card with the derived value and snapshot', async () => {
  const { db, entry, card, seed, commit } = await reviewFixture()
  const cards: EventReview[] = [
    card('unchanged'),
    { ...card('before'), edits: { notes: 'after' } },
    { ...card('dismissed'), status: 'dismissed', edits: { notes: 'discard' } },
    { ...card('manual'), extracted: null, edits: { eventType: 'harvest', notes: 'Beans' } },
  ]
  await seed(cards)
  const result = await commit()
  const outcomes = await db.getAll('reviewOutcomes')
  expect(outcomes).toHaveLength(4)
  const values = ['confirmed_as_is', 'confirmed_after_edit', 'dismissed', 'added_manually']
  cards.forEach(({ extracted, edits }, index) => {
    const record = outcomes.find(item => item.outcome === values[index])
    expect(record).toMatchObject({ entryId: entry.id, extracted })
    expect(record?.edits).toEqual(edits)
  })
  expect(result?.reviewOutcomes).toHaveLength(4)
  expect(result?.reviewOutcomes).toEqual(expect.arrayContaining(outcomes))
})

it('commitReview finalizes the entry, clears needsSync only with weather, and deletes the PendingExtraction', async () => {
  for (const weather of [0, null]) {
    const { db, entry, card, seed, commit } = await reviewFixture(weather)
    const pending = await seed([card('confirmed')])
    const result = await commit()
    const stored = await db.get('journalEntries', entry.id)
    expect(stored?.extractionReviewedAt).toEqual(expect.stringMatching(/.+/))
    if (weather === null) expect(stored?.needsSync).toBe(1)
    else expect(stored).not.toHaveProperty('needsSync')
    expect(await getPendingExtractionByEntryId(entry.id, db)).toBeUndefined()
    expect(result?.entry).toEqual(stored)
    expect(result?.deletedPendingExtraction).toEqual(pending)
  }
})

it('commitReview on an empty extraction finalizes the entry and writes no records', async () => {
  for (const weather of [0, null]) {
    const { db, entry, crop, seed, commit } = await reviewFixture(weather)
    await seed([])
    await commit()
    const stored = await db.get('journalEntries', entry.id)
    expect(stored?.extractionReviewedAt).toEqual(expect.stringMatching(/.+/))
    if (weather === null) expect(stored?.needsSync).toBe(1)
    else expect(stored).not.toHaveProperty('needsSync')
    expect(await getPendingExtractionByEntryId(entry.id, db)).toBeUndefined()
    expect(await db.getAll('cropEvents')).toEqual([])
    expect(await db.getAll('generalNotes')).toEqual([])
    expect(await db.getAll('cropTypes')).toEqual([crop])
    expect(await db.getAll('reviewOutcomes')).toEqual([])
  }
})

it('a failed write in commitReview rolls back every write in the transaction', async () => {
  const { db, entry, crop, card, seed, commit } = await reviewFixture(18)
  const pending = await seed([card('event'), card('note', 'general'), card('tip', 'lesson')])
  const original = IDBObjectStore.prototype.delete
  const deletion = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(
    function (this: IDBObjectStore, key) {
      if (this.name === 'pendingExtractions') throw new Error('Forced deletion failure')
      return original.call(this, key)
    },
  )
  try {
    await expect(Promise.resolve(commit())).rejects.toThrow()
    expect(deletion).toHaveBeenCalledWith(entry.id)
  } finally {
    deletion.mockRestore()
  }
  expect(await db.getAll('cropEvents')).toEqual([])
  expect(await db.getAll('generalNotes')).toEqual([])
  expect(await db.getAll('reviewOutcomes')).toEqual([])
  expect(await db.getAll('cropTypes')).toEqual([crop])
  expect(await getPendingExtractionByEntryId(entry.id, db)).toEqual(pending)
  const stored = await db.get('journalEntries', entry.id)
  expect(stored).toEqual(entry)
  expect(stored).not.toHaveProperty('extractionReviewedAt')
})

it('getCropEventsByEntryId excludes events with a null entryId', async () => {
  const db = await freshDb()
  const linked = await createCropEvent(cropEventInput, db)
  const manual = await createCropEvent({ ...cropEventInput, entryId: null, type: 'sown' }, db)
  const other = await createCropEvent({ ...cropEventInput, entryId: 'entry-2' }, db)
  expect(await getCropEventById(manual.id, db)).toHaveProperty('entryId', null)
  expect(await gardenDb.getCropEventsByEntryId(cropEventInput.entryId, db)).toEqual([linked])
  expect(await gardenDb.getCropEventsByEntryId('entry-2', db)).toEqual([other])
})

describe('event cover photos', () => {
  async function fixture() {
    const db = await freshDb()
    const createdAt = '2026-05-01T12:00:00Z'
    const plant = (cropTypeId: string, label: string) => createCropInstance({
      cropTypeId, label, year: 2026, source: { type: 'seed' }, createdAt,
    }, db)
    const north = await plant('tomato', 'North')
    const south = await plant('tomato', 'South')
    const pepper = await plant('pepper', 'West')
    const photo = (text: string) => createEntryPhoto({
      entryId: cropEventInput.entryId, data: new Blob([text], { type: 'image/png' }), createdAt,
    }, db)
    const add = (cropInstanceId: string, date: string, ...photos: string[]) =>
      createCropEvent({ ...cropEventInput, cropInstanceId, date, photos }, db)
    return { db, north, south, pepper, photo, add }
  }

  it("createCropEvent accepts type 'photo' and reads it back", async () => {
    const { db, north, photo } = await fixture()
    const image = await photo('flowers')
    const event = await createCropEvent({
      ...cropEventInput, cropInstanceId: north.id, type: 'photo', photos: [image.id],
    }, db)
    expect(await getCropEventById(event.id, db)).toMatchObject({ type: 'photo', photos: [image.id] })
  })

  it("getLatestPhotoByCropType returns the newest photo-carrying event's photo across the crop type's instances", async () => {
    const { db, north, south, pepper, photo, add } = await fixture()
    const first = await photo('first')
    const second = await photo('second')
    await add(south.id, '2026-06-04', first.id, second.id)
    await add(north.id, '2026-06-01', (await photo('older')).id)
    await add(north.id, '2026-06-05')
    await add(pepper.id, '2026-06-06', (await photo('pepper')).id)
    const cover = await getLatestPhotoByCropType(north.cropTypeId, db)
    expect(cover?.id).toBe(first.id)
    expect(await cover?.data.text()).toBe('first')
    await add(north.id, '2026-06-07', second.id)
    expect((await getLatestPhotoByCropType(north.cropTypeId, db))?.id).toBe(second.id)
  })

  it('getLatestPhotoByCropType returns null when no event carries a photo', async () => {
    const { db, north, photo, add } = await fixture()
    await add(north.id, '2026-06-01')
    // A stale tag alone must never qualify a photo as a cover.
    const image = await photo('unassigned')
    const stored = await db.get('entryPhotos', image.id)
    const tagged = { ...stored!, cropTypeIds: [north.cropTypeId] }
    await db.put('entryPhotos', tagged)
    expect(await getLatestPhotoByCropType('unknown', db)).toBeNull()
    expect(await getLatestPhotoByCropType(north.cropTypeId, db)).toBeNull()
  })

  it('getLatestPhotoByInstance returns null when the instance has no photo-carrying events', async () => {
    const { db, north, south, photo, add } = await fixture()
    await add(south.id, '2026-06-01', (await photo('south')).id)
    await add(north.id, '2026-06-02')
    expect(await gardenDb.getLatestPhotoByInstance(north.id, db)).toBeNull()
  })

  it('getLatestPhotoByInstance returns the most recent photo for the instance', async () => {
    const { db, north, south, photo, add } = await fixture()
    const first = await photo('north')
    await add(north.id, '2026-06-02', first.id, (await photo('second')).id)
    await add(north.id, '2026-06-01', (await photo('older')).id)
    await add(north.id, '2026-06-03')
    await add(south.id, '2026-06-04', (await photo('south')).id)
    const cover = await gardenDb.getLatestPhotoByInstance(north.id, db)
    expect(cover?.id).toBe(first.id)
    expect(await cover?.data.text()).toBe('north')
  })

  it('createEntryPhoto stores no cropTypeIds', async () => {
    const { db } = await fixture()
    expectTypeOf<gardenDb.EntryPhoto>().not.toHaveProperty('cropTypeIds')
    const image = await createEntryPhoto({
      entryId: 'entry', data: new Blob(['photo']), createdAt: '2026-06-01T12:00:00Z',
    }, db)
    const stored = await db.get('entryPhotos', image.id)
    expect(stored?.id).toBe(image.id)
    expect(stored).not.toHaveProperty('cropTypeIds')
    const [read] = await getEntryPhotosByEntry('entry', db)
    expect(read.id).toBe(image.id)
    expect(read).not.toHaveProperty('cropTypeIds')
  })

  it('createCropEvent derives cropTypeId from the instance', async () => {
    const { db, pepper, add } = await fixture()
    const event = await add(pepper.id, '2026-06-01')
    expect(event).toMatchObject({ cropTypeId: pepper.cropTypeId })
    expect(await getCropEventById(event.id, db)).toEqual(event)
    expect(await db.getAllFromIndex('cropEvents', 'by-cropTypeId', pepper.cropTypeId)).toEqual([event])
  })
})
