'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { SYNC_FRAGMENT, useSyncFragment } from '@/components/journal/syncFragment'
import {
  getJournalEntryById,
  getPendingExtractionByEntryId,
  getAllCropTypes,
  getCropEventById,
  savePendingExtraction,
} from '@/lib/db'
import type { CardStatus, JournalEntry, PendingExtraction, CropType, CropEvent } from '@/lib/db'
import { canConfirm, isReviewComplete } from '@/lib/review/cardState'

const cardButtonClass = 'min-h-11 rounded-full border border-bone px-4 text-sm font-medium disabled:opacity-50'

function formatEventType(eventType: string): string {
  return eventType.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

interface ReviewData {
  entry: JournalEntry
  extraction: PendingExtraction
  cropTypes: CropType[]
  problemsById: Map<string, CropEvent>
}

export default function SyncReview() {
  const id = useSearchParams().get('id')
  const fromSync = useSyncFragment()
  return <EntryReview key={id} id={id} fromSync={fromSync} />
}

function EntryReview({ id, fromSync }: { id: string | null; fromSync: boolean }) {
  const [data, setData] = useState<ReviewData | null>(null)
  const [empty, setEmpty] = useState(!id)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    const entryId = id
    let cancelled = false
    async function load() {
      const [entry, extraction] = await Promise.all([
        getJournalEntryById(entryId),
        getPendingExtractionByEntryId(entryId),
      ])
      if (cancelled) return
      if (!entry || !extraction) {
        setEmpty(true)
        return
      }
      const cropTypes = await getAllCropTypes()
      const problemIds = Array.from(
        new Set(extraction.events.map((r) => r.resolvedLinkedProblemId).filter(Boolean) as string[])
      )
      const problemEntries = await Promise.all(problemIds.map((pid) => getCropEventById(pid)))
      if (cancelled) return
      const problemsById = new Map<string, CropEvent>()
      for (let i = 0; i < problemIds.length; i++) {
        const p = problemEntries[i]
        if (p) problemsById.set(problemIds[i], p)
      }
      setData({ entry, extraction, cropTypes, problemsById })
    }
    load()
    return () => { cancelled = true }
  }, [id])

  if (empty) {
    return (
      <div className="flex flex-col items-center gap-4 p-8 text-ink">
        <p>No extraction to review</p>
        <Link href="/journal">Back to Journal</Link>
      </div>
    )
  }

  if (!data) return null

  const { entry, extraction, cropTypes, problemsById } = data
  const cropNameById = new Map(cropTypes.map((c) => [c.id, c.name]))

  async function updateStatus(reviewId: string, status: CardStatus) {
    if (saving) return
    setSaving(true)
    setSaveFailed(false)
    try {
      const saved = await savePendingExtraction({
        ...extraction,
        events: extraction.events.map((review) =>
          review.id === reviewId ? { ...review, status } : review,
        ),
      })
      setData({ entry, extraction: saved, cropTypes, problemsById })
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="p-4 flex flex-col gap-4 text-ink">
      <Link
        href={fromSync ? `/journal${SYNC_FRAGMENT}` : '/journal'}
        className="inline-flex min-h-11 self-start items-center font-medium underline"
      >
        {fromSync ? 'Back to Sync' : 'Back to Journal'}
      </Link>
      <p className="whitespace-pre-wrap">{entry.text}</p>
      {extraction.events.map((review) => {
        const cropName = review.resolvedCropTypeId
          ? (cropNameById.get(review.resolvedCropTypeId) ?? 'General')
          : 'General'
        const problem = review.resolvedLinkedProblemId
          ? problemsById.get(review.resolvedLinkedProblemId)
          : undefined
        return (
          <article key={review.id} className="border border-bone rounded bg-surface p-3 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span>{cropName}</span>
              <span className="rounded px-1 text-xs bg-weather text-forest">{formatEventType(review.extracted.eventType)}</span>
            </div>
            <p>{review.extracted.notes}</p>
            {problem && <p className="text-sm text-muted">{problem.notes}</p>}
            <p className="capitalize text-sm text-muted">{review.status}</p>
            <div className="flex flex-wrap gap-2">
              {review.status === 'pending' ? (
                <>
                  <button
                    type="button"
                    className={cardButtonClass}
                    disabled={saving || !canConfirm(review)}
                    onClick={() => updateStatus(review.id, 'confirmed')}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className={cardButtonClass}
                    disabled={saving}
                    onClick={() => updateStatus(review.id, 'dismissed')}
                  >
                    Dismiss
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={cardButtonClass}
                  aria-label={review.status === 'confirmed' ? 'Undo confirmation' : 'Undo dismissal'}
                  disabled={saving}
                  onClick={() => updateStatus(review.id, 'pending')}
                >
                  Undo
                </button>
              )}
            </div>
          </article>
        )
      })}
      {saveFailed && <p role="alert">Could not save the card status. Try again.</p>}
      <button
        type="button"
        className="min-h-11 rounded-full bg-leaf px-4 text-sm font-semibold text-surface disabled:opacity-50"
        disabled={saving || !isReviewComplete(extraction.events)}
      >
        Done
      </button>
    </div>
  )
}
