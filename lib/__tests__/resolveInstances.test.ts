/// <reference types="vite/client" />

import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, it } from 'vitest'
import type { CropInstance, PendingExtraction } from '../db'
import { effectiveEvent } from '../review/cardState'

type Resolver = (pending: PendingExtraction, instances: CropInstance[]) => PendingExtraction

// Before extraction, exercise the actual private functions with their real dependency.
function inlineResolver(): Resolver {
  const source = readFileSync('app/(tabs)/journal/sync/SyncReview.tsx', 'utf8')
  const helpers = source.slice(source.indexOf('function missingInstanceCrop('), source.indexOf('interface ReviewData'))
  const js = ts.transpile(helpers, { target: ts.ScriptTarget.ES2022 })
  return new Function('effectiveEvent', js + '\nreturn resolveInstances')(effectiveEvent)
}

const modules = import.meta.glob<{ resolveInstances: Resolver }>('../resolveInstances.ts', { eager: true })
const resolveInstances = modules['../resolveInstances.ts']?.resolveInstances ?? inlineResolver()

const roma: CropInstance = {
  id: 'roma', cropTypeId: 'tomato', year: 2026, label: 'North bed', variety: 'Roma',
  source: { type: 'seed' }, createdAt: '2026-03-01T12:00:00Z',
}
const unrelated = [
  { ...roma, id: 'old', year: 2025 },
  { ...roma, id: 'other', cropTypeId: 'pepper' },
]

function pending(): PendingExtraction {
  return {
    entryId: 'entry', usage: null, createdAt: '2026-06-01T12:00:00Z',
    events: ['First flower', 'More buds'].map(notes => ({
      id: notes, status: 'pending', resolvedCropTypeId: 'tomato', resolvedDate: '2026-06-01',
      resolvedInstanceId: null, resolvedLinkedProblemId: null,
      extracted: {
        eventType: 'observation', notes, matchedRosterName: 'Tomato', linkedProblemRef: null,
        eventDate: null, nurseryName: null, variety: null,
      },
    })),
  }
}

it('one matching instance is auto-selected', () => {
  expect(resolveInstances(pending(), [...unrelated, roma]).events.map(e => e.resolvedInstanceId))
    .toEqual([roma.id, roma.id])
})

it('multiple matching instances are not auto-selected', () => {
  const second = { ...roma, id: 'cherry', variety: 'Cherry' }
  expect(resolveInstances(pending(), [second, ...unrelated, roma]).events).toEqual(pending().events)
})

it('no matching instance leaves the card unresolved', () => {
  expect(resolveInstances(pending(), unrelated).events).toEqual(pending().events)
})
