import type { Frame } from '../domain/simulation'
import type { Size } from '../domain/viewport'
import type { Atlas } from '../views/cartography'

export type MonitorName = 'flight' | 'trace'
export interface MonitorOptions {
  atlas: Atlas
  seek: (time: number) => void
  rendered: () => void
}
export interface MonitorView {
  show: (frame: Frame, overhead: boolean) => void
  resize: (size: Size) => void
  dispose: () => void
}
export type Monitor = Pick<MonitorView, 'show'> & {
  dispose: () => Promise<void>
}

declare global {
  interface Window {
    startMonitor?: (
      name: MonitorName,
      options: MonitorOptions
    ) => Promise<Monitor>
  }
}
