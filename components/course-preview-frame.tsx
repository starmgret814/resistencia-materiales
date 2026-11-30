import type { ReactNode } from 'react'
import { defaultReadingPreferences, readingPreferenceStyle } from '@/lib/reading-preferences'

/** Match the public page's defaults, typography, gutters and reading column. */
export default function CoursePreviewFrame({ children }: { children: ReactNode }) {
  return <div className="reading-preferences-active course-preview-frame" style={readingPreferenceStyle(defaultReadingPreferences)}>
    <div className="textbook-reading-column mx-auto w-full min-w-0 px-5 pb-20 pt-8 sm:px-8 sm:pt-12 lg:px-10">{children}</div>
  </div>
}
