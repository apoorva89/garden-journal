'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ExtractedEventSchema } from '@/lib/ai/extractionSpec'
import { getAllOpenProblems } from '@/lib/db'
import type { CropEvent, EventReview } from '@/lib/db'
import { effectiveEvent } from '@/lib/review/cardState'

interface Props {
  review: EventReview
  cropName?: string
  linkedProblem?: CropEvent
  year: number
  onSave(review: EventReview, problem?: CropEvent): Promise<void>
  onCancel(): void
}

const inputClass = 'w-full rounded-xl border border-mushroom/30 bg-cream px-3 py-2.5 text-base'

export default function EditEvent({ review, cropName, linkedProblem, year, onSave, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const opened = effectiveEvent(review)
  const [eventType, setEventType] = useState(opened.eventType)
  const [notes, setNotes] = useState(opened.notes ?? '')
  const savedProblemId = opened.eventType === 'fix' ? review.resolvedLinkedProblemId : null
  const [problemId, setProblemId] = useState(savedProblemId)
  const [problems, setProblems] = useState<CropEvent[]>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const isFix = eventType === 'fix'
  const changed = eventType !== opened.eventType || notes !== (opened.notes ?? '') ||
    (isFix && problemId !== savedProblemId)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    if (!isFix) return
    let cancelled = false
    getAllOpenProblems(year).then((openProblems) => {
      if (!cancelled) {
        setProblems(openProblems)
        setLoadFailed(false)
      }
    }).catch(() => {
      if (!cancelled) setLoadFailed(true)
    })
    return () => { cancelled = true }
  }, [isFix, year])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!changed || !eventType || saving) return
    setSaving(true)
    setSaveFailed(false)
    const edits = { ...review.edits }
    if (eventType !== opened.eventType) edits.eventType = eventType
    if (notes !== (opened.notes ?? '')) edits.notes = notes
    try {
      await onSave({
        ...review,
        edits: Object.keys(edits).length ? edits : undefined,
        resolvedLinkedProblemId: isFix ? problemId : null,
        status: 'pending',
      }, isFix ? problems?.find((problem) => problem.id === problemId) : undefined)
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  const showSavedProblem = savedProblemId !== null && !problems?.some((problem) => problem.id === savedProblemId)

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onCancel()
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[90dvh] w-full max-w-lg rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink backdrop:bg-ink/50"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 id={titleId} className="font-semibold">Edit Event</h2>
        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Event type
            <select
              className={inputClass}
              value={eventType ?? ''}
              onChange={(event) => setEventType(ExtractedEventSchema.shape.eventType.parse(event.target.value))}
            >
              {!eventType && <option value="" disabled>Choose an event type</option>}
              {ExtractedEventSchema.shape.eventType.options.map((type) => (
                <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1).replaceAll('_', ' ')}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Notes
            <textarea className={inputClass} rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
          <div className="text-sm">
            <p className="text-muted">Crop</p>
            <p>{cropName ?? 'General'}</p>
          </div>
          {isFix && (
            <div className="flex flex-col gap-1 text-sm">
              <label className="flex flex-col gap-1">
                Linked problem
                <select
                  className={inputClass}
                  disabled={!problems?.length}
                  value={problemId ?? ''}
                  onChange={(event) => setProblemId(event.target.value || null)}
                >
                  <option value="">Choose a problem</option>
                  {showSavedProblem && (
                    <option value={savedProblemId} disabled>{linkedProblem?.notes ?? 'Previously linked problem'}</option>
                  )}
                  {problems?.map((problem) => <option key={problem.id} value={problem.id}>{problem.notes}</option>)}
                </select>
              </label>
              {loadFailed ? <p role="alert">Could not load open problems.</p> :
                !problems ? <p>Loading open problems…</p> :
                problems.length === 0 && <p>No open problems for {year}.</p>}
            </div>
          )}
          {eventType === 'lesson' && (
            <div className="text-sm">
              <p className="text-muted">Lesson filing</p>
              <p>{cropName ? `Filed under ${cropName}` : 'Filed as a general lesson'}</p>
            </div>
          )}
        </fieldset>
        {saveFailed && <p role="alert" className="text-sm">Could not save the event. Try again.</p>}
        <div className="flex gap-2">
          <button type="button" disabled={saving} onClick={onCancel} className="min-h-11 flex-1 rounded-full border border-bone text-sm disabled:opacity-50">
            Cancel
          </button>
          <button type="submit" disabled={!changed || !eventType || saving} className="min-h-11 flex-1 rounded-full bg-forest text-sm font-semibold text-surface disabled:opacity-50">
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
