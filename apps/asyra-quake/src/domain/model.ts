import { sites, start, end, clamp, phase, damage } from './district'
import { createSignals, sampleIndex } from './response'
import { linkAt, scenes } from './communications'
import { planPath, type Selection } from './routes'

export const defaults = (): Selection => ({
  site: 0,
  floor: 3,
  room: 0,
  retrofit: false,
  terminal: true,
  destination: 'auto'
})

export class Clock {
  private at = 0

  private epoch = 0

  speed = 0

  set(at: number, speed: number, now: number) {
    if (!Number.isFinite(at) || ![0, 0.5, 1, 2, 4].includes(speed)) {
      throw new Error('Invalid time change')
    }

    this.at = clamp(at, start, end)
    this.epoch = now
    this.speed = speed
  }

  read(now: number) {
    const t = this.at + ((now - this.epoch) * this.speed) / 1000

    if (t >= end && this.speed > 0) {
      this.set(start, this.speed, now)

      return start
    }

    return t
  }
}
export class Twin {
  readonly signals = createSignals()

  // One query per terrain state. The same path serves the household forecast,
  // the indoor plan and the 3D overlay when the user jumps between stages.
  private prior: { key: string; value: ReturnType<typeof planPath> }[] = []

  private comms?: { key: string; value: ReturnType<typeof linkAt> }

  constructor(
    private readonly route = planPath,
    private readonly relay = linkAt
  ) {}

  private paths(choice: Selection, stage: number) {
    const { site, floor, room, destination, retrofit } = choice
    const condition = damage(stage, retrofit)[site]
    const key = [site, floor, room, condition, destination].join('-')

    if (this.prior[stage]?.key !== key) {
      this.prior[stage] = { key, value: this.route(choice, stage, condition) }
    }

    return this.prior[stage].value
  }

  itinerary(choice: Selection) {
    return [start, scenes[1].delivery, scenes[2].delivery].map((time) => {
      const paths = this.paths(choice, phase(time))

      return {
        time,
        exit: paths.route?.exit ?? -1,
        distance: paths.route?.length ?? 0,
        meeting: paths.route?.meeting ?? '',
        closed: paths.blocked.every(Boolean)
      }
    })
  }

  sample(t: number, choice: Selection) {
    const stage = phase(t)
    const conditions = damage(stage, choice.retrofit)
    const { site, floor, room, terminal, retrofit } = choice

    if (
      !sites[site] ||
      !Number.isInteger(floor) ||
      floor < 1 ||
      floor > sites[site].levels ||
      !Number.isInteger(room) ||
      room < 0 ||
      room > 3
    ) {
      throw new Error('Invalid selection')
    }

    const slot = Math.floor(t)
    const channel = slot + '-' + terminal

    if (this.comms?.key !== channel) {
      this.comms = { key: channel, value: this.relay(slot, terminal) }
    }

    const index = sampleIndex(t)
    const pair = this.signals[site]
    const shaking = (t >= 0 && t < 12) || (t >= 52 && t < 62)

    return {
      t,
      choice,
      stage,
      conditions,
      building: sites[site],
      paths: this.paths(choice, stage),
      network: this.comms.value,
      index,
      signals: this.signals,
      basePeak: pair[0].envelope[index],
      retroPeak: pair[1].envelope[index],
      displacement: pair[Number(retrofit)].series[index],
      shaking
    }
  }
}
export type Itinerary = ReturnType<Twin['itinerary']>
export type Frame = ReturnType<Twin['sample']>
