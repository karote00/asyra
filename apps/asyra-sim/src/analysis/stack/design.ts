import { hasExactOwnKeys } from '../../domain/records'
import { inRange } from '../lithography/model'
import {
  insideField,
  validMask,
  type Aperture,
  type Point
} from '../pattern/mask'
import type { PatternStudy } from '../pattern/study'

export interface Film {
  material: 'Nitride' | 'Glass'
  nm: number
  relativeRate: number
}
export interface StackDesign {
  method: 'aligned-contact-v1'
  first: Aperture[]
  firstExposure: number
  firstDevelopment: number
  firstEtch: number
  consumedFraction: number
  films: Film[]
  offset: Point
  probes: Point[]
  dosePercent: number
  distribution: 'uniform' | 'centered'
}
export type ContactStudy = PatternStudy & { stack: StackDesign }

export function translateMask(
  apertures: Aperture[],
  offset: Point
): Aperture[] {
  const shift = ({ x, y }: Point) => ({ x: x + offset.x, y: y + offset.y })

  return apertures.map((a) =>
    a.kind === 'polygon'
      ? { ...a, vertices: a.vertices.map(shift) }
      : { ...a, ...shift(a) }
  )
}

function point(value: unknown): value is Point {
  return (
    hasExactOwnKeys(value, ['x', 'y']) &&
    typeof value.x === 'number' &&
    typeof value.y === 'number' &&
    insideField(value.x, value.y)
  )
}

function validFilm(f: unknown) {
  return (
    hasExactOwnKeys(f, ['material', 'nm', 'relativeRate']) &&
    (f.material === 'Nitride' || f.material === 'Glass') &&
    inRange(f.nm, 10, 600) &&
    inRange(f.relativeRate, 0.1, 5)
  )
}

export function validStack(value: unknown, study: PatternStudy, pitch: number) {
  if (
    !hasExactOwnKeys(value, [
      'method',
      'first',
      'firstExposure',
      'firstDevelopment',
      'firstEtch',
      'consumedFraction',
      'films',
      'offset',
      'probes',
      'dosePercent',
      'distribution'
    ]) ||
    !Array.isArray(value.probes) ||
    !Array.isArray(value.films)
  ) {
    return false
  }

  const points = [study.probe, ...value.probes]

  return (
    value.method === 'aligned-contact-v1' &&
    !study.program &&
    validMask(value.first, pitch) &&
    point(value.offset) &&
    validMask(translateMask(study.apertures, value.offset), pitch) &&
    inRange(value.firstExposure, 0, 8) &&
    inRange(value.firstDevelopment, 0, 12) &&
    inRange(value.firstEtch, 1, 3600) &&
    inRange(value.consumedFraction, 0, 1) &&
    value.films.length >= 1 &&
    value.films.length <= 3 &&
    Array.from(value.films).every(validFilm) &&
    points.length >= 2 &&
    points.length <= 6 &&
    points.every(point) &&
    new Set(points.map((p) => [p.x, p.y].join())).size === points.length &&
    inRange(value.dosePercent, 0, 30) &&
    (value.distribution === 'uniform' || value.distribution === 'centered') &&
    study.sources.length === 1 &&
    study.developmentSeconds.length === 1 &&
    study.exposureSeconds.length <= 7 &&
    study.etchSeconds.length <= 7 &&
    study.exposureSeconds.every(
      (s) => s * (1 + Number(value.dosePercent) / 100) <= 8
    ) &&
    study.substrate.diameterMm / study.substrate.pitchMm <= 20
  )
}
