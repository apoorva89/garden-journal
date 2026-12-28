import { Suspense } from 'react'
import CropTimeline from './CropTimeline'

export default function CropTimelinePage() {
  return (
    <Suspense>
      <CropTimeline />
    </Suspense>
  )
}
