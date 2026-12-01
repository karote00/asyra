import { coordinate, optics } from './model'

/** First-order upwind fast marching. Only accepted neighbours supply arrival times. */
export function developerArrival(
  speed: ArrayLike<number>,
  n: number,
  layers: number,
  dx: number,
  dz: number
) {
  if (
    speed.length !== n * (layers + 1) ||
    Array.from(speed).some((v) => !Number.isFinite(v) || v < 0)
  ) {
    throw Error('Invalid developer speed field')
  }

  const time = new Float64Array(speed.length).fill(Infinity)
  const accepted = new Uint8Array(time.length)

  for (let j = 0; j < n; j++) {
    if (speed[j] > 0) {
      time[j] = 0
    }
  }

  const value = (i: number) => (accepted[i] ? time[i] : Infinity)

  function update(i: number) {
    if (accepted[i] || !speed[i]) {
      return
    }

    const x = i % n
    const a = Math.min(
      x ? value(i - 1) : Infinity,
      x < n - 1 ? value(i + 1) : Infinity
    )
    const b = Math.min(
      i >= n ? value(i - n) : Infinity,
      i + n < time.length ? value(i + n) : Infinity
    )
    const s = 1 / speed[i]
    let t = Math.min(a + dx * s, b + dz * s)

    if (t > Math.max(a, b)) {
      const wx = 1 / dx ** 2,
        wz = 1 / dz ** 2,
        w = wx + wz

      t = (a * wx + b * wz + Math.sqrt(w * s * s - wx * wz * (a - b) ** 2)) / w
    }

    time[i] = Math.min(time[i], t)
  }

  for (;;) {
    let best = Infinity,
      i = -1

    for (let j = 0; j < time.length; j++) {
      if (!accepted[j] && time[j] < best) {
        best = time[j]
        i = j
      }
    }

    if (i < 0) {
      break
    }

    accepted[i] = 1
    if (i % n) {
      update(i - 1)
    }

    if (i % n < n - 1) {
      update(i + 1)
    }

    if (i >= n) {
      update(i - n)
    }

    if (i + n < time.length) {
      update(i + n)
    }
  }

  return time
}

export function developedDepths(
  arrival: readonly number[],
  seconds: number,
  n: number = optics.columns,
  layers: number = optics.layers
) {
  return Array.from({ length: n }, (_, j) => {
    if (seconds <= 0) {
      return 0
    }

    for (let z = 1; z <= layers; z++) {
      const end = arrival[z * n + j],
        start = arrival[(z - 1) * n + j]

      if (end > seconds) {
        return (
          ((z - 1 + (seconds - start) / (end - start)) * optics.thickness) /
          layers
        )
      }
    }

    return optics.thickness
  })
}

export function clearedIntervals(
  arrival: readonly number[],
  seconds: number,
  layer: number = optics.layers,
  n: number = optics.columns
) {
  const row = arrival.slice(layer * n, (layer + 1) * n)
  const intervals: [number, number][] = []

  const boundary = (i: number) =>
    coordinate(i, n) +
    (((seconds - row[i]) / (row[i + 1] - row[i])) * optics.width) / n

  let start: number | null = null

  for (let j = 0; j < n; j++) {
    if (row[j] <= seconds && start === null) {
      start = j === 0 ? -optics.width / 2 : boundary(j - 1)
    }

    if (start !== null && (j === n - 1 || row[j + 1] > seconds)) {
      intervals.push([start, j === n - 1 ? optics.width / 2 : boundary(j)])
      start = null
    }
  }

  return intervals
}
