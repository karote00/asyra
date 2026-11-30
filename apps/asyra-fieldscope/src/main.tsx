import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import './ui/styles.css'
import { LocaleProvider } from './ui/i18n/locale'

const Workspace = lazy(() => {
  switch (new URLSearchParams(location.search).get('workspace')) {
    case 'robot':
      return import('./ui/harvester').then((module) => ({
        default: module.Harvester
      }))
    case 'arm':
      return import('./ui/arm-bench').then((module) => ({
        default: module.ArmBench
      }))
    default:
      return import('./ui/workbench').then((module) => ({
        default: module.Workbench
      }))
  }
})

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
