import type { EventReview } from '@/lib/db'

export function effectiveEvent({ extracted, edits }: EventReview) {
  return { ...extracted, ...edits }
}

export function canConfirm(review: EventReview): boolean {
  const { eventType, notes } = effectiveEvent(review)
  if (review.extracted === null && !notes?.trim()) return false
  if (!eventType || (eventType === 'treatment' && review.resolvedLinkedProblemId === null)) return false
  return eventType === 'general' || eventType === 'lesson' ||
    (review.resolvedCropTypeId !== null && review.resolvedInstanceId !== null)
}

export function isReviewComplete(events: EventReview[]): boolean {
  return events.every((review) => review.status !== 'pending')
}
