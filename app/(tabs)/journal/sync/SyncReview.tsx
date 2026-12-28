'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { nanoid } from 'nanoid'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import EditEvent from '@/components/journal/EditEvent'
import InstanceQuickCreate from '@/components/crops/InstanceQuickCreate'
import { SYNC_FRAGMENT, useSyncFragment } from '@/components/journal/syncFragment'
import {
  commitReview,
  getJournalEntryById,
  getPendingExtractionByEntryId,
  getAllCropTypes,
  getCropEventById,
  getCropInstanceById,
  getCropInstancesByType,
  savePendingExtraction,
} from '@/lib/db'
import type { CardStatus, JournalEntry, PendingExtraction, CropType, CropEvent, CropInstance, EventReview } from '@/lib/db'
import { canConfirm, effectiveEvent, isReviewComplete } from '@/lib/review/cardState'

const cardButtonClass = 'min-h-11 rounded-full border border-bone px-4 text-sm font-medium disabled:opacity-50'

function formatEventType(eventType: string): string {
  return eventType.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

function missingInstanceCrop(review: EventReview): string | null {
  const { eventType } = effectiveEvent(review)
  return eventType && eventType !== 'general' && eventType !== 'lesson' && review.resolvedInstanceId === null
    ? review.resolvedCropTypeId
    : null
}

function resolvedYear(review: EventReview): number {
  return Number(review.resolvedDate.slice(0, 4))
}

function resolveInstances(
  extraction: PendingExtraction,
  instances: CropInstance[],
  cropChange?: { reviewId: string; year: number },
): PendingExtraction {
  const ordered = [...instances].sort((a, b) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt) || (a.id < b.id ? -1 : Number(a.id > b.id)),
  )
  const events = extraction.events.map((review) => {
    const changedCrop = cropChange?.reviewId === review.id
    const cropTypeId = missingInstanceCrop(review)
    if (cropTypeId === null) return review
    const year = changedCrop ? cropChange.year : resolvedYear(review)
    const match = ordered.find((instance) =>
      instance.cropTypeId === cropTypeId && instance.year === year,
    )
    return match ? { ...review, resolvedInstanceId: match.id } : review
  })
  return events.some((review, index) => review !== extraction.events[index])
    ? { ...extraction, events }
    : extraction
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
  const router = useRouter()
  const returnHref = fromSync ? `/journal${SYNC_FRAGMENT}` : '/journal'
  const [markResolved, setMarkResolved] = useState(new Set<string>())
  const [commitFailed, setCommitFailed] = useState(false)
  const [data, setData] = useState<ReviewData | null>(null)
  const [empty, setEmpty] = useState(!id)
  const [loadFailed, setLoadFailed] = useState(false)
  const [editing, setEditing] = useState<{ id: string; draft?: EventReview } | null>(null)
  const [quickCreateId, setQuickCreateId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const fetchedInstanceIds = useRef(new Set<string>())
  const [instancesById, setInstancesById] = useState(() => new Map<string, CropInstance>())

  const watchDraftDialog = useCallback((article: HTMLElement | null) => {
    const dialog = article?.querySelector('dialog')
    if (!dialog) return
    function discardClosedDraft() {
      // Effect cleanup can queue a close before the dialog reopens.
      if (!dialog?.open) setEditing(null)
    }
    dialog.addEventListener('close', discardClosedDraft)
    return () => dialog.removeEventListener('close', discardClosedDraft)
  }, [])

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
      const problemIds = Array.from(
        new Set(extraction.events.map((r) => r.resolvedLinkedProblemId).filter(Boolean) as string[])
      )
      const cropIds = new Set(extraction.events.map(missingInstanceCrop).filter((cropId) => cropId !== null))
      const [cropTypes, problemEntries, instancesByCrop] = await Promise.all([
        getAllCropTypes(),
        Promise.all(problemIds.map((pid) => getCropEventById(pid))),
        Promise.all(Array.from(cropIds, (cropId) => getCropInstancesByType(cropId))),
      ])
      if (cancelled) return
      const problemsById = new Map<string, CropEvent>()
      for (let i = 0; i < problemIds.length; i++) {
        const p = problemEntries[i]
        if (p) problemsById.set(problemIds[i], p)
      }
      const resolved = resolveInstances(extraction, instancesByCrop.flat())
      if (resolved !== extraction) await savePendingExtraction(resolved)
      if (!cancelled) setData({ entry, extraction: resolved, cropTypes, problemsById })
    }
    load().catch(() => {
      if (!cancelled) setLoadFailed(true)
    })
    return () => { cancelled = true }
  }, [id])

  useEffect(() => {
    const events = data?.extraction.events
    if (!events) return
    const idsToFetch = events
      .map((r) => r.resolvedInstanceId)
      .filter((id): id is string => id !== null && !fetchedInstanceIds.current.has(id))
    if (idsToFetch.length === 0) return
    idsToFetch.forEach((id) => fetchedInstanceIds.current.add(id))
    let cancelled = false
    Promise.all(idsToFetch.map((id) => getCropInstanceById(id))).then((fetched) => {
      if (cancelled) return
      setInstancesById((prev) => {
        const next = new Map(prev)
        for (let i = 0; i < idsToFetch.length; i++) {
          const inst = fetched[i]
          if (inst) next.set(idsToFetch[i], inst)
        }
        return next
      })
    })
    return () => { cancelled = true }
  }, [data?.extraction.events])

  if (empty) {
    return (
      <div className="flex flex-col items-center gap-4 p-8 text-ink">
        <p>No extraction to review</p>
        <Link href="/journal">Back to Journal</Link>
      </div>
    )
  }

  if (loadFailed) {
    return <p role="alert" className="p-4">Could not load the review. Reload to try again.</p>
  }

  if (!data) return null

  const { entry, extraction, cropTypes, problemsById } = data
  const cropNameById = new Map(cropTypes.map((c) => [c.id, c.name]))
  const entryYear = Number(entry.date.slice(0, 4))

  const cards = editing?.draft ? [...extraction.events, editing.draft] : extraction.events

  function selectResolution(reviewId: string, checked: boolean) {
    setMarkResolved((current) => {
      const next = new Set(current)
      if (checked) next.add(reviewId)
      else next.delete(reviewId)
      return next
    })
  }

  async function finishReview() {
    if (saving || !isReviewComplete(cards)) return
    setSaving(true)
    setSaveFailed(false)
    setCommitFailed(false)
    try {
      await commitReview(entry.id, markResolved)
    } catch {
      setCommitFailed(true)
      setSaving(false)
      return
    }
    router.replace(returnHref)
  }

  function addMissedEvent() {
    const draft: EventReview = {
      id: nanoid(),
      status: 'pending',
      extracted: null,
      resolvedCropTypeId: null,
      resolvedInstanceId: null,
      resolvedLinkedProblemId: null,
      resolvedDate: entry.date,
    }
    setCommitFailed(false)
    setEditing({ id: draft.id, draft })
  }

  async function updateStatus(reviewId: string, status: CardStatus) {
    if (saving) return
    setSaving(true)
    setSaveFailed(false)
    setCommitFailed(false)
    try {
      // Uses extraction.events (not cards) so an unsaved draft is never persisted
      // by a status action — the draft must go through saveEdit first.
      const saved = await savePendingExtraction({
        ...extraction,
        events: extraction.events.map((review) =>
          review.id === reviewId ? { ...review, status } : review,
        ),
      })
      if (status === 'pending') selectResolution(reviewId, false)
      setData({ entry, extraction: saved, cropTypes, problemsById })
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  async function saveEdit(previous: EventReview, edited: EventReview, problem?: CropEvent) {
    const cropChanged = edited.resolvedCropTypeId !== previous.resolvedCropTypeId
    const { eventType } = effectiveEvent(edited)
    const clearInstance = cropChanged || eventType === 'general' || eventType === 'lesson'
    const updatedReview = clearInstance ? { ...edited, resolvedInstanceId: null } : edited
    const updated = {
      ...extraction,
      events: cards.map((review) => review.id === edited.id ? updatedReview : review),
    }
    const cropId = missingInstanceCrop(updatedReview)
    const resolved = cropId !== null && (cropChanged || missingInstanceCrop(previous) === null)
      ? resolveInstances(
        updated,
        await getCropInstancesByType(cropId),
        cropChanged ? { reviewId: edited.id, year: entryYear } : undefined,
      )
      : updated
    const saved = await savePendingExtraction(resolved)
    setCommitFailed(false)
    selectResolution(edited.id, false)
    const updatedProblems = new Map(problemsById)
    if (problem) updatedProblems.set(problem.id, problem)
    setData({ entry, extraction: saved, cropTypes, problemsById: updatedProblems })
    if (cropChanged && quickCreateId === edited.id) setQuickCreateId(null)
    setEditing(null)
  }

  return (
    <div className="p-4 flex flex-col gap-4 text-ink">
      <Link
        href={returnHref}
        className="inline-flex min-h-11 self-start items-center font-medium underline"
      >
        {fromSync ? 'Back to Sync' : 'Back to Journal'}
      </Link>
      <p className="whitespace-pre-wrap">{entry.text}</p>
      {cards.map((review) => {
        const { eventType, notes, variety, nurseryName } = effectiveEvent(review)
        const resolvedCropName = review.resolvedCropTypeId === null
          ? undefined
          : cropNameById.get(review.resolvedCropTypeId)
        const cropName = resolvedCropName ?? 'General'
        const problem = review.resolvedLinkedProblemId
          ? problemsById.get(review.resolvedLinkedProblemId)
          : undefined
        const resolvedInstance = review.resolvedInstanceId !== null
          ? instancesById.get(review.resolvedInstanceId) ?? null
          : null
        return (
          <article
            key={review.id}
            className="border border-bone rounded bg-surface p-3 flex flex-col gap-2"
            ref={editing?.draft === review ? watchDraftDialog : undefined}
          >
            <div className="flex items-center gap-2">
              <span>{cropName}</span>
              <span className="rounded px-1 text-xs bg-weather text-forest">{eventType && formatEventType(eventType)}</span>
            </div>
            {resolvedInstance && (
              <p className="text-sm text-muted">{resolvedInstance.variety} · {resolvedInstance.year}</p>
            )}
            <p>{notes}</p>
            {problem && <p className="text-sm text-muted">{problem.notes}</p>}
            <p className="capitalize text-sm text-muted">{review.status}</p>
            {review.status === 'confirmed' && eventType === 'treatment' && review.resolvedLinkedProblemId !== null && (
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={markResolved.has(review.id)}
                  disabled={saving}
                  onChange={(event) => selectResolution(review.id, event.target.checked)}
                />
                Mark resolved
              </label>
            )}
            {missingInstanceCrop(review) !== null && (
              <button
                type="button"
                className="min-h-11 rounded-lg border border-bone bg-cream px-3 text-left text-sm font-medium disabled:opacity-50"
                disabled={saving}
                onClick={() => setQuickCreateId(review.id)}
              >
                No instance for {resolvedYear(review)} ({cropName}). Create instance
              </button>
            )}
            {quickCreateId === review.id && review.resolvedCropTypeId !== null && (
              <InstanceQuickCreate
                cropTypeId={review.resolvedCropTypeId}
                cropName={cropName}
                year={resolvedYear(review)}
                variety={eventType === 'nursery_pickup' ? variety ?? undefined : undefined}
                nurseryName={eventType === 'nursery_pickup' ? nurseryName ?? undefined : undefined}
                onCancel={() => setQuickCreateId(null)}
                onCreated={async (instance) => {
                  const saved = await savePendingExtraction(resolveInstances(extraction, [instance]))
                  setData({ entry, extraction: saved, cropTypes, problemsById })
                  setQuickCreateId(null)
                }}
              />
            )}
            {editing?.id === review.id && (
              <EditEvent
                review={review}
                cropTypes={cropTypes}
                onCropCreated={(crop) => setData((current) => current && {
                  ...current,
                  cropTypes: [...current.cropTypes, crop],
                })}
                linkedProblem={problem}
                year={entryYear}
                onSave={(edited, linkedProblem) => saveEdit(review, edited, linkedProblem)}
                onCancel={() => setEditing(null)}
              />
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className={cardButtonClass} disabled={saving} onClick={() => setEditing({ id: review.id })}>
                Edit
              </button>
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
      <button type="button" className={cardButtonClass} disabled={saving} onClick={addMissedEvent}>
        Add missed event
      </button>
      {commitFailed && <p role="alert">Could not save the review. Try again.</p>}
      {saveFailed && <p role="alert">Could not save the card status. Try again.</p>}
      <button
        type="button"
        className="min-h-11 rounded-full bg-leaf px-4 text-sm font-semibold text-surface disabled:opacity-50"
        onClick={finishReview}
        disabled={saving || !isReviewComplete(cards)}
      >
        Done
      </button>
    </div>
  )
}
