import type { Vec } from '../assets/geometry'
import { OFFICE_FIT, OFFICE_FLOORS, referencePoint } from './office-layout'

export type InteriorStage =
  'structure' | 'tables-and-chairs' | 'room-furnishings'
export const INTERIOR_REVIEW_STAGE: InteriorStage = 'room-furnishings'

export const ACTORS = [
  {
    id: 'mina',
    name: 'Mina',
    role: 'Designer',
    activity: 'Shaping a new idea',
    position: OFFICE_FIT.furniture['desk-chair'].position as Vec,
    rotation: 0,
    seatHeight: 0.35 * OFFICE_FIT.furniture['desk-chair'].scale[2],
    profile: 'woman' as const,
    color: 0xf2ecdf,
    status: 'Working'
  },
  {
    id: 'leo',
    name: 'Leo',
    role: 'Planner',
    activity: 'Thinking over coffee',
    position: OFFICE_FIT.furniture['meeting-chair-left'].position as Vec,
    rotation: OFFICE_FIT.furniture['meeting-chair-left'].rotation,
    seatHeight: 0.33 * OFFICE_FIT.furniture['meeting-chair-left'].scale[2],
    profile: 'man' as const,
    color: 0xeee4d1,
    status: 'Thinking'
  },
  {
    id: 'sage',
    name: 'Sage',
    role: 'Builder',
    activity: 'Taking a coffee break',
    position: referencePoint([857, 375], 2, OFFICE_FLOORS.pantry),
    rotation: 25,
    profile: 'man' as const,
    color: 0x87957b,
    status: 'On a break'
  },
  {
    id: 'kai',
    name: 'Kai',
    role: 'Researcher',
    activity: 'A little fresh air',
    position: [-1.5, -3.45, 0.03] as Vec,
    rotation: -35,
    profile: 'man' as const,
    color: 0xf2ece2,
    status: 'Walking'
  },
  {
    id: 'noah',
    name: 'Noah',
    role: 'Writer',
    activity: 'Enjoying the riverside',
    position: [4.25, -1.91, 0.18] as Vec,
    rotation: 0,
    seatHeight: 0.408,
    profile: 'man' as const,
    color: 0xc48b55,
    status: 'Resting'
  }
] as const
export const PLACES = [
  {
    id: 'office',
    name: 'Office',
    description: 'Home base',
    icon: 'home',
    target: [0, 0, 0.9] as Vec
  },
  {
    id: 'work',
    name: 'Work room',
    description: 'Desk, shelves, ideas',
    icon: 'table',
    target: [-2, -1.2, OFFICE_FLOORS.work + 0.55] as Vec
  },
  {
    id: 'trees',
    name: 'Street trees',
    description: 'Leaves and branches',
    icon: 'leaf',
    target: [4.35, 2.4, 1.65] as Vec
  },
  {
    id: 'tea',
    name: 'Tea point',
    description: 'Coffee, chats, ideas',
    icon: 'cup',
    target: referencePoint([856, 302], 2, OFFICE_FLOORS.pantry + 0.55).map(
      (v, axis) => (axis === 1 ? v + 1 : v)
    ) as Vec
  },
  {
    id: 'lounge',
    name: 'Lounge',
    description: 'Room to slow down',
    icon: 'sofa',
    target: [1.55, -1.5, OFFICE_FLOORS.lounge + 0.4] as Vec
  },
  {
    id: 'table',
    name: 'Meeting corner',
    description: 'Small room, big ideas',
    icon: 'table',
    target: [-1.48, 2.53, OFFICE_FLOORS.discussion + 0.55] as Vec
  },
  {
    id: 'park',
    name: 'Riverside',
    description: 'Fresh air, new views',
    icon: 'leaf',
    target: [4.2, -2.4, 0.6] as Vec
  }
] as const
