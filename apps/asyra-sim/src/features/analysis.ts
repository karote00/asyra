import { ProcessWorker } from '../analysis/process-worker'
import {
  validOpticalRecipe,
  type OpticalRecipe
} from '../analysis/lithography/model'
import {
  validOpticalRun,
  type OpticalRun
} from '../analysis/lithography/process'
import { WaferRunner } from '../analysis/wafer/runner'
import type { WaferRecipe, WaferRun } from '../analysis/wafer/process'
import { EtchingRunner } from '../analysis/etching/runner'
import type { EtchingInput } from '../analysis/etching/model'
import type { EtchingRun } from '../analysis/etching/result'
import { cancelFeatureTask, invokeFeatureTask, type Core } from '@asyra/core'
import type { ExperimentSnapshot } from '../analysis/contracts'
import type { AnalysisResult } from '../analysis/result'
import type { AnalysisProgress } from '../analysis/runner'
import { FeatureNames } from '../constants'

export interface AnalysisService {
  run(
    snapshot: ExperimentSnapshot,
    signal: AbortSignal
  ): Promise<AnalysisResult>
  isRunning(): boolean
  getProgress(): AnalysisProgress | null
  dispose(): Promise<void>
}

export type AnalysisFeatureApi = Record<string, unknown> & {
  run(
    snapshot: ExperimentSnapshot,
    options?: { signal?: AbortSignal }
  ): Promise<AnalysisResult>
  runOptical(source: OpticalRecipe): Promise<OpticalRun>
  runWafer(source: WaferRecipe): Promise<WaferRun>
  runEtching(
    input: EtchingInput,
    options?: { signal?: AbortSignal }
  ): Promise<EtchingRun>
  cancel(): boolean
  isRunning(): boolean
  getProgress(): AnalysisProgress | null
}

export function installAnalysisFeature(
  core: Core,
  service: AnalysisService
): AnalysisFeatureApi {
  const optical = new ProcessWorker<OpticalRecipe, OpticalRun>(
    () =>
      new Worker(
        new URL(
          '../analysis/lithography/lithography.worker.ts',
          import.meta.url
        ),
        { type: 'module' }
      ),
    validOpticalRecipe,
    validOpticalRun,
    'Lithography'
  )
  const wafer = new WaferRunner()
  const etching = new EtchingRunner()
  const api: AnalysisFeatureApi = {
    run: (snapshot, options) => {
      const input = structuredClone(snapshot)

      return invokeFeatureTask<
        { snapshot: ExperimentSnapshot },
        AnalysisResult
      >(FeatureNames.ANALYZE_EXPERIMENT, { snapshot: input }, options)
    },

    runOptical: (source) =>
      invokeFeatureTask<{ optical: OpticalRecipe }, OpticalRun>(
        FeatureNames.ANALYZE_EXPERIMENT,
        { optical: structuredClone(source) }
      ),

    runWafer: (source) =>
      invokeFeatureTask<{ wafer: WaferRecipe }, WaferRun>(
        FeatureNames.ANALYZE_EXPERIMENT,
        { wafer: structuredClone(source) }
      ),

    runEtching: (source, options) =>
      invokeFeatureTask<{ etching: EtchingInput }, EtchingRun>(
        FeatureNames.ANALYZE_EXPERIMENT,
        { etching: structuredClone(source) },
        options
      ),

    cancel: () => cancelFeatureTask(FeatureNames.ANALYZE_EXPERIMENT),

    isRunning: () =>
      service.isRunning() ||
      etching.running ||
      wafer.running ||
      optical.running,

    getProgress: () => service.getProgress()
  }

  core.defineFeature(FeatureNames.ANALYZE_EXPERIMENT, undefined, {
    priority: 90,
    exclusive: true,
    api,

    task: (
      input: unknown,
      { signal }
    ): Promise<AnalysisResult | EtchingRun | OpticalRun | WaferRun> => {
      if (
        service.isRunning() ||
        etching.running ||
        wafer.running ||
        optical.running
      ) {
        throw new Error('Analysis already running')
      }

      if (
        input &&
        typeof input === 'object' &&
        'optical' in input &&
        validOpticalRecipe(input.optical)
      ) {
        return optical.run(input.optical, signal)
      }

      if (input && typeof input === 'object' && 'wafer' in input) {
        return wafer.run(input.wafer as WaferRecipe, signal)
      }

      if (input && typeof input === 'object' && 'etching' in input) {
        return etching.run(input.etching as EtchingInput, signal)
      }

      if (!input || typeof input !== 'object' || !('snapshot' in input)) {
        throw new Error('Invalid analysis Feature input')
      }

      return service.run(
        (input as { snapshot: ExperimentSnapshot }).snapshot,
        signal
      )
    }
  })
  core.registerRuntimeCleanup(FeatureNames.ANALYZE_EXPERIMENT, () => {
    optical.dispose()
    wafer.dispose()
    etching.dispose()

    return service.dispose()
  })

  return api
}
