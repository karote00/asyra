import {
  clamp,
  origin,
  point,
  type Aircraft,
  type Exercise,
  type Point
} from './exercises'

export class Playback {
  private readonly start: number

  private anchor: number

  private offset = origin

  private live = true

  private rate = 1

  constructor(
    now: number,
    private readonly initial = origin
  ) {
    this.offset = initial
    this.start = now
    this.anchor = now
  }

  edge(now: number) {
    return this.initial + (now - this.start) / 1000
  }

  sample(now: number) {
    const edge = this.edge(now)
    const time = this.offset + (this.rate * (now - this.anchor)) / 1000

    if (this.rate > 0 && time >= edge) {
      this.live = true
    }

    return {
      time: this.live ? edge : time,
      edge,
      rate: this.live ? 1 : this.rate,
      live: this.live
    }
  }

  seek(time: number, now: number, rate = 0) {
    if (!Number.isFinite(time) || ![0, 1, 2, 4].includes(rate)) {
      throw new RangeError('Invalid playback position or rate')
    }

    const edge = this.sample(now).edge

    this.anchor = now
    this.offset = clamp(time, 0, edge)
    this.live = rate > 0 && this.offset === edge
    this.rate = rate
  }
}

export function location(unit: Aircraft, time: number) {
  const angle = (time * 2 * Math.PI) / unit.period + unit.phase
  const x = unit.radius * Math.cos(angle)
  const y = unit.radius * 0.68 * Math.sin(angle)

  return point(unit.x + x - y * 0.34, unit.y + y + x * 0.34)
}

export type Pose = ReturnType<typeof pose>

export function pose(unit: Aircraft, time: number) {
  const position = location(unit, time)
  const next = location(unit, time + 0.1)
  const heading = Math.atan2(next.y - position.y, next.x - position.x)
  const height = unit.radius * 0.92 + Math.sin(time / 11 + unit.phase) * 12

  return {
    ...position,
    heading,
    height,
    speed: Math.hypot(next.x - position.x, next.y - position.y) * 100
  }
}

export type Frame = ReturnType<Simulation['sample']>
export class Simulation {
  readonly trails: Point[][]

  private previous?: { time: number; poses: Pose[] }

  constructor(
    readonly exercise: Exercise,
    private readonly evaluate = pose
  ) {
    this.trails = exercise.aircraft.map((unit) =>
      Array.from({ length: 97 }, (_, i) =>
        location(unit, (i * unit.period) / 96)
      )
    )
  }

  sample(
    playback: ReturnType<Playback['sample']>,
    selected: number,
    reports = this.exercise.reports
  ) {
    const { time } = playback

    if (this.previous?.time !== time) {
      this.previous = {
        time,
        poses: this.exercise.aircraft.map((unit) => this.evaluate(unit, time))
      }
    }

    const poses = this.previous.poses

    return {
      ...playback,
      exercise: this.exercise,
      reports,
      poses,
      selected,
      focus: poses[selected]
    }
  }
}
