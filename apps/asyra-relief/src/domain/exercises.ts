export interface Point {
  x: number
  y: number
}
export type Scenario = 'flood' | 'fire'
export interface Report extends Point, Record<string, unknown> {
  id: string
  time: number
  place: string
  title: string
  detail: string
  priority: 'Urgent' | 'Watch' | 'Info'
}
export type Aircraft = Point & {
  name: string
  role: string
  color: number
  radius: number
  period: number
  phase: number
}

export interface Exercise {
  id: Scenario
  title: string
  region: string
  hazard: string
  reports: readonly Report[]
  aircraft: readonly Aircraft[]
}

export const exercises: Record<Scenario, Exercise> = {
  flood: {
    id: 'flood',
    title: 'Flood rescue',
    region: 'Alder Valley',
    hazard: 'Flood extent',
    aircraft: [
      {
        name: 'Helix 01',
        role: 'Rescue helicopter',
        color: 0x55ecc8,
        x: 465,
        y: 371,
        radius: 154,
        period: 148,
        phase: 0.6
      },
      {
        name: 'Scout 02',
        role: 'Survey drone',
        color: 0x84cbff,
        x: 690,
        y: 310,
        radius: 107,
        period: 109,
        phase: 3.3
      },
      {
        name: 'Scout 03',
        role: 'Survey drone',
        color: 0xc8adff,
        x: 385,
        y: 505,
        radius: 102,
        period: 99,
        phase: 4.6
      }
    ],
    reports: [
      {
        id: 'F04',
        time: 355,
        place: 'Eastbank',
        title: 'Rooftop assistance',
        priority: 'Urgent',
        x: 650,
        y: 412,
        detail:
          'Four residents are waiting on the roof of the old mill. The field team has requested a headcount check.'
      },
      {
        id: 'F03',
        time: 291,
        place: 'Alder Bridge',
        title: 'Bridge closed',
        priority: 'Watch',
        x: 442,
        y: 285,
        detail:
          'The bridge deck is under water. The west bank team has marked both approaches closed.'
      },
      {
        id: 'F02',
        time: 158,
        place: 'Lower Grove',
        title: 'Shelter open',
        priority: 'Info',
        x: 279,
        y: 451,
        detail:
          'The community hall has opened a reception desk. Twelve spaces are available in this exercise.'
      },
      {
        id: 'F01',
        time: 62,
        place: 'North Mill',
        title: 'Power outage',
        priority: 'Watch',
        x: 582,
        y: 192,
        detail:
          'The field unit reports an outage at the mill. The site manager is accounting for staff.'
      }
    ]
  },
  fire: {
    id: 'fire',
    title: 'Wildfire response',
    region: 'Ember Ridge',
    hazard: 'Burn perimeter',
    aircraft: [
      {
        name: 'Helix 04',
        role: 'Rescue helicopter',
        color: 0x55ecc8,
        x: 635,
        y: 344,
        radius: 126,
        period: 174,
        phase: 2.4
      },
      {
        name: 'Scout 05',
        role: 'Survey drone',
        color: 0x84cbff,
        x: 368,
        y: 395,
        radius: 141,
        period: 125,
        phase: 1.2
      },
      {
        name: 'Scout 06',
        role: 'Survey drone',
        color: 0xc8adff,
        x: 536,
        y: 520,
        radius: 110,
        period: 98,
        phase: 0.2
      }
    ],
    reports: [
      {
        id: 'W04',
        time: 361,
        place: 'Summit Lodge',
        title: 'Missing hikers',
        priority: 'Urgent',
        x: 739,
        y: 329,
        detail:
          'Two hikers have not checked in with the lodge team. The registrar is reviewing the visitor log.'
      },
      {
        id: 'W03',
        time: 322,
        place: 'Cedar Pass',
        title: 'Smoke reported',
        priority: 'Watch',
        x: 563,
        y: 248,
        detail:
          'A field observer recorded smoke over the pass. The exercise coordinator is awaiting a visibility report.'
      },
      {
        id: 'W02',
        time: 177,
        place: 'Lake School',
        title: 'Assembly point open',
        priority: 'Info',
        x: 354,
        y: 366,
        detail:
          'School staff have opened the gym and started a headcount. The first group has arrived.'
      },
      {
        id: 'W01',
        time: 80,
        place: 'South Fork',
        title: 'Road closed',
        priority: 'Watch',
        x: 512,
        y: 535,
        detail:
          'A fallen tree blocks the approach to South Fork. The road crew has confirmed the closure.'
      }
    ]
  }
}
export const origin = 375

export const point = (x: number, y: number): Point => ({ x, y })

export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n))

export function stamp(seconds: number) {
  const clock = Math.floor(seconds) + 9 * 3600

  return [
    Math.floor(clock / 3600) % 24,
    Math.floor(clock / 60) % 60,
    clock % 60
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

export const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')
