import {
  validRecipe,
  validWaferRun,
  type WaferRecipe,
  type WaferRun
} from './process'

import { ProcessWorker } from '../process-worker'
export class WaferRunner extends ProcessWorker<WaferRecipe, WaferRun> {
  constructor(
    allocate = () =>
      new Worker(new URL('./wafer.worker.ts', import.meta.url), {
        type: 'module'
      })
  ) {
    super(allocate, validRecipe, validWaferRun, 'Wafer etch')
  }
}
