import { subscribeToDiagnosticCounters } from '@asyra/utils'

let counters: Record<string, number> = {}
let release: (() => void) | undefined

export function observeRenderCounters() {
  release?.()
  counters = {}

  release = subscribeToDiagnosticCounters((name, value) => {
    counters[name] = (counters[name] ?? 0) + value
  })
}

export function readRenderCounters() {
  return { ...counters }
}
