export interface FrameScheduler {
  request: (callback: (time: number) => void) => number
  cancel: (handle: number) => void
  now: () => number
}
