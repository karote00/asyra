import type { Pose } from '../domain/simulation'
import type { Frame } from '../domain/simulation'
import type { Monitor, MonitorOptions } from './monitor-contract'
import { connectMonitor } from './link'

export type AuxName = 'left' | 'right'
type Mount = (
  host: HTMLElement,
  name: 'flight',
  options: MonitorOptions
) => Promise<Monitor>

export function remainingCameras(selected: number) {
  return [0, 1, 2].filter((i) => i !== selected)
}

export class AuxiliaryViews {
  private active: Monitor[] = []

  private pending?: Promise<void>

  private closed = false

  constructor(private readonly mount: Mount = connectMonitor) {}

  private visible = false

  async prepare(
    hosts: Record<AuxName, HTMLElement>,
    options: (key: AuxName) => MonitorOptions
  ) {
    if (this.closed || this.pending || this.active.length) {
      throw new Error('Camera change unavailable')
    }

    this.pending = this.open(hosts, options)
    try {
      await this.pending
    } finally {
      this.pending = undefined
    }
  }

  toggle() {
    if (this.closed || this.active.length !== 2) {
      throw new Error('Camera pair unavailable')
    }

    this.visible = !this.visible

    return this.visible
  }

  private async open(
    hosts: Record<AuxName, HTMLElement>,
    options: (key: AuxName) => MonitorOptions
  ) {
    const names: AuxName[] = ['left', 'right']
    const results = await Promise.allSettled(
      names.map((key) => this.mount(hosts[key], 'flight', options(key)))
    )

    for (const result of results) {
      if (result.status === 'fulfilled') {
        this.active.push(result.value)
      }
    }

    const error = results.find((r) => r.status === 'rejected')

    if (error || this.closed) {
      await this.release()
      if (error) {
        throw error.reason
      }
    }
  }

  show(frame: Frame) {
    if (!this.visible || this.closed) {
      return
    }

    const indices = remainingCameras(frame.selected)

    this.active.forEach((monitor, i) => {
      const selected = indices[i]
      const focus: Pose = frame.poses[selected]

      monitor.show({ ...frame, selected, focus }, false)
    })
  }

  private async release() {
    await Promise.all(this.active.splice(0).map((view) => view.dispose()))
  }

  async dispose() {
    this.closed = true
    try {
      await this.pending
    } finally {
      await this.release()
    }
  }
}
