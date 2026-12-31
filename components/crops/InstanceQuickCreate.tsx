'use client'

import Modal from '@/components/Modal'
import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { createCropInstance } from '@/lib/db'
import type { CropInstance } from '@/lib/db'

interface Props {
  cropTypeId: string
  cropName: string
  year: number
  variety?: string
  nurseryName?: string
  onCreated(instance: CropInstance): void | Promise<void>
  onCancel(): void
}

const inputClass = 'w-full rounded-xl border border-mushroom/30 bg-cream px-3 py-2.5 text-base'

export default function InstanceQuickCreate({
  cropTypeId, cropName, year, variety = '', nurseryName = '', onCreated, onCancel,
}: Props) {
  const titleId = useId()
  const [label, setLabel] = useState('')
  const [varietyValue, setVariety] = useState(variety)
  const [nurseryValue, setNursery] = useState(nurseryName)
  const [source, setSource] = useState<CropInstance['source']['type']>(
    nurseryName.trim() ? 'nursery' : 'seed',
  )
  const [created, setCreated] = useState<CropInstance>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const canSave = !saving && (!!created || (!!label.trim() && (source === 'seed' || !!nurseryValue.trim())))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    setSaving(true)
    setError('')
    let instance = created
    try {
      if (!instance) {
        instance = await createCropInstance({
          cropTypeId,
          year,
          label,
          ...(varietyValue.trim() && { variety: varietyValue.trim() }),
          source: source === 'nursery' ? { type: 'nursery', name: nurseryValue.trim() } : { type: 'seed' },
          createdAt: new Date().toISOString(),
        })
        setCreated(instance)
      }
      await onCreated(instance)
    } catch (error) {
      if (!instance && error instanceof DOMException && error.name === 'ConstraintError') {
        setError(`You already have a ${cropName} labeled '${label.trim()}'${varietyValue.trim() ? ` (${varietyValue.trim()})` : ''} for ${year}`)
        return
      }
      setError(instance ? 'Could not link the instance to the review. Try again.' : 'Could not create the instance. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      aria-labelledby={titleId}
      onTouchStart={(e) => e.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving && !created) onCancel()
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[90dvh] w-full max-w-lg rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-ink backdrop:bg-ink/50"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 id={titleId} className="font-semibold">Create instance</h2>
        <p>{cropName}</p>
        <fieldset disabled={saving || !!created} className="flex min-w-0 flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Year
            <input type="number" className={inputClass} value={year} readOnly />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Label
            <input required className={inputClass} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. North bed" />
            <span className="text-xs text-muted">Required — helps tell instances apart</span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Variety (optional)
            <input className={inputClass} value={varietyValue} onChange={(event) => setVariety(event.target.value)} placeholder="e.g. Sungold or Roma" />
          </label>
          <fieldset>
            <legend className="mb-1 text-sm">Source</legend>
            <div className="flex gap-2">
              {(['seed', 'nursery'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={source === option}
                  onClick={() => setSource(option)}
                  className="min-h-11 rounded-full bg-bone px-4 text-sm font-medium aria-pressed:bg-forest aria-pressed:text-surface"
                >
                  {option === 'seed' ? 'Seed' : 'Nursery'}
                </button>
              ))}
            </div>
          </fieldset>
          {source === 'nursery' && (
            <label className="flex flex-col gap-1 text-sm">
              Nursery name
              <input className={inputClass} value={nurseryValue} onChange={(event) => setNursery(event.target.value)} required />
            </label>
          )}
        </fieldset>
        {error && <p role="alert" className="text-sm">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} disabled={saving || !!created} className="min-h-11 flex-1 rounded-full border border-bone text-sm disabled:opacity-50">
            Cancel
          </button>
          <button type="submit" disabled={!canSave} className="min-h-11 flex-1 rounded-full bg-forest text-sm font-semibold text-surface disabled:opacity-50">
            {saving ? 'Saving…' : created ? 'Retry' : 'Create'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
