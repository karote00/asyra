import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Interval } from '../../../domain/interval'
import * as kinematics from '../../../domain/kinematic-algebra'
import * as convex from '../convex-query'
import { MeshWorkLimit, OriginalMeshQuery } from '../original-mesh-query'
import { queryOriginalPartPair } from '../original-part-method'
import * as continuous from '../continuous-query'
import { representativeSnapshot } from './representative-fixture'
import { transport, type SourceWitness } from './witness-transport-control'

const diagnosticWorkLimit = 500000

afterEach(() => vi.restoreAllMocks())

describe('passive neighboring source witness transport', () => {
  it.each([114, 74])(
    'measures the frozen ordinary sample pair in original segment %s',
    async (segment) => {
      const snapshot = await representativeSnapshot(0)
      const pair = snapshot.pairs.find(
        (item) =>
          item.a.bodyId === 'example:joint-2' && item.b.bodyId === 'obstacle-11'
      )

      if (!pair) {
        throw new Error('Missing original source pair')
      }

      const node = [
        snapshot.trajectory.keyframes[segment].time,
        snapshot.trajectory.keyframes[segment + 1].time
      ] as const
      const middle = node[0] + (node[1] - node[0]) / 2
      let time: Interval | undefined
      const interpolate = kinematics.interpolateSegment

      vi.spyOn(kinematics, 'interpolateSegment').mockImplementation(
        (trajectory, segment, value, algebra) => {
          time = value as Interval

          return interpolate(trajectory, segment, value, algebra)
        }
      )
      const context = new OriginalMeshQuery()
      const rows: (SourceWitness & {
        work: number
        firstWarningWork?: number
      })[] = []
      let current: { before: number; firstWarningWork?: number } | undefined
      const solve = convex.convexDistance

      vi.spyOn(convex, 'convexDistance').mockImplementation((...args) => {
        const result = solve(...args)

        if (
          current &&
          current.firstWarningWork === undefined &&
          result.upper < snapshot.rule.minimumClearance
        ) {
          current.firstWarningWork = context.work - current.before
        }

        return result
      })
      const distance = context.distance.bind(context)

      context.distance = (a, b, ...args) => {
        if (!time || time[0] !== time[1]) {
          throw new Error('Missing actual static time')
        }

        const inputTime = time[0]

        current = { before: context.work }
        try {
          const evidence = distance(a, b, ...args)

          rows.push({
            node,
            time: inputTime,
            shapes: [a, b],
            evidence,
            work: context.work - current.before,
            firstWarningWork: current.firstWarningWork
          })

          return evidence
        } finally {
          current = undefined
        }
      }

      // Retained passive protocol baseline predates node-owned seeding.
      const query = continuous.queryContinuousPair

      vi.spyOn(continuous, 'queryContinuousPair').mockImplementation(
        (input, settings, checkpoint, kernel) =>
          query(
            input,
            settings,
            checkpoint,
            kernel ? { ...kernel, sample: undefined } : kernel
          )
      )
      const baseline = queryOriginalPartPair(
        {
          workcell: snapshot.workcell,
          trajectory: snapshot.trajectory,
          a: pair.a,
          b: pair.b,
          interval: node
        },
        {
          threshold: snapshot.rule.minimumClearance,
          ...snapshot.method.settings,
          maxIntervals: snapshot.budget.maxIntervals
        },
        () => undefined,
        context
      )

      expect(baseline.coverage).toBe('complete')
      const sourceTime = segment === 114 ? node[0] : middle,
        targetTime = segment === 114 ? middle : node[1]
      const source = rows.find((row) => row.time === sourceTime),
        target = rows.find((row) => row.time === targetTime)

      if (!source || !target) {
        throw new Error('Missing frozen actual neighboring samples')
      }

      expect(source.evidence.penetration).toBe(false)
      expect(source.evidence.upper).toBeLessThan(snapshot.rule.minimumClearance)
      // Controlled admitted snapshot precondition, not a generic provenance validator.
      for (const shape of [...source.shapes, ...target.shapes]) {
        if (shape.geometry.kind !== 'mesh') {
          throw new Error('Expected original mesh source')
        }

        expect(Object.isFrozen(shape.geometry.positions)).toBe(true)
        expect(Object.isFrozen(shape.geometry.indices)).toBe(true)
      }

      let work = 0
      const transported = transport(source, target, () => {
        if (context.work + ++work > diagnosticWorkLimit) {
          throw new MeshWorkLimit(
            'Passive witness transport exceeded the unchanged guard'
          )
        }
      })

      expect(transported).toBeDefined()
      if (!transported) {
        throw new Error('Expected admissible original witness')
      }

      expect(work).toBe(6)
      expect(transported.upper).toBeGreaterThanOrEqual(target.evidence.lower)
      // eslint-disable-next-line no-console -- passive seed eligibility and complete baseline evidence, not measured savings
      console.info(
        JSON.stringify({
          profile: 'source-witness-transport',
          segment,
          sourceTime,
          targetTime,
          source: source.evidence,
          target: target.evidence,
          transportedUpper: transported.upper,
          establishesWarning:
            transported.upper < snapshot.rule.minimumClearance,
          addedWork: work,
          baselineWork: context.work,
          targetWork: target.work,
          firstWarningWorkUpperBound: target.firstWarningWork,
          baselineLeaves: baseline.leaves
        })
      )
    },
    20000
  )
})
