import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DEFAULT_CONFIGURATION } from '@asyra/fieldscope/farm-configuration'
import { SiteGeometry } from '@asyra/fieldscope/site-geometry'
import {
  INITIAL_VIEW,
  buildSiteMeshes
} from '@asyra/fieldscope/site-projection'
import { assembleHarvester } from '../harvester-rig'
import { selectHarvestStation, harvestCandidates } from '../harvester-field'
import type { Point } from '../../domain/harvester-session'
import { continuousOrigin } from '../harvest-station'

export function requireGeometry<T>(value: T | null | undefined): T {
  if (value == null) {
    throw new Error('Missing expected greenhouse geometry')
  }

  return value
}

export async function mountedGreenhouse() {
  const bytes = await readFile(
    new URL('../../../design/arm-study/arm.glb', import.meta.url)
  )
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ''
  )
  const geometry = new SiteGeometry()
  const site = geometry.prepareScene(
    DEFAULT_CONFIGURATION,
    buildSiteMeshes(DEFAULT_CONFIGURATION, geometry)
  )
  const station = selectHarvestStation(
    site,
    DEFAULT_CONFIGURATION,
    INITIAL_VIEW,
    true,
    true
  )

  if (!station?.selected || !station.target) {
    throw new Error('Missing paired operating station')
  }

  return { site, station, rig: assembleHarvester(scene) }
}

export function complete<T>(steps: Generator<unknown, T>) {
  let step = steps.next()

  while (!step.done) {
    step = steps.next()
  }

  return step.value
}

export async function commissioned() {
  const { site, rig } = await mountedGreenhouse()

  const at = (point: Point) =>
    selectHarvestStation(
      site,
      DEFAULT_CONFIGURATION,
      INITIAL_VIEW,
      true,
      true,
      point
    )

  const station = requireGeometry(at(continuousOrigin))
  const candidates = harvestCandidates(site, station)
  const sources = ['80/fruit-8', '81/fruit-6', '82/fruit-8'].map((key) =>
    requireGeometry(
      candidates.find((s) => s.selected.id === 'plant-3-11-left-' + key)
    )
  )

  return { site, rig, station, sources, at, candidates }
}
