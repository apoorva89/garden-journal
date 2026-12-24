'use client'

import Modal from '@/components/Modal'
import { useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createEntryPhoto, createJournalEntry, updateJournalEntry } from '@/lib/db'
import { resizeToBlob } from '@/lib/resizeImage'
import BlobImage from '@/components/BlobImage'
import CropTagSheet from '@/components/journal/CropTagSheet'

function todayStr(): string {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

interface LocalPhoto {
  data: Blob
  label: string
  cropTypeIds: string[]
}

export default function NewEntryPage() {
  const router = useRouter()
  const dateInput = useRef<HTMLInputElement>(null)
  const [showDateField, setShowDateField] = useState(false)
  const [date, setDate] = useState(todayStr)
  const [text, setText] = useState('')
  const [nextSeasonNote, setNextSeasonNote] = useState('')
  const [nextSeasonOpen, setNextSeasonOpen] = useState(false)
  const [photos, setPhotos] = useState<LocalPhoto[]>([])
  const [tagSheetIndex, setTagSheetIndex] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? [])
      if (files.length === 0) return
      const base = photos.length
      const newPhotos = await Promise.all(
        files.map(async (file, i) => ({
          data: await resizeToBlob(file),
          label: `Photo ${base + i + 1}`,
          cropTypeIds: [] as string[],
        })),
      )
      setPhotos((prev) => [...prev, ...newPhotos])
      e.target.value = ''
    },
    [photos.length],
  )

  const updateCropTags = useCallback((idx: number, cropTypeIds: string[]) => {
    setPhotos((prev) => prev.map((p, i) => (i === idx ? { ...p, cropTypeIds } : p)))
  }, [])

  async function handleSave() {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const now = new Date().toISOString()

      const entry = await createJournalEntry({
        date,
        text,
        nextSeasonNote,
        weatherC: null,
        weatherIcon: null,
        photoIds: [],
        createdAt: now,
      })

      const photoIds: string[] = []
      for (const photo of photos) {
        const ep = await createEntryPhoto({
          entryId: entry.id,
          data: photo.data,
          cropTypeIds: photo.cropTypeIds,
          createdAt: now,
          entryDate: date,
        })
        photoIds.push(ep.id)
      }

      if (photoIds.length > 0) {
        await updateJournalEntry({ ...entry, photoIds })
      }

      router.push('/journal')
    } catch (err: unknown) {
      const e = err instanceof Error ? err : new Error(String(err))
      setSaveError(`${e.name}: ${e.message}\n${e.stack ?? ''}`)
    } finally {
      setSaving(false)
    }
  }

  const d = new Date(date + 'T00:00:00')
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const day = d.getDate()
  const monthName = d.toLocaleDateString('en-GB', { month: 'long' })
  const year = d.getFullYear()

  return (
    <>
      <div className="pb-24 min-h-screen bg-cream">
        {/* Date header */}
        <div className="px-4 pt-5 pb-3">
          {/* Touch browsers need a direct tap on the native control. */}
          <div className="relative inline-block rounded-full">
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-forest/40 bg-forest/5 px-4 text-sm font-semibold text-forest active:bg-forest/15 focus-visible:outline-2 focus-visible:outline-forest focus-visible:outline-offset-2"
              onClick={() => {
                const input = dateInput.current
                if (!input) return
                try {
                  input.showPicker()
                } catch {
                  // Older browsers may lack showPicker or disallow it.
                  setShowDateField(true)
                  input.focus()
                }
              }}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M7 3v4m10-4v4M3 11h18" />
              </svg>
              <span className="sr-only">Change entry date</span>{' '}
              {weekday}, {day} {monthName} {year}
            </button>
            <input
              ref={dateInput}
              aria-label="Entry date"
              type="date"
              value={date}
              max={todayStr()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              onBlur={() => setShowDateField(false)}
              tabIndex={showDateField ? 0 : -1}
              className={showDateField ? 'mt-2 block rounded-lg border border-forest/40 p-2 text-forest' : 'absolute inset-0 h-full w-full cursor-pointer opacity-0 pointer-fine:pointer-events-none'}
            />
          </div>
        </div>

        {/* Text area */}
        <div className="px-4">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What happened in the garden today?"
            className="w-full bg-surface rounded-2xl p-4 text-base text-ink leading-relaxed resize-none outline-none placeholder:text-mushroom"
            style={{ minHeight: 200, boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}
          />
        </div>

        {/* Photo strip */}
        <div className="px-4 mt-3">
          <div
            className="flex gap-2 overflow-x-auto pb-1"
            style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
          >
            {photos.map((photo, i) => (
              <div key={i} className="flex-none flex flex-col items-center gap-1">
                <div className="relative">
                  <button
                    onClick={() => setTagSheetIndex(i)}
                    className="block active:opacity-70"
                  >
                    <BlobImage
                      blob={photo.data}
                      alt={photo.label}
                      className="w-20 h-20 object-cover rounded-xl"
                    />
                  </button>
                  <button
                    onClick={() => {
                      setPhotos((prev) => prev.filter((_, j) => j !== i))
                      setTagSheetIndex(null)
                    }}
                    aria-label={`Remove ${photo.label}`}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/60 text-white text-[11px] flex items-center justify-center leading-none active:opacity-70 before:absolute before:content-[''] before:inset-[-12px]"
                  >
                    ×
                  </button>
                </div>
                <span className="text-[10px] text-muted max-w-[5rem] truncate">{photo.label}</span>
                {photo.cropTypeIds.length > 0 && (
                  <span className="text-[9px] text-leaf font-semibold">
                    {photo.cropTypeIds.length} tagged
                  </span>
                )}
              </div>
            ))}

            <div className="relative flex-none w-20 h-20 rounded-xl border-2 border-dashed border-leaf flex items-center justify-center text-leaf text-3xl">
              +
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Notes for next season */}
        <div className="px-4 mt-4">
          <button
            onClick={() => setNextSeasonOpen((o) => !o)}
            className="flex items-center gap-2 text-sm font-semibold text-forest w-full py-1"
          >
            <span
              className="text-[10px] transition-transform duration-150"
              style={{ display: 'inline-block', transform: nextSeasonOpen ? 'rotate(90deg)' : 'none' }}
            >
              ▶
            </span>
            Notes for next season
          </button>
          {nextSeasonOpen && (
            <textarea
              value={nextSeasonNote}
              onChange={(e) => setNextSeasonNote(e.target.value)}
              placeholder="What would you do differently next year?"
              className="mt-2 w-full bg-surface rounded-2xl p-4 text-base text-ink leading-relaxed resize-none outline-none placeholder:text-mushroom"
              style={{ minHeight: 120, boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}
            />
          )}
        </div>
      </div>

      {/* Pinned save bar — z-30 covers the TabBar (z-20) */}
      <div
        className="fixed bottom-0 left-0 right-0 bg-surface border-t border-bone px-4 flex items-center gap-3 z-30"
        style={{
          paddingTop: '0.75rem',
          paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))',
        }}
      >
        <button
          onClick={() => router.back()}
          className="flex-1 h-11 rounded-full border border-bone text-sm font-medium text-mushroom active:opacity-70"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 h-11 rounded-full bg-leaf text-surface font-semibold text-sm active:opacity-80 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save entry'}
        </button>
      </div>

      {saveError && (
        <Modal
          sheet
          aria-label="Save error"
          backdrop="bg-black/80 z-50"
          onDismiss={() => setSaveError(null)}
          // Tapping the error panel itself also dismisses it, just like the backdrop.
          onClick={() => setSaveError(null)}
          className="fixed bottom-4 inset-x-4 z-50 bg-white rounded-2xl p-4 max-h-[70vh] overflow-y-auto overscroll-contain"
        >
          <p className="text-red-600 font-bold text-sm mb-2">Save error (tap to dismiss)</p>
          <pre className="text-xs text-gray-800 whitespace-pre-wrap break-all">{saveError}</pre>
        </Modal>
      )}

      {tagSheetIndex !== null && (
        <CropTagSheet
          photoLabel={photos[tagSheetIndex].label}
          selectedIds={photos[tagSheetIndex].cropTypeIds}
          onDone={(ids) => {
            updateCropTags(tagSheetIndex, ids)
            setTagSheetIndex(null)
          }}
          onClose={() => setTagSheetIndex(null)}
        />
      )}
    </>
  )
}
