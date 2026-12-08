/// <reference types="vite/client" />

import { expect, it } from 'vitest'
import type { EventReview } from '../db'

interface CardStatePredicates {
  canConfirm(review: EventReview): boolean
  isReviewComplete(events: EventReview[]): boolean
}

// Allow the assertions to run before the planned module exists.
const modules = import.meta.glob<CardStatePredicates>('../review/cardState.ts', { eager: true })
const { canConfirm, isReviewComplete } = modules['../review/cardState.ts'] ?? {}

function review(
  eventType: EventReview['extracted']['eventType'] = 'observation',
  resolvedCropTypeId: string | null = null,
  status: EventReview['status'] = 'pending',
): EventReview {
  return {
    id: status,
    status,
    resolvedCropTypeId,
    resolvedInstanceId: null,
    resolvedLinkedProblemId: null,
    resolvedDate: '2026-06-01',
    extracted: {
      eventType, notes: 'Garden notes', matchedRosterName: null, linkedProblemRef: null,
      eventDate: null, nurseryName: null, variety: null,
    },
  }
}

it('canConfirm follows D-094/D-095 across event type and crop combinations', () => {
  expect(canConfirm?.(review('general'))).toBe(true)
  expect(canConfirm?.(review('lesson'))).toBe(true)
  expect(canConfirm?.(review('lesson', 'tomato'))).toBe(true)
  const unresolvedCrop = review('observation')
  expect(canConfirm?.(unresolvedCrop)).toBe(false)
  expect(canConfirm?.({ ...unresolvedCrop, resolvedInstanceId: 'tomato-instance' })).toBe(false)
  const observation = review('observation', 'tomato')
  expect(canConfirm?.(observation)).toBe(false)
  expect(canConfirm?.({ ...observation, resolvedInstanceId: 'tomato-instance' })).toBe(true)
})

it('isReviewComplete is false with any pending card and true when all are decided', () => {
  const pending = review()
  const confirmed = review('observation', 'tomato', 'confirmed')
  const dismissed = review('observation', null, 'dismissed')

  expect(isReviewComplete?.([confirmed, pending, dismissed])).toBe(false)
  expect(isReviewComplete?.([pending])).toBe(false)
  expect(isReviewComplete?.([confirmed])).toBe(true)
  expect(isReviewComplete?.([dismissed])).toBe(true)
  expect(isReviewComplete?.([confirmed, dismissed])).toBe(true)
  expect(isReviewComplete?.([])).toBe(true)
})
