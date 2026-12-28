/// <reference types="vite/client" />

import { expect, it } from 'vitest'
import type { CropEvent, CropInstance } from '../db'

type Source = CropInstance['source']
const modules = import.meta.glob<{
  seasonSummary(source: Source, events: CropEvent[]): { label: string; date: string }[]
}>('../timeline/seasonSummary.ts', { eager: true })

function summary(source: Source, ...events: CropEvent[]) {
  const compute = modules['../timeline/seasonSummary.ts']?.seasonSummary
  expect(compute).toBeTypeOf('function')
  return compute(source, events)
}

function event(type: CropEvent['type'], date: string): CropEvent {
  return {
    id: type + date, entryId: 'entry', cropInstanceId: 'plant', date, year: 2026,
    type, notes: '', resolved: false, linkedProblemId: null, photos: [],
    weatherC: null, weatherIcon: null,
  }
}

const seed: Source = { type: 'seed' }
const nursery: Source = { type: 'nursery', name: 'Greenhouse' }
const pickup = event('nursery_pickup', '2026-05-01')
const transplant = event('transplanted', '2026-05-08')
const sow = event('sown', '2026-03-10')
const early = event('harvest', '2026-07-12')
const late = event('harvest', '2026-09-04')
const harvested = [
  { label: 'First harvest', date: early.date },
  { label: 'Last harvest', date: late.date },
]
const missing = [
  { label: 'First harvest', date: '—' },
  { label: 'Last harvest', date: '—' },
]
const picked = { label: 'Picked up', date: pickup.date }
const planted = { label: 'Transplanted', date: transplant.date }
const sowed = { label: 'Sowed', date: sow.date }

it('same-day pickup and transplant omits the Transplanted box', () => {
  expect(summary(nursery, late, pickup, event('transplanted', pickup.date), early))
    .toEqual([picked, ...harvested])
})

it('different-day pickup and transplant shows the Transplanted box', () => {
  expect(summary(nursery, late, transplant, pickup, early))
    .toEqual([picked, planted, ...harvested])
})

it('from-seed shows Sowed then optional Transplanted', () => {
  expect(summary(seed, late, sow, early, transplant)).toEqual([sowed, planted, ...harvested])
  expect(summary(seed, late, sow, early)).toEqual([sowed, ...harvested])
})

it('no planting event omits the origin box for either source', () => {
  for (const source of [seed, nursery]) {
    expect(summary(source, late, early)).toEqual(harvested)
  }
})

it('no events returns an empty summary', () => {
  expect(summary(seed)).toEqual([])
})

it('harvest boxes always render with — for missing harvest dates', () => {
  expect(summary(seed, early)).toEqual([harvested[0], missing[1]])
  expect(summary(seed, sow)).toEqual([sowed, ...missing])
})

it('source type selects the layout regardless of which planting events exist', () => {
  expect(summary(seed, pickup)).toEqual(missing)
  expect(summary(nursery, sow)).toEqual(missing)
})
