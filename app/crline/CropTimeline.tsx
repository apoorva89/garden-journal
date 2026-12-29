'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import BlobImage from '@/components/BlobImage'
import {
  getCropTypeById, getCropInstanceById, getLatestPhotoByCropTypeAndYear,
  getEventsByInstance, getCropEventById, type CropEvent,
} from '@/lib/db'
import { seasonSummary } from '@/lib/timeline/seasonSummary'

const labels: Record<CropEvent['type'], string> = {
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
    getLatestPhotoByCropTypeAndYear(cropId, instance.year),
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
  const visible = filter ? events.filter(event => event.type === filter) : events
  const content = (
    <main className="mx-auto min-h-screen max-w-xl space-y-5 bg-cream px-4 py-6 text-ink">
      <button className="text-sm text-forest" onClick={() => router.back()}>← Back</button>
      <header data-testid="timeline-cover" style={{ backgroundColor: colorForKey(crop.name + instance.year) }}
        className="relative overflow-hidden rounded-2xl text-white">
        {photo && <BlobImage blob={photo.data} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="relative bg-gradient-to-t from-black/80 to-transparent px-5 pb-4 pt-20 break-words">
          <h1 className="text-3xl font-semibold">{crop.name}</h1>
          <p>{instance.year}{instance.variety && ` · ${instance.variety}`}</p>
        </div>
      </header>
      {events.length === 0 ? (
        <p className="text-muted">No events yet. Events appear after you sync and review a journal entry.</p>
      ) : (
        <>
          <dl data-testid="season-summary" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {boxes.map(box => (
              <div key={box.label} className="rounded-xl bg-surface p-3 ring-1 ring-bone">
                <dt className="text-sm text-muted">{box.label}</dt>
                <dd className="text-lg font-semibold text-forest">
                  {box.date === '—' ? box.date : shortDate.format(new Date(box.date))}
                </dd>
              </div>
            ))}
          </dl>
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
