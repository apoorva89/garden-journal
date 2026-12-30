import { useState } from 'react'

const months = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

type Props = {
  initialDate?: string
  initialYear: number
  saving: boolean
  onConfirm: (date: string) => void
  onDismiss: () => void
}

export default function DatePicker({ initialDate, initialYear, saving, onConfirm, onDismiss }: Props) {
  const [{ year, month, day }, setDate] = useState(() => {
    if (initialDate) {
      const [y, m, d] = initialDate.split('-').map(Number)
      return { year: y, month: m, day: d }
    }
    const today = new Date()
    const month = today.getMonth() + 1
    return { year: initialYear, month, day: Math.min(today.getDate(), daysInMonth(initialYear, month)) }
  })

  function changeMonth(year: number, month: number) {
    setDate({ year, month, day: Math.min(day, daysInMonth(year, month)) })
  }

  // Keep the list short on mobile and extend it as the user moves through years.
  const firstYear = Math.max(1000, year - 10)
  const lastYear = Math.min(9999, year + 10)
  const date = [year, month, day].map(n => String(n).padStart(2, '0')).join('-')
  const field = 'mt-1 min-h-11 w-full rounded-xl border border-bone bg-surface px-1 text-base text-ink'
  return (
    <fieldset disabled={saving} className="space-y-5">
      <legend className="sr-only">Date</legend>
      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1fr)] gap-2 text-muted">
        <label><span className="text-sm">Month</span>
          <select className={field} value={month} onChange={e => changeMonth(year, Number(e.target.value))}>
            {months.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
        </label>
        <label><span className="text-sm">Day</span>
          <select className={field} value={day} onChange={e => setDate({ year, month, day: Number(e.target.value) })}>
            {Array.from({ length: daysInMonth(year, month) }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select>
        </label>
        <label><span className="text-sm">Year</span>
          <select className={field} value={year} onChange={e => changeMonth(Number(e.target.value), month)}>
            {Array.from({ length: lastYear - firstYear + 1 }, (_, i) => <option key={i}>{lastYear - i}</option>)}
          </select>
        </label>
      </div>
      <div className="flex gap-3">
        <button type="button" className="min-h-11 flex-1 rounded-xl border border-bone text-forest" onClick={onDismiss}>Cancel</button>
        <button type="button" className="min-h-11 flex-1 rounded-xl bg-forest font-semibold text-white disabled:opacity-60"
          onClick={() => onConfirm(date)}>{saving ? 'Saving…' : 'Confirm'}</button>
      </div>
    </fieldset>
  )
}
