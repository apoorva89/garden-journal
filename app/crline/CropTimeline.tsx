'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import DatePicker from '@/components/DatePicker'
import Modal from '@/components/Modal'
import BlobImage from '@/components/BlobImage'
import {
  createCropEvent, getCropTypeById, getCropInstanceById, getLatestPhotoByInstance,
  getEventsByInstance, getCropEventById, type CropEvent,
} from '@/lib/db'
import { seasonSummary } from '@/lib/timeline/seasonSummary'

const labels: Record<Exclude<CropEvent['type'], 'photo'>, string> & { photo?: never } = {
  observation: 'Observation', problem: 'Problem', treatment: 'Treatment',
  nursery_pickup: 'Nursery pickup', sown: 'Sown', transplanted: 'Transplanted',
  harvest: 'Harvest', lesson: 'Lesson',
}

// Lessons belong to the crop's For next season section.
const filterOptions = Object.entries(labels).filter(([type]) => type !== 'lesson')

const PALETTE = [
  '#4A7C4A',
  '#C4623A',
  '#2D4A2D',
  '#8C8279',
  '#6B8F6B',
  '#A0522D',
  '#5F7A5F',
  '#B07050',
]

function colorForKey(key: string): string {
  let hash = 0
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  return PALETTE[hash % PALETTE.length]
}

async function loadTimeline(cropId: string, instanceId: string) {
  const [crop, instance] = await Promise.all([
    getCropTypeById(cropId), getCropInstanceById(instanceId),
  ])
  if (!crop || !instance || instance.cropTypeId !== crop.id) return null

  const [photo, events] = await Promise.all([
    getLatestPhotoByInstance(instance.id),
    getEventsByInstance(instanceId),
  ])
  events.sort((a, b) => a.date.localeCompare(b.date))
  const problemIds = new Set(events.flatMap(event =>
    event.type === 'treatment' && event.linkedProblemId ? [event.linkedProblemId] : [],
  ))
  const problems = new Map(await Promise.all([...problemIds].map(async id =>
    [id, (await getCropEventById(id))?.notes] as const,
  )))
  return { crop, instance, photo, events, problems, boxes: seasonSummary(instance.source, events) }
}

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const monthName = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })

function MonthStrip({ first, last }: { first: string; last: string }) {
  const start = new Date(first)
  const end = new Date(last)
  const year = start.getUTCFullYear()
  const month = start.getUTCMonth()
  const count = (end.getUTCFullYear() - year) * 12 + end.getUTCMonth() - month + 1
  return (
    <div data-testid="month-strip" className="flex overflow-x-auto rounded-xl bg-weather text-sm text-forest">
      {Array.from({ length: Math.max(3, count) }, (_, i) => (
        <span key={i} className="min-w-12 flex-1 py-2 text-center">
          {monthName.format(Date.UTC(year, month + i))}
        </span>
      ))}
    </div>
  )
}

function EventCard({ event, problem }: { event: CropEvent; problem?: string }) {
  return (
    <li data-testid="event-card" className="space-y-2 rounded-2xl border border-bone bg-surface p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="rounded-full bg-weather px-3 py-1 font-medium text-forest">{labels[event.type]}</span>
        <time dateTime={event.date} className="text-muted">{shortDate.format(new Date(event.date))}</time>
      </div>
      {event.notes && (
        <p data-testid="event-notes" className="line-clamp-2 whitespace-pre-line break-words">{event.notes}</p>
      )}
      {event.type === 'problem' && (
        <div className="text-right text-xs">
          <span className={`inline-block rounded-full px-3 py-1 ${event.resolved ? 'bg-weather text-forest' : 'bg-orange-100 text-orange-900'}`}>
            {event.resolved ? 'Resolved' : 'Open'}
          </span>
        </div>
      )}
      {event.type === 'treatment' && (
        <p className="break-words text-sm text-muted">
          {event.linkedProblemId === null ? 'Unlinked' : problem === undefined ? 'Problem unavailable' : (
            <>Problem · <span className="text-forest">{problem.trim() || 'No notes'}</span></>
          )}
        </p>
      )}
    </li>
  )
}

export default function CropTimeline() {
  const params = useSearchParams()
  const cropId = params.get('cropTypeId') ?? ''
  const instanceId = params.get('instanceId') ?? ''
  return <Timeline key={params.toString()} cropId={cropId} instanceId={instanceId} />
}

function Timeline({ cropId, instanceId }: { cropId: string; instanceId: string }) {
  const router = useRouter()
  const [data, setData] = useState<Awaited<ReturnType<typeof loadTimeline>>>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState('')

  const [planting, setPlanting] = useState<'sown' | 'nursery_pickup' | 'transplanted' | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)

  async function savePlanting(date: string) {
    if (!planting || saving) return
    setSaving(true)
    setSaveFailed(false)
    try {
      await createCropEvent({
        cropInstanceId: instanceId, entryId: null, date, type: planting,
        notes: '', linkedProblemId: null, photos: [], weatherC: null, weatherIcon: null,
      })
    } catch {
      setSaveFailed(true)
      setSaving(false)
      return
    }

    // A failed refresh must never offer to retry an already committed write.
    setPlanting(null)
    setFilter('')
    try {
      const refreshed = await loadTimeline(cropId, instanceId)
      if (refreshed) setData(refreshed)
      else router.replace('/crops')
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    loadTimeline(cropId, instanceId).then(result => {
      if (cancelled) return
      if (result) setData(result)
      else router.replace('/crops')
    }).catch(() => {
      if (!cancelled) setFailed(true)
    })
    return () => { cancelled = true }
  }, [cropId, instanceId, router])

  if (failed) return <p role="alert" className="p-5">Couldn’t load the timeline. Please reload.</p>
  const status = (
    <p role="status" className={data ? 'sr-only' : 'min-h-screen bg-cream p-5 text-muted'}>
      {data ? `${data.crop.name} timeline loaded` : 'Loading…'}
    </p>
  )
  if (!data) return <>{status}</>

  const { crop, instance, photo, events, problems, boxes } = data
  const defaultType = instance.source.type === 'seed' ? 'sown' : 'nursery_pickup'
  const hasPlanting = events.some(({ type }) =>
    type === 'sown' || type === 'nursery_pickup' || type === 'transplanted',
  )
  const visible = filter ? events.filter(event => event.type === filter) : events
  const content = (
    <main className="mx-auto min-h-screen max-w-xl space-y-5 bg-cream px-4 py-6 text-ink">
      <button className="text-sm text-forest" onClick={() => router.back()}>← Back</button>
      <header data-testid="timeline-cover" style={{ backgroundColor: colorForKey(crop.name + instance.year) }}
        className="relative overflow-hidden rounded-2xl text-white">
        {photo && <BlobImage blob={photo.data} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="relative bg-gradient-to-t from-black/80 to-transparent px-5 pb-4 pt-20 break-words">
          <h1 className="text-3xl font-semibold">{crop.name}</h1>
          <p>{instance.year} · {instance.label}{instance.variety && ` · ${instance.variety}`}</p>
        </div>
      </header>
      {events.length === 0 ? (
        <p className="text-muted">No events yet. Events appear after you sync and review a journal entry.</p>
      ) : (
        <>
          <dl data-testid="season-summary" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {!hasPlanting && (
              <div className="flex rounded-xl bg-weather ring-1 ring-forest/30">
                <dt className="sr-only">Planting</dt>
                <dd className="flex flex-1">
                  <button type="button" disabled={saving} className="flex-1 rounded-xl p-3 font-semibold text-forest"
                    onClick={() => { setSaveFailed(false); setPlanting(defaultType) }}>
                    Add planting date
                  </button>
                </dd>
              </div>
            )}
            {boxes.map(box => (
              <div key={box.label} className="rounded-xl bg-surface p-3 ring-1 ring-bone">
                <dt className="text-sm text-muted">{box.label}</dt>
                <dd className="text-lg font-semibold text-forest">
                  {box.date === '—' ? box.date : shortDate.format(new Date(box.date))}
                </dd>
              </div>
            ))}
          </dl>
          {planting && (
            <Modal aria-labelledby="planting-title" className="m-auto w-[calc(100%-2rem)] max-w-sm space-y-5 rounded-2xl bg-cream p-5 text-ink backdrop:bg-black/40"
              onCancel={event => {
                event.preventDefault()
                if (!saving) setPlanting(null)
              }}>
              <div className="flex items-center justify-between">
                <h2 id="planting-title" className="text-xl font-semibold">Add planting date</h2>
                <button type="button" aria-label="Close" disabled={saving} onClick={() => setPlanting(null)}
                  className="size-11 rounded-full text-2xl text-forest">×</button>
              </div>
              <label className="block text-sm text-muted">Planting type
                <select disabled={saving} className="mt-1 min-h-11 w-full rounded-xl border border-bone bg-surface px-2 text-base text-ink"
                  // This fallback assumes exactly two options, the source default and Transplanted.
                  value={planting} onChange={e => setPlanting(e.target.value === 'transplanted' ? 'transplanted' : defaultType)}>
                  <option value={defaultType}>{labels[defaultType]}</option>
                  <option value="transplanted">{labels.transplanted}</option>
                </select>
              </label>
              {saveFailed && <p role="alert">Couldn’t save the planting date. Please try again.</p>}
              <DatePicker initialYear={instance.year} saving={saving} onConfirm={savePlanting} onDismiss={() => setPlanting(null)} />
            </Modal>
          )}
          <MonthStrip first={events[0].date} last={events[events.length - 1].date} />
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Events</h2>
            <select aria-label="Filter by event type" data-testid="event-filter" value={filter}
              onChange={e => setFilter(e.target.value)} className="rounded-xl border border-bone bg-surface p-2 text-base">
              <option value="">All</option>
              {filterOptions.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
            </select>
          </div>
          {visible.length ? (
            <ol className="space-y-3">
              {visible.map(event => (
                <EventCard key={event.id} event={event}
                  problem={event.linkedProblemId ? problems.get(event.linkedProblemId) : undefined} />
              ))}
            </ol>
          ) : <p data-testid="filtered-empty" className="text-muted">No events match this filter.</p>}
        </>
      )}
      <section data-testid="next-season" className="rounded-2xl bg-weather p-4 text-forest">
        <h2 className="text-lg font-semibold">For next season</h2>
        <ul className="list-disc space-y-2 pl-5 break-words">
          {crop.lessons.map(lesson => <li key={lesson.id}>{lesson.text}</li>)}
        </ul>
      </section>
    </main>
  )
  return <>{status}{content}</>
}
