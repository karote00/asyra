import { sites, end, start, clamp } from './district'

export const hz = 100
const size = (end - start) * hz + 1

export const pulse = (t: number) =>
  t < 0
    ? 0
    : Math.min(t * 3, 1) *
      Math.exp(-0.15 * t) *
      (Math.sin(t * 7.2) +
        0.62 * Math.sin(t * 10.4) +
        0.38 * Math.cos(15 * t) +
        0.29 * Math.sin(24 * t))

export const oscillator = (period: number, retrofit: boolean) => ({
  period: period * (retrofit ? 0.82 : 1),
  damping: retrofit ? 0.23 : 0.06
})

// Relative response of a unit-mass, linear damped oscillator to a synthetic
// ground input, integrated at a fixed 100 Hz independent of playback speed.
export function response(
  period: number,
  retrofit: boolean,
  ground: Float32Array
) {
  const series = new Float32Array(ground.length)
  const envelope = new Float32Array(ground.length)
  const spec = oscillator(period, retrofit)
  const omega = (2 * Math.PI) / spec.period,
    damping = spec.damping
  let x = 0,
    v = 0,
    peak = 0

  for (let i = 0; i < series.length; i++) {
    v += (-ground[i] - 2 * damping * omega * v - omega * omega * x) / hz
    x += v / hz
    series[i] = x * 1000
    peak = Math.max(peak, Math.abs(series[i]))
    envelope[i] = peak
  }

  return { series, envelope }
}

export function createSignals() {
  const ground = Float32Array.from({ length: size }, (_, i) => {
    const t = start + i / hz

    return 1.8 * (pulse(t) + 0.62 * pulse(t - 52))
  })

  return sites.map(
    (site) =>
      [
        response(site.period, false, ground),
        response(site.period, true, ground)
      ] as const
  )
}

export function comparePeaks(signals: ReturnType<typeof createSignals>) {
  return signals.map((pair) =>
    pair.map((signal) => signal.envelope[signal.envelope.length - 1])
  )
}

export type Signals = ReturnType<typeof createSignals>

export const sampleIndex = (time: number) =>
  clamp(Math.floor((time - start) * hz), 0, size - 1)
