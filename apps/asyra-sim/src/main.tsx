import { createRoot } from 'react-dom/client'
import { PatternWorkbench } from './ui/pattern/workbench'
import { Workbench } from './ui/shell/workbench'
import './ui/styles/index.css'

import { LithographyWorkbench } from './ui/lithography/workbench'
import { WaferWorkbench } from './ui/wafer/workbench'
import { EtchingWorkbench } from './ui/etching/workbench'

const params = new URLSearchParams(location.search)
const example =
  params.get('example') ?? (params.has('projectId') ? 'robot' : 'wafer')
const root = document.getElementById('root')

if (!root) {
  throw new Error('Missing application root')
}

const workbenches: Record<string, typeof WaferWorkbench> = {
  pattern: PatternWorkbench,
  lithography: LithographyWorkbench,
  etching: EtchingWorkbench,
  robot: Workbench,
  wafer: WaferWorkbench
}
const ProcessWorkbench = Object.hasOwn(workbenches, example)
  ? workbenches[example]
  : WaferWorkbench

createRoot(root).render(
  <div className="mx-auto min-h-dvh w-full max-w-[1600px]">
    <ProcessWorkbench />
  </div>
)
