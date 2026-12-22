import type { EventReview, ReviewOutcomeValue } from '@/lib/db'

export function effectiveEvent({ extracted, edits }: EventReview) {
  return { ...extracted, ...edits }
}

export function canConfirm(review: EventReview): boolean {
  const { eventType, notes } = effectiveEvent(review)
  if (review.extracted === null && !notes?.trim()) return false
  if (!eventType) return false
  return eventType === 'general' || eventType === 'lesson' ||
    (review.resolvedCropTypeId !== null && review.resolvedInstanceId !== null)
}

export function isReviewComplete(events: EventReview[]): boolean {
  return events.every((review) => review.status !== 'pending')
}

export function reviewOutcomeValue({ status, extracted, edits }: EventReview): ReviewOutcomeValue {
  if (status === 'pending') throw new Error('Cannot record an outcome for a pending card')
  if (status === 'dismissed') return 'dismissed'
  if (extracted === null) return 'added_manually'
  return edits ? 'confirmed_after_edit' : 'confirmed_as_is'
}
