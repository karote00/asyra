import { createRoot } from 'react-dom/client'
import { Workbench } from './ui/shell/workbench'
import './ui/styles/index.css'

import { EtchingWorkbench } from './ui/etching/workbench'

const params = new URLSearchParams(location.search)
const example =
  params.get('example') ?? (params.has('projectId') ? 'robot' : 'etching')
const root = document.getElementById('root')

if (!root) {
  throw new Error('Missing application root')
}

createRoot(root).render(
  example === 'robot' ? <Workbench /> : <EtchingWorkbench />
)
