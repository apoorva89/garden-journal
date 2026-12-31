'use client'

import { useState, useEffect, useCallback } from 'react'
import { nanoid } from 'nanoid'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import Modal from '@/components/Modal'
import { instanceCrop, missingInstanceCrop, resolvedYear, resolveInstances } from '@/lib/resolveInstances'
import EditEvent from '@/components/journal/EditEvent'
import InstanceQuickCreate from '@/components/crops/InstanceQuickCreate'
import { SYNC_FRAGMENT, useSyncFragment } from '@/components/journal/syncFragment'
import {
  commitReview,
  getJournalEntryById,
  getPendingExtractionByEntryId,
  getAllCropTypes,
  getCropEventById,
  getCropInstancesByType,
  savePendingExtraction,
} from '@/lib/db'
import type { CardStatus, JournalEntry, PendingExtraction, CropType, CropEvent, CropInstance, EventReview } from '@/lib/db'
import { canConfirm, effectiveEvent, isReviewComplete } from '@/lib/review/cardState'

const cardButtonClass = 'min-h-11 rounded-full border border-bone px-4 text-sm font-medium disabled:opacity-50'
const shortDateWithYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function formatEventType(eventType: string): string {
  return eventType.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
}

interface ReviewData {
  entry: JournalEntry
  extraction: PendingExtraction
  cropTypes: CropType[]
  instancesByCrop: Map<string, CropInstance[]>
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
  const [pickerId, setPickerId] = useState<string | null>(null)
  const [quickCreateId, setQuickCreateId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)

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
      const cropIds = new Set(extraction.events.map(instanceCrop).filter((cropId) => cropId !== null))
      const [cropTypes, problemEntries, instanceEntries] = await Promise.all([
        getAllCropTypes(),
        Promise.all(problemIds.map((pid) => getCropEventById(pid))),
        Promise.all(Array.from(cropIds, async (cropId) => [cropId, await getCropInstancesByType(cropId)] as const)),
      ])
      if (cancelled) return
      const problemsById = new Map<string, CropEvent>()
      for (let i = 0; i < problemIds.length; i++) {
        const p = problemEntries[i]
        if (p) problemsById.set(problemIds[i], p)
      }
      const instancesByCrop = new Map(instanceEntries)
      const resolved = resolveInstances(extraction, instanceEntries.flatMap(([, instances]) => instances))
      if (resolved !== extraction) await savePendingExtraction(resolved)
      if (!cancelled) setData({ entry, extraction: resolved, cropTypes, problemsById, instancesByCrop })
    }
    load().catch(() => {
      if (!cancelled) setLoadFailed(true)
    })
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

  if (loadFailed) {
    return <p role="alert" className="p-4">Could not load the review. Reload to try again.</p>
  }

  if (!data) return null

  const { entry, extraction, cropTypes, problemsById, instancesByCrop } = data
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
      setData({ entry, extraction: saved, cropTypes, problemsById, instancesByCrop })
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  async function selectInstance(reviewId: string, instance: CropInstance, created = false) {
    const updatedInstances = new Map(instancesByCrop)
    let pending = extraction
    if (created) {
      const instances = [...(instancesByCrop.get(instance.cropTypeId) ?? []), instance]
      updatedInstances.set(instance.cropTypeId, instances)
      // Other cards can share a first instance, but must choose among multiple matches.
      pending = resolveInstances(extraction, instances)
    }
    const saved = await savePendingExtraction({
      ...pending,
      events: pending.events.map((review) =>
        review.id === reviewId ? { ...review, resolvedInstanceId: instance.id } : review,
      ),
    })
    setData({ entry, extraction: saved, cropTypes, problemsById, instancesByCrop: updatedInstances })
    setCommitFailed(false)
    setSaveFailed(false)
    setQuickCreateId(null)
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
    const updatedInstances = new Map(instancesByCrop)
    let resolved = updated
    if (cropId !== null && (cropChanged || missingInstanceCrop(previous) === null)) {
      const instances = await getCropInstancesByType(cropId)
      updatedInstances.set(cropId, instances)
      resolved = resolveInstances(updated, instances, cropChanged ? { reviewId: edited.id, year: entryYear } : undefined)
    }
    const saved = await savePendingExtraction(resolved)
    setCommitFailed(false)
    selectResolution(edited.id, false)
    const updatedProblems = new Map(problemsById)
    if (problem) updatedProblems.set(problem.id, problem)
    setData({ entry, extraction: saved, cropTypes, problemsById: updatedProblems, instancesByCrop: updatedInstances })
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
        const cropId = instanceCrop(review)
        const instances = cropId === null ? [] : instancesByCrop.get(cropId) ?? []
        const selected = instances.find((instance) => instance.id === review.resolvedInstanceId)
        const year = selected?.year ?? resolvedYear(review)
        const matches = instances.filter((instance) => instance.year === year)
        const problem = review.resolvedLinkedProblemId
          ? problemsById.get(review.resolvedLinkedProblemId)
          : undefined
        return (
          <article
            key={review.id}
            className="border border-bone rounded bg-surface p-3 flex flex-col gap-2"
            ref={editing?.draft === review ? watchDraftDialog : undefined}
          >
            <div className="flex items-center gap-2">
              <span>{cropName}</span>
              <span className="rounded px-1 text-xs bg-weather text-forest">{eventType && formatEventType(eventType)}</span>
              <time dateTime={review.resolvedDate} className="text-xs text-muted">{shortDateWithYear.format(new Date(review.resolvedDate))}</time>
            </div>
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
            {selected && <p className="text-sm">{selected.label}{selected.variety && ` · ${selected.variety}`} · {selected.year}</p>}
            {matches.length >= 2 && (
              <button type="button" className={cardButtonClass} disabled={saving} onClick={() => setPickerId(review.id)}>
                {selected ? 'Change instance' : 'Choose instance'}
              </button>
            )}
            {pickerId === review.id && (
              <Modal
                aria-label="Choose instance"
                onTouchStart={(event) => event.stopPropagation()}
                onCancel={() => setPickerId(null)}
                className="m-auto max-h-[85dvh] w-[90%] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-ink/50"
              >
                <div className="flex flex-col gap-3">
                  <h2 className="font-semibold">Choose instance for {cropName}</h2>
                  {matches.map((instance) => (
                    <button
                      key={instance.id}
                      type="button"
                      aria-pressed={instance.id === selected?.id}
                      className="min-h-11 rounded-lg border border-bone px-3 text-left text-sm aria-pressed:bg-forest aria-pressed:text-surface"
                      onClick={async () => {
                        setPickerId(null)
                        setSaving(true)
                        try {
                          await selectInstance(review.id, instance)
                        } catch {
                          setSaveFailed(true)
                        } finally {
                          setSaving(false)
                        }
                      }}
                    >
                      {instance.label}{instance.variety && ` · ${instance.variety}`} · {instance.year} · {instance.source.type === 'seed' ? 'Seed' : 'Nursery'}
                    </button>
                  ))}
                  <button type="button" className={cardButtonClass} onClick={() => {
                    setPickerId(null)
                    setQuickCreateId(review.id)
                  }}>
                    Create new instance
                  </button>
                  <button type="button" className={cardButtonClass} onClick={() => setPickerId(null)}>Cancel</button>
                </div>
              </Modal>
            )}
            {matches.length === 0 && missingInstanceCrop(review) !== null && (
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
                year={year}
                variety={eventType === 'nursery_pickup' ? variety ?? undefined : undefined}
                nurseryName={eventType === 'nursery_pickup' ? nurseryName ?? undefined : undefined}
                onCancel={() => setQuickCreateId(null)}
                onCreated={(instance) => selectInstance(review.id, instance, true)}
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
      {saveFailed && <p role="alert">Could not save the card. Try again.</p>}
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
