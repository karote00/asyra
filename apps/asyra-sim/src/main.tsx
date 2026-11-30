import { createRoot } from 'react-dom/client'
import { Workbench } from './ui/shell/workbench'
import './ui/styles/index.css'

import { WaferWorkbench } from './ui/wafer/workbench'
import { EtchingWorkbench } from './ui/etching/workbench'

const params = new URLSearchParams(location.search)
const example =
  params.get('example') ?? (params.has('projectId') ? 'robot' : 'wafer')
const root = document.getElementById('root')

if (!root) {
  throw new Error('Missing application root')
}

const ProcessWorkbench =
  example === 'etching' ? EtchingWorkbench : WaferWorkbench

createRoot(root).render(
  <div className="mx-auto min-h-dvh w-full max-w-[96rem] min-[1537px]:border-x min-[1537px]:border-sim-divider">
    {example === 'robot' ? <Workbench /> : <ProcessWorkbench />}
  </div>
)
