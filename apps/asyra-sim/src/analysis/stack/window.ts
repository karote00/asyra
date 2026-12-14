import { hasExactOwnKeys } from '../../domain/records'
import { connectedWidth, probeIndex } from '../pattern/material'
import type { Grid } from '../pattern/mask'
import type { Trial } from '../pattern/search'
import { column, deposit } from './material'
import type { ContactStudy } from './design'

export interface WindowScore {
  yieldFraction: number
  nominal: number
  worst: number
  doseImpact: number
  rateImpact: number
  worstErrorUm: number
}

export function validScore(value: unknown) {
  const keys = ['yieldFraction', 'nominal', 'worst', 'doseImpact', 'rateImpact']

  return (
    hasExactOwnKeys(value, [...keys, 'worstErrorUm']) &&
    keys.every(
      (k) => typeof value[k] === 'number' && value[k] >= 0 && value[k] <= 1
    ) &&
    Number(value.worst) <=
      Math.min(Number(value.yieldFraction), Number(value.nominal)) &&
    typeof value.worstErrorUm === 'number' &&
    value.worstErrorUm >= 0 &&
    value.worstErrorUm <= 8
  )
}

export function compareScores(a: WindowScore, b: WindowScore) {
  return (
    b.yieldFraction - a.yieldFraction ||
    b.worst - a.worst ||
    a.worstErrorUm - b.worstErrorUm
  )
}

export function probes(study: ContactStudy) {
  return [study.probe, ...study.stack.probes]
}

export function prepareWindow(
  study: ContactStudy,
  layout: Grid,
  first: Float64Array,
  sites: readonly { travelNm: number }[]
) {
  const { stack, variationPercent, substrate } = study
  const indices = probes(study).map((p) => probeIndex(layout, p))
  const films = deposit(stack.films)
  const mass = stack.distribution === 'centered' ? [1, 2, 1] : [1, 1, 1]
  const normalizer = mass.reduce((a, b) => a + b) ** 2
  const rates = [-1, 0, 1].map((dir) =>
    sites.map((s) => {
      const rate = s.travelNm * (1 + (dir * variationPercent) / 100)

      return { rate, travel: (rate * stack.firstEtch) / 60 }
    })
  )
  const lateralNm = Math.max(...rates[2].map((r) => r.travel))

  function measure(distances: Float64Array[], etch: number, retain = false) {
    const counts = Array<number>(9).fill(0)
    const map = retain
      ? sites.map(() => ({
          passing: 0,
          widths: [] as (number | null)[],
          remaining: [] as number[]
        }))
      : []
    let min = Infinity,
      max = 0,
      remainingNm = 0,
      worstErrorUm = 0,
      clipped = false

    for (let d = 0; d < 3; d++) {
      const distance = distances[d]

      for (let r = 0; r < 3; r++) {
        const nominal = d === 1 && r === 1

        for (let j = 0; j < sites.length; j++) {
          const { rate, travel } = rates[r][j]
          const budget = (rate * etch) / 60

          const residual = (i: number) =>
            column(substrate.oxideNm, travel, first[i], films, budget)

          const cleared = (i: number) =>
            distance[i] === 0 && budget >= films.budget && residual(i) === 0

          let pass = travel <= study.lateralLimitNm

          for (const index of indices) {
            const width = connectedWidth(layout, index, cleared)
            const error = width === null ? 8 : Math.abs(width - study.widthUm)

            if (!width || error > study.toleranceUm) {
              pass = false
            }

            worstErrorUm = Math.max(worstErrorUm, error)
            if (nominal) {
              const left =
                residual(index) +
                films.layers.reduce(
                  (sum, _, k) =>
                    sum +
                    films.thickness(k, distance[index] === 0 ? budget : 0),
                  0
                )

              remainingNm = Math.max(remainingNm, left)
              clipped ||= width === null
              min = Math.min(min, width ?? 0)
              max = Math.max(max, width ?? 0)
              if (retain) {
                map[j].widths.push(width)
                map[j].remaining.push(left)
              }
            }
          }

          if (pass) {
            counts[d * 3 + r]++
            if (retain) {
              map[j].passing += mass[d] * mass[r]
            }
          }
        }
      }
    }

    for (const site of map) {
      site.passing /= normalizer
    }

    const shares = counts.map((n) => n / sites.length)

    const range = (a: number, b: number) =>
      Math.max(shares[a], shares[b], shares[4]) -
      Math.min(shares[a], shares[b], shares[4])

    const score: WindowScore = {
      nominal: shares[4],
      worst: Math.min(...shares),
      yieldFraction:
        counts.reduce(
          (sum, n, i) => sum + n * mass[Math.floor(i / 3)] * mass[i % 3],
          0
        ) /
        (sites.length * normalizer),
      doseImpact: range(1, 7),
      rateImpact: range(3, 5),
      worstErrorUm
    }
    const trial: Trial = {
      score,
      openCells: distances[1].reduce((sum, v) => sum + Number(v === 0), 0),
      remainingNm,
      lateralNm,
      minWidthUm: min,
      maxWidthUm: clipped ? null : max
    }

    return { map, trial, films }
  }

  return measure
}
