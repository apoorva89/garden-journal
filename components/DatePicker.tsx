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
  initialYear?: number
  maxDate?: string
  saving: boolean
  onConfirm: (date: string) => void
  onDismiss: () => void
}

export default function DatePicker({ initialDate, initialYear = new Date().getFullYear(), maxDate, saving, onConfirm, onDismiss }: Props) {
  const max = maxDate ? (maxDate.split('-').map(Number) as [number, number, number]) : null

  const [{ year, month, day }, setYMD] = useState(() => {
    if (initialDate) {
      const [y, m, d] = initialDate.split('-').map(Number)
      return { year: y, month: m, day: d }
    }
    const today = new Date()
    const month = today.getMonth() + 1
    return { year: initialYear, month, day: Math.min(today.getDate(), daysInMonth(initialYear, month)) }
  })

  function changeYearMonth(newYear: number, newMonth: number) {
    const cappedMonth = max && newYear === max[0] ? Math.min(newMonth, max[1]) : newMonth
    const dayLimit = max && newYear === max[0] && cappedMonth === max[1]
      ? Math.min(daysInMonth(newYear, cappedMonth), max[2])
      : daysInMonth(newYear, cappedMonth)
    setYMD({ year: newYear, month: cappedMonth, day: Math.min(day, dayLimit) })
  }

  // Keep the list short on mobile and extend it as the user moves through years.
  const firstYear = Math.max(1000, year - 10)
  const lastYear = max ? Math.min(max[0], year + 10) : Math.min(9999, year + 10)
  const monthLimit = max && year === max[0] ? max[1] : 12
  const dayLimit = max && year === max[0] && month === max[1]
    ? Math.min(daysInMonth(year, month), max[2])
    : daysInMonth(year, month)

  const date = [year, month, day].map(n => String(n).padStart(2, '0')).join('-')
  const field = 'mt-1 min-h-11 w-full rounded-xl border border-bone bg-surface px-1 text-base text-ink'
  return (
    <fieldset disabled={saving} className="space-y-5">
      <legend className="sr-only">Date</legend>
      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1fr)] gap-2 text-muted">
        <label><span className="text-sm">Month</span>
          <select className={field} value={month} onChange={e => changeYearMonth(year, Number(e.target.value))}>
            {months.slice(0, monthLimit).map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
        </label>
        <label><span className="text-sm">Day</span>
          <select className={field} value={day} onChange={e => setYMD({ year, month, day: Number(e.target.value) })}>
            {Array.from({ length: dayLimit }, (_, i) => <option key={i}>{i + 1}</option>)}
          </select>
        </label>
        <label><span className="text-sm">Year</span>
          <select className={field} value={year} onChange={e => changeYearMonth(Number(e.target.value), month)}>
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
