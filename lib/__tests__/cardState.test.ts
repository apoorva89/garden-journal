/// <reference types="vite/client" />

import { expect, it } from 'vitest'
import type { EventReview } from '../db'

interface CardStatePredicates {
  reviewOutcomeValue(review: EventReview): string
  effectiveEvent(
    review: Omit<EventReview, 'extracted'> & { extracted: EventReview['extracted'] | null },
  ): Partial<NonNullable<EventReview['extracted']>>
  canConfirm(review: EventReview): boolean
  isReviewComplete(events: EventReview[]): boolean
}

// Allow the assertions to run before the planned module exists.
const modules = import.meta.glob<CardStatePredicates>('../review/cardState.ts', { eager: true })
const { canConfirm, effectiveEvent, isReviewComplete, reviewOutcomeValue } = modules['../review/cardState.ts'] ?? {}

function review(
  eventType: NonNullable<EventReview['extracted']>['eventType'] = 'observation',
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

it('effectiveEvent overlays edits over extracted and handles a null extracted', () => {
  const card = review()
  const eventType = { eventType: 'lesson' } as const
  const notes = { notes: 'A lesson from the garden' }

  expect(effectiveEvent?.(card)).toEqual(card.extracted)
  expect(effectiveEvent?.({ ...card, edits: eventType })).toEqual({ ...card.extracted, ...eventType })
  expect(effectiveEvent?.({ ...card, edits: notes })).toEqual({ ...card.extracted, ...notes })
  expect(effectiveEvent?.({ ...card, edits: { ...eventType, ...notes } }))
    .toEqual({ ...card.extracted, ...eventType, ...notes })
  expect(effectiveEvent?.({ ...card, extracted: null, edits: { ...eventType, ...notes } }))
    .toEqual({ ...eventType, ...notes })
})

it('canConfirm uses the effective event type', () => {
  expect(canConfirm?.({ ...review('general'), edits: { eventType: 'observation' } })).toBe(false)
  expect(canConfirm?.({ ...review('observation', 'tomato'), edits: { eventType: 'general' } })).toBe(true)
})

it('effective treatment does not require a Problem; other confirm rules still apply', () => {
  const card: EventReview = {
    ...review('observation', 'tomato'),
    edits: { eventType: 'treatment' },
    resolvedInstanceId: 'tomato-instance',
  }
  const extracted = { ...review('treatment', 'tomato'), resolvedInstanceId: 'tomato-instance' }
  const manual = { ...card, extracted: null, edits: { ...card.edits, notes: 'Applied neem' } }
  for (const candidate of [extracted, card, manual]) {
    const linked = { ...candidate, resolvedLinkedProblemId: 'problem' }
    expect.soft(canConfirm(candidate)).toBe(true)
    expect(canConfirm({ ...candidate, resolvedCropTypeId: null })).toBe(false)
    expect(canConfirm({ ...candidate, resolvedInstanceId: null })).toBe(false)
    expect(canConfirm({ ...linked, resolvedCropTypeId: null })).toBe(false)
    expect(canConfirm({ ...linked, resolvedInstanceId: null })).toBe(false)
    expect(canConfirm(linked)).toBe(true)
  }
  expect(canConfirm({ ...manual, resolvedLinkedProblemId: 'problem', edits: card.edits })).toBe(false)
  expect(canConfirm({ ...extracted, edits: { eventType: 'observation' } })).toBe(true)
})

it('canConfirm gates a manually added card on event type and notes', () => {
  const manual = { ...review(), extracted: null }
  const resolved = { ...manual, resolvedCropTypeId: 'tomato', resolvedInstanceId: 'tomato-instance' }
  const notes = 'New leaves'
  const observation = { eventType: 'observation', notes } as const

  expect(canConfirm({ ...manual, edits: { notes } })).toBe(false)
  expect(canConfirm({ ...manual, edits: { eventType: 'general', notes } })).toBe(true)
  expect(canConfirm({ ...manual, edits: observation })).toBe(false)
  expect(canConfirm({ ...resolved, edits: observation })).toBe(true)
  expect(canConfirm({ ...resolved, edits: { eventType: 'treatment', notes } })).toBe(true)
  expect(canConfirm({ ...manual, edits: { eventType: 'lesson', notes } })).toBe(true)
  expect(canConfirm({ ...review('general'), edits: { notes: '' } })).toBe(true)
  expect.soft(canConfirm({ ...manual, edits: { eventType: 'general' } })).toBe(false)
  for (const blank of ['', ' \t\n ']) {
    expect.soft(canConfirm({ ...manual, edits: { eventType: 'general', notes: blank } })).toBe(false)
  }
})

it('reviewOutcomeValue derives the outcome from status, extracted, and edits', () => {
  const confirmed = review('general', null, 'confirmed')
  const edited = { ...confirmed, edits: { notes: 'Changed' } }
  expect(reviewOutcomeValue?.({ ...edited, status: 'dismissed' })).toBe('dismissed')
  expect(reviewOutcomeValue?.({ ...edited, extracted: null })).toBe('added_manually')
  expect(reviewOutcomeValue?.(edited)).toBe('confirmed_after_edit')
  expect(reviewOutcomeValue?.(confirmed)).toBe('confirmed_as_is')
})

it('reviewOutcomeValue rejects a pending card', () => {
  expect(() => reviewOutcomeValue(review('general', null, 'pending'))).toThrow(
    'Cannot record an outcome for a pending card',
  )
})
