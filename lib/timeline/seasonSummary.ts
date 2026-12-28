import type { CropEvent, CropInstance } from '../db'

export function seasonSummary(source: CropInstance['source'], events: CropEvent[]) {
  const boxes: { label: string; date: string }[] = []
  if (!events.length) return boxes

  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date))
  const seed = source.type === 'seed'
  const origin = sorted.find(event => event.type === (seed ? 'sown' : 'nursery_pickup'))
  const transplant = sorted.find(event => event.type === 'transplanted')
  if (origin) boxes.push({ label: seed ? 'Sowed' : 'Picked up', date: origin.date })
  if (transplant && (seed || transplant.date !== origin?.date)) {
    boxes.push({ label: 'Transplanted', date: transplant.date })
  }

  const harvests = sorted.filter(event => event.type === 'harvest')
  boxes.push(
    { label: 'First harvest', date: harvests[0]?.date ?? '—' },
    { label: 'Last harvest', date: harvests.length > 1 ? harvests[harvests.length - 1].date : '—' },
  )
  return boxes
}
