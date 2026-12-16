import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Interval } from '../../../domain/interval'
import * as kinematics from '../../../domain/kinematic-algebra'
import * as convex from '../convex-query'
import type { DistanceEvidence } from '../convex-query'
import { OriginalMeshQuery } from '../original-mesh-query'
import { queryOriginalPartPair } from '../original-part-method'
import * as continuous from '../continuous-query'
import { representativeSnapshot } from './representative-fixture'
import { seededDistance, type SourceWitness } from './witness-transport-control'
import { ordered } from './witness-seed-profile-support'

function status(evidence: DistanceEvidence, threshold: number) {
  if (evidence.penetration) {
    return 'penetration'
  }

  if (evidence.upper < threshold) {
    return 'finding'
  }

  if (evidence.lower > threshold) {
    return 'clear'
  }

  return 'uncertain'
}

afterEach(() => vi.restoreAllMocks())

describe('actual two-query witness seed deltas', () => {
  it.each([114, 74])(
    'retains classification and penetration with explicitly permitted numerical witness differences - segment%s',
    async (segment) => {
      const snapshot = await representativeSnapshot(0)
      const pair = snapshot.pairs.find(
        (item) =>
          item.a.bodyId === 'example:joint-2' && item.b.bodyId === 'obstacle-11'
      )

      if (!pair) {
        throw new Error('Missing frozen source pair')
      }

      const node = [
        snapshot.trajectory.keyframes[segment].time,
        snapshot.trajectory.keyframes[segment + 1].time
      ] as const
      const middle = node[0] + (node[1] - node[0]) / 2
      const sourceTime = segment === 114 ? node[0] : middle,
        targetTime = segment === 114 ? middle : node[1]

      const run = (enabled: boolean) => {
        vi.restoreAllMocks()
        // Replay the recorded pre-sampler experiment, without double seeding.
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
        let time: Interval | undefined,
          source: SourceWitness | undefined,
          targetEvidence: DistanceEvidence | undefined
        let targetWork = 0,
          addedWork = 0,
          beforeTarget = 0,
          targetCalls = 0,
          targetConvex = 0,
          convexCalls = 0,
          activeTarget = false
        const interpolate = kinematics.interpolateSegment

        vi.spyOn(kinematics, 'interpolateSegment').mockImplementation(
          (trajectory, segment, value, algebra) => {
            time = value as Interval

            return interpolate(trajectory, segment, value, algebra)
          }
        )
        const solve = convex.convexDistance

        vi.spyOn(convex, 'convexDistance').mockImplementation((...args) => {
          convexCalls++
          if (activeTarget) {
            targetConvex++
          }

          return solve(...args)
        })
        const context = new OriginalMeshQuery(),
          raw = context.distance.bind(context)

        context.distance = (a, b, threshold, tolerance, iterations) => {
          if (!time || time[0] !== time[1]) {
            throw new Error('Missing actual static input')
          }

          const sampleTime = time[0],
            before = context.work

          activeTarget = sampleTime === targetTime
          let evidence: DistanceEvidence

          try {
            if (activeTarget && enabled) {
              if (!source) {
                throw new Error(
                  'Source witness must be computed and paid first'
                )
              }

              const result = seededDistance(
                context,
                source,
                { node, time: sampleTime, shapes: [a, b] },
                threshold,
                tolerance,
                iterations
              )

              evidence = result.evidence
              addedWork += result.addedWork
            } else {
              evidence = raw(a, b, threshold, tolerance, iterations)
            }

            if (sampleTime === sourceTime) {
              source = { node, time: sampleTime, shapes: [a, b], evidence }
            }

            if (activeTarget) {
              targetCalls++
              beforeTarget = before
              targetWork = context.work - before
              targetEvidence = evidence
            }

            return evidence
          } finally {
            activeTarget = false
          }
        }

        const started = performance.now()
        const result = queryOriginalPartPair(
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

        expect(result.coverage).toBe('complete')
        expect(targetCalls).toBe(1)
        if (!targetEvidence || !source) {
          throw new Error('Missing completed target/source')
        }

        for (const shape of source.shapes) {
          if (shape.geometry.kind !== 'mesh') {
            throw new Error('Expected immutable original mesh')
          }

          expect(Object.isFrozen(shape.geometry.positions)).toBe(true)
          expect(Object.isFrozen(shape.geometry.indices)).toBe(true)
        }

        expect(Object.hasOwn(context, 'witness')).toBe(false)

        return {
          result,
          targetEvidence,
          sourceEvidence: source.evidence,
          work: context.work,
          targetWork,
          beforeTarget,
          addedWork,
          targetConvex,
          convexCalls,
          milliseconds: performance.now() - started
        }
      }

      const control = run(false),
        candidate = run(true)

      expect(candidate.sourceEvidence).toEqual(control.sourceEvidence)
      expect(candidate.beforeTarget).toBe(control.beforeTarget)
      expect(candidate.addedWork).toBe(6)
      expect(candidate.targetWork).toBeLessThan(control.targetWork)
      expect(candidate.work).toBeLessThan(control.work)
      expect(candidate.result).toEqual(control.result)
      ordered(control.targetEvidence)
      ordered(candidate.targetEvidence)
      expect(
        status(candidate.targetEvidence, snapshot.rule.minimumClearance)
      ).toBe(status(control.targetEvidence, snapshot.rule.minimumClearance))
      expect(candidate.targetEvidence.penetration).toBe(
        control.targetEvidence.penetration
      )
      expect(
        Math.max(candidate.targetEvidence.lower, control.targetEvidence.lower)
      ).toBeLessThanOrEqual(
        Math.min(candidate.targetEvidence.upper, control.targetEvidence.upper)
      )
      expect(
        candidate.result.leaves.map(({ start, end, state, penetration }) => ({
          start,
          end,
          state,
          penetration
        }))
      ).toEqual(
        control.result.leaves.map(({ start, end, state, penetration }) => ({
          start,
          end,
          state,
          penetration
        }))
      )
      // These are explicitly new seed-path tests. Existing full-field equality
      // regressions remain unchanged; bound overlap alone is not their truth oracle.
      // eslint-disable-next-line no-console -- complete source/target costs and explicit witness differences
      console.info(
        JSON.stringify({
          profile: 'actual-witness-seed',
          segment,
          sourceTime,
          targetTime,
          control,
          candidate
        })
      )
    },
    20000
  )
})
