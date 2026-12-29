import type { CropInstance, EventReview, PendingExtraction } from './db'
import { effectiveEvent } from './review/cardState'

export function missingInstanceCrop(review: EventReview): string | null {
  const { eventType } = effectiveEvent(review)
  return eventType && eventType !== 'general' && eventType !== 'lesson' && review.resolvedInstanceId === null
    ? review.resolvedCropTypeId
    : null
}

export function resolvedYear(review: EventReview): number {
  return Number(review.resolvedDate.slice(0, 4))
}

export function resolveInstances(
  extraction: PendingExtraction,
  instances: CropInstance[],
  cropChange?: { reviewId: string; year: number },
): PendingExtraction {
  const events = extraction.events.map((review) => {
    const changedCrop = cropChange?.reviewId === review.id
    const cropTypeId = missingInstanceCrop(review)
    if (cropTypeId === null) return review
    const year = changedCrop ? cropChange.year : resolvedYear(review)
    const matches = instances.filter((instance) =>
      instance.cropTypeId === cropTypeId && instance.year === year,
    )
    return matches.length === 1 ? { ...review, resolvedInstanceId: matches[0].id } : review
  })
  return events.some((review, index) => review !== extraction.events[index])
    ? { ...extraction, events }
    : extraction
}
