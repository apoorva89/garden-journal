'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ExtractedEventSchema } from '@/lib/ai/extractionSpec'
import { createCropType, getAllOpenProblems } from '@/lib/db'
import type { CropEvent, CropType, EventReview } from '@/lib/db'
import { effectiveEvent } from '@/lib/review/cardState'

interface Props {
  review: EventReview
  cropTypes: CropType[]
  onCropCreated(crop: CropType): void
  linkedProblem?: CropEvent
  year: number
  onSave(review: EventReview, problem?: CropEvent): Promise<void>
  onCancel(): void
}

const inputClass = 'w-full rounded-xl border border-mushroom/30 bg-cream px-3 py-2.5 text-base'

export default function EditEvent({ review, cropTypes, onCropCreated, linkedProblem, year, onSave, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cropNameInput = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const opened = effectiveEvent(review)
  const [eventType, setEventType] = useState(opened.eventType)
  const [notes, setNotes] = useState(opened.notes ?? '')
  const openedCropId = opened.eventType === 'general' ? null : review.resolvedCropTypeId
  const [cropId, setCropId] = useState(openedCropId)
  const [cropSearch, setCropSearch] = useState('')
  const [newCropName, setNewCropName] = useState<string | null>(null)
  const [creatingCrop, setCreatingCrop] = useState(false)
  const [createFailed, setCreateFailed] = useState(false)
  const savedProblemId = opened.eventType === 'treatment' ? review.resolvedLinkedProblemId : null
  const [problemId, setProblemId] = useState(savedProblemId)
  const [problems, setProblems] = useState<CropEvent[]>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const isTreatment = eventType === 'treatment'
  const cropName = cropTypes.find((crop) => crop.id === cropId)?.name
  const query = cropSearch.toLowerCase()
  // Keep the opened crop first so selecting a result does not reorder the list.
  const filteredCrops = cropTypes
    .filter((crop) => crop.name.toLowerCase().includes(query))
    .sort((a, b) => Number(b.id === openedCropId) - Number(a.id === openedCropId))
  const changed = eventType !== opened.eventType || notes !== (opened.notes ?? '') ||
    cropId !== openedCropId || (isTreatment && problemId !== savedProblemId)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    const scrollY = window.scrollY
    // Native backdrop gestures target the dialog too, so containment alone
    // cannot distinguish them from scrolling the form.
    const root = document.documentElement
    const overflowY = root.style.overflowY
    root.style.overflowY = 'hidden'
    const prevent = (e: TouchEvent) => {
      if (dialog.current?.contains(e.target as Node)) return
      e.preventDefault()
    }
    document.addEventListener('touchmove', prevent, { passive: false })
    return () => {
      document.removeEventListener('touchmove', prevent)
      root.style.overflowY = overflowY
      window.scrollTo(0, scrollY)
    }
  }, [])

  useEffect(() => {
    if (!isTreatment) return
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
  }, [isTreatment, year])

  const addingCrop = newCropName !== null
  useEffect(() => {
    if (addingCrop) cropNameInput.current?.focus()
  }, [addingCrop])

  function changeEventType(value: string) {
    const type = ExtractedEventSchema.shape.eventType.parse(value)
    setEventType(type)
    if (type === 'general') {
      setCropId(null)
      setCropSearch('')
      setNewCropName(null)
      setCreateFailed(false)
    }
  }

  async function addCrop() {
    const name = newCropName?.trim()
    if (!name || creatingCrop) return
    setCreatingCrop(true)
    setCreateFailed(false)
    try {
      const crop = await createCropType({ name, lessons: [] })
      onCropCreated(crop)
      setCropId(crop.id)
      setCropSearch(crop.name)
      setNewCropName(null)
    } catch {
      setCreateFailed(true)
    } finally {
      setCreatingCrop(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (addingCrop) {
      await addCrop()
      return
    }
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
        resolvedCropTypeId: cropId,
        resolvedLinkedProblemId: isTreatment ? problemId : null,
        status: 'pending',
      }, isTreatment ? problems?.find((problem) => problem.id === problemId) : undefined)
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
        if (!saving && !creatingCrop) onCancel()
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[90dvh] overflow-y-auto overscroll-y-contain w-full max-w-lg rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink backdrop:bg-ink/50"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 id={titleId} className="font-semibold">Edit Event</h2>
        <fieldset disabled={saving || creatingCrop} className="flex min-w-0 flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Event type
            <select
              className={inputClass}
              value={eventType ?? ''}
              onChange={(event) => changeEventType(event.target.value)}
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
          {eventType && eventType !== 'general' && (
            <fieldset className="flex min-w-0 flex-col gap-1 text-sm">
              <legend>Crop</legend>
              <span aria-live="polite" className="font-semibold text-forest break-words">
                Selected crop: {cropName ?? 'None'}
              </span>
              {addingCrop ? (
                <>
                  <input
                    ref={cropNameInput}
                    className={inputClass}
                    aria-label="Crop name"
                    placeholder="Crop name…"
                    value={newCropName}
                    onChange={(event) => setNewCropName(event.target.value)}
                  />
                  {createFailed && <p role="alert">Could not create the crop. Try again.</p>}
                  <div className="flex gap-2">
                    <button type="button" className="min-h-11 px-3 underline" onClick={() => {
                      setNewCropName(null)
                      setCreateFailed(false)
                    }}>Back to crops</button>
                    <button type="submit" disabled={!newCropName.trim()} className="min-h-11 rounded-full bg-forest px-4 text-surface disabled:opacity-50">
                      Add
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <input
                    type="search"
                    className={inputClass}
                    aria-label="Search crops"
                    placeholder="Search crops…"
                    value={cropSearch}
                    onChange={(event) => setCropSearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.preventDefault()
                    }}
                  />
                  {filteredCrops.length > 0 ? (
                    <ul className="max-h-36 overflow-y-auto rounded-xl border border-bone">
                      {filteredCrops.map((crop) => (
                        <li key={crop.id}>
                          <button
                            type="button"
                            aria-pressed={crop.id === cropId}
                            className="min-h-11 w-full px-3 text-left break-words aria-pressed:bg-weather aria-pressed:font-semibold aria-pressed:text-forest"
                            onClick={() => setCropId(crop.id)}
                          >
                            {crop.name}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-muted">No crops found.</p>}
                  <button type="button" className="min-h-11 self-start underline" onClick={() => setNewCropName('')}>
                    Create new crop
                  </button>
                </>
              )}
            </fieldset>
          )}
          {isTreatment && (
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
              <p>{cropId === null ? 'Filed as a general lesson' : `Filed under ${cropName ?? 'Unknown crop'}`}</p>
            </div>
          )}
        </fieldset>
        {saveFailed && <p role="alert" className="text-sm">Could not save the event. Try again.</p>}
        <div className="flex gap-2">
          <button type="button" disabled={saving || creatingCrop} onClick={onCancel} className="min-h-11 flex-1 rounded-full border border-bone text-sm disabled:opacity-50">
            Cancel
          </button>
          <button type="submit" disabled={!changed || !eventType || saving || addingCrop} className="min-h-11 flex-1 rounded-full bg-forest text-sm font-semibold text-surface disabled:opacity-50">
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
