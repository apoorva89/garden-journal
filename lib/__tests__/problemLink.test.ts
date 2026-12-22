/// <reference types="vite/client" />

import { expect, it } from 'vitest'
import type { CropEvent } from '../db'

type Problem = CropEvent & { resolvedCropTypeId: string | null }
const modules = import.meta.glob<{
  orderProblemsForLink(problems: Problem[], selected?: string | null): Problem[]
}>('../review/problemLink.ts', { eager: true })

it('orderProblemsForLink puts same-crop problems first and is stable', () => {
  const order = modules['../review/problemLink.ts']?.orderProblemsForLink
  expect(order).toBeTypeOf('function')
  const problems = ['pea', 'tomato', null, 'tomato', 'bean'].map((resolvedCropTypeId, i): Problem => ({
    id: String(i), resolvedCropTypeId, cropInstanceId: 'instance-' + i, entryId: 'entry',
    date: '2026-05-01', year: 2026, type: 'problem', notes: 'Spots', resolved: false,
    linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null,
  }))
  const original = [...problems]
  const [pea, first, missing, second, bean] = original
  expect(order(problems, 'tomato')).toEqual([first, second, pea, missing, bean])
  expect(problems).toEqual(original)
  for (const result of [order(problems, null), order(problems)]) {
    expect(result).toEqual(original)
    result.pop()
    expect(problems).toEqual(original)
  }
})
