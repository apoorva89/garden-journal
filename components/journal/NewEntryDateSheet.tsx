'use client'

import Modal from '@/components/Modal'
import DatePicker from '@/components/DatePicker'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { todayStr } from '@/lib/date'
import { BASE_PATH } from '@/base-path.mjs'

interface Props {
  initialDate: string
  onDismiss: () => void
}

export default function NewEntryDateSheet({ initialDate, onDismiss }: Props) {
  const router = useRouter()
  const [date, setDate] = useState(initialDate)
  const [changingDate, setChangingDate] = useState(false)

  const d = new Date(date + 'T00:00:00')
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' })
  const day = d.getDate()
  const monthName = d.toLocaleDateString('en-GB', { month: 'long' })
  const year = d.getFullYear()

  function handleStart() {
    const path = `/journal/new?date=${date}`
    onDismiss()
    if (!navigator.onLine) {
      window.location.assign(BASE_PATH + '/journal/new/?date=' + date)
    } else {
      router.push(path)
    }
  }

  return (
    <Modal sheet aria-label="New entry date" backdrop="bg-black/30 z-40" onDismiss={onDismiss}
      className="fixed bottom-0 left-0 right-0 z-50 bg-surface rounded-t-2xl flex flex-col"
      style={{ boxShadow: '0 -2px 20px rgba(0,0,0,0.12)', paddingBottom: 'calc(2rem + env(safe-area-inset-bottom))' }}
    >
      <div className="flex justify-center pt-3 pb-2">
        <div className="w-10 h-1 rounded-full bg-bone" />
      </div>
      <div className="px-4 pb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">New entry</h2>
        <button onClick={onDismiss} className="text-sm text-muted">Cancel</button>
      </div>
      <div className="px-4 pt-2">
        {changingDate ? (
          <DatePicker
            initialDate={date}
            maxDate={todayStr()}
            saving={false}
            onConfirm={(d) => { setDate(d); setChangingDate(false) }}
            onDismiss={() => setChangingDate(false)}
          />
        ) : (
          <>
            <p className="text-xs text-muted mb-3">Entry date</p>
            <button
              type="button"
              onClick={() => setChangingDate(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-forest/40 bg-forest/5 px-4 text-sm font-semibold text-forest active:bg-forest/15"
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M7 3v4m10-4v4M3 11h18" />
              </svg>
              <span className="sr-only">Change entry date</span>{' '}
              {weekday}, {day} {monthName} {year}
            </button>
            <button
              type="button"
              onClick={handleStart}
              className="mt-8 w-full py-3.5 rounded-xl bg-terra text-surface font-medium text-sm active:opacity-80"
            >
              Start entry
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
