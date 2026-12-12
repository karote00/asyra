export interface Point {
  x: number
  y: number
}

export const point = (x: number, y: number): Point => ({ x, y })

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export const start = -15,
  end = 165
export const sites = [
  {
    id: 'A',
    year: 1987,
    material: 'Concrete',
    name: 'Harbor Homes',
    x: -110,
    y: 40,
    levels: 6,
    residents: 12,
    period: 0.71
  },
  {
    id: 'B',
    year: 1976,
    material: 'Concrete',
    name: 'Apartments',
    x: -10,
    y: -60,
    levels: 9,
    residents: 18,
    period: 1.1
  },
  {
    id: 'C',
    year: 2011,
    material: 'Steel',
    name: 'Health center',
    x: 90,
    y: 40,
    levels: 5,
    residents: 10,
    period: 0.58
  },
  {
    id: 'D',
    year: 1991,
    material: 'Concrete',
    name: 'School',
    x: -210,
    y: -60,
    levels: 4,
    residents: 14,
    period: 0.48
  }
] as const

export type Site = (typeof sites)[number]
export const xRoads = [-260, -160, -60, 40, 140, 240, 340]
export const yRoads = [-210, -110, -10, 90, 190]

export const river = (y: number) => 194 + Math.sin(y / 72) * 10

export const fault = (y: number) =>
  -23 + 0.32 * y + Math.sin(y / 17) * 4 + Math.cos(y / 4) * 1.5

export const height = (x: number, y: number) => {
  const d = Math.abs(x - river(y))
  const foot =
    6 + 3 * Math.sin(x / 110 + y / 74) + 2 * Math.cos(y / 51 - x / 44)
  const rise = clamp((-y - 165) / 180, 0, 1) + clamp((-x - 285) / 240, 0, 1)

  return (
    foot +
    rise *
      (43 + 16 * Math.sin(x / 53 + y / 106) + 13 * Math.sin(y / 37 + x / 24)) -
    clamp((30 - d) / 12, 0, 1) * 13
  )
}

export function shift(x: number, y: number, stage: number) {
  if (!stage) {
    return 0
  }

  const dist = x - fault(y)

  return (
    (stage === 1 ? 1 : 1.4) *
    (dist < 0 ? -1.8 : 3.4) *
    Math.exp(-Math.abs(dist) / 138)
  )
}

export const surface = (p: Point, stage: number) =>
  height(p.x, p.y) + shift(p.x, p.y, stage)

export const phase = (time: number) => {
  if (time < 4) {
    return 0
  }

  return time < 54 ? 1 : 2
}

export const groundLoss = 5

export type Damage = 'intact' | 'cracked' | 'partial' | 'collapsed'
// Scenario states are authored exercise outcomes. They do not rate real structures.
const outcomes: Damage[][] = [
  ['intact', 'intact', 'intact', 'intact'],
  ['cracked', 'collapsed', 'intact', 'cracked'],
  ['partial', 'collapsed', 'cracked', 'partial'],
  ['intact', 'partial', 'intact', 'intact'],
  ['cracked', 'partial', 'intact', 'cracked']
]

export function damage(stage: number, retrofit: boolean) {
  return outcomes[stage && retrofit ? stage + 2 : stage]
}

export const levelLoss = {
  intact: 0,
  cracked: 0,
  partial: 0.32,
  collapsed: 0.87
}
export const tones = {
  intact: 0x68e5ce,
  cracked: 0xffc267,
  partial: 0xff895c,
  collapsed: 0xf7655f
}

export const stamp = (time: number) => {
  const n = Math.floor(Math.abs(time))

  return (
    'T' +
    (time < 0 ? '−' : '+') +
    String(Math.floor(n / 60)).padStart(2, '0') +
    ':' +
    String(n % 60).padStart(2, '0')
  )
}

export function rng(seed: number) {
  let n = seed >>> 0

  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0

    return n / 4294967296
  }
}
