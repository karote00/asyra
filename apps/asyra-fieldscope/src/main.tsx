import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
const Workspace =
  new URLSearchParams(location.search).get('workspace') === 'arm'
    ? lazy(() =>
        import('./ui/arm-bench').then((m) => ({ default: m.ArmBench }))
      )
    : lazy(() =>
        import('./ui/workbench').then((m) => ({ default: m.Workbench }))
      )

import './ui/styles.css'
import { LocaleProvider } from './ui/i18n/locale'

const host = document.getElementById('root')

if (!host) {
  throw new Error('Missing app root')
}

createRoot(host).render(
  <LocaleProvider>
    <Suspense>
      <Workspace />
    </Suspense>
  </LocaleProvider>
)
