import { afterEach, describe, expect, it, vi } from 'vitest'
import { type AlgebraPose } from '../../../domain/kinematic-algebra'
import type { Interval } from '../../../domain/interval'
import { type Vec3 } from '../../../domain/math'
import type { ConvexShape } from '../convex-query'
import * as mesh from '../mesh-index'
import { OriginalMeshQuery } from '../original-mesh-query'
import { queryOriginalPartPair } from '../original-part-method'
import { representativeSnapshot } from './representative-fixture'
import { directions, crossGap } from './cross-axis-profile-support'

afterEach(() => vi.restoreAllMocks())

describe('fixed frontier cross directions', () => {
  it('measures one unchanged point and unions actual descendant work without injecting rejection', async () => {
    const snapshot = await representativeSnapshot(0)
    const pair = snapshot.pairs.find(
      (p) => p.a.bodyId === 'example:joint-2' && p.b.bodyId === 'obstacle-11'
    )

    if (!pair) {
      throw new Error('Missing source pair')
    }

    const time = snapshot.trajectory.keyframes[67].time

    expect(time).toBe(2.693467336683417)
    const context = new OriginalMeshQuery()
    const parents = new Map<mesh.MeshNode, mesh.MeshNode | undefined>(),
      nodes = new Map<mesh.Bounds, mesh.MeshNode>()

    const register = (root: mesh.MeshNode) => {
      const pending: { node: mesh.MeshNode; parent?: mesh.MeshNode }[] = [
        { node: root }
      ]

      while (pending.length) {
        const entry = pending.pop()

        if (!entry) {
          throw new Error('Missing observed node')
        }

        const prior = nodes.get(entry.node.bounds)

        if (prior && prior !== entry.node) {
          throw new Error('Ambiguous exact Bounds identity')
        }

        parents.set(entry.node, entry.parent)
        nodes.set(entry.node.bounds, entry.node)
        for (const child of entry.node.children ?? []) {
          pending.push({ node: child, parent: entry.node })
        }
      }
    }

    let preparation = 0,
      refinement = 0,
      extraPreparation = 0,
      extraAttempts = 0
    const build = mesh.buildMeshIndex,
      refine = mesh.refineMeshIndex

    vi.spyOn(mesh, 'buildMeshIndex').mockImplementation((...args) => {
      const before = context.work,
        result = build(...args)

      preparation += context.work - before
      register(result.root)

      return result
    })
    vi.spyOn(mesh, 'refineMeshIndex').mockImplementation((...args) => {
      const before = context.work,
        result = refine(...args)

      refinement += context.work - before
      register(result.root)

      return result
    })

    const extra = () => extraPreparation + extraAttempts

    const baseline = () => context.work - extra()

    const charge = (kind: 'prepare' | 'attempt') => {
      const before = context.work

      try {
        context.chargeSourceWitness()
      } finally {
        if (kind === 'prepare') {
          extraPreparation += context.work - before
        } else {
          extraAttempts += context.work - before
        }
      }
    }

    interface Event {
      root: boolean
      a: mesh.MeshNode
      b: mesh.MeshNode
      entered: number
      after: number
      threshold: number
      legacy: number
      candidate?: number
    }
    const events: Event[] = []
    let axes: Vec3[] | undefined,
      poses: readonly [AlgebraPose<Interval>, AlgebraPose<Interval>] | undefined

    type Project = (
      a: ConvexShape,
      b: ConvexShape,
      ab: mesh.Bounds | undefined,
      bb: mesh.Bounds | undefined,
      gap: number,
      threshold: number
    ) => number
    const owner = context as unknown as { projectGap: Project }
    const original = owner.projectGap.bind(context)
    const descriptor = Object.getOwnPropertyDescriptor(owner, 'projectGap')

    owner.projectGap = (a, b, ab, bb, gap, threshold) => {
      if (!ab || !bb) {
        throw new Error('Unexpected nonmesh path')
      }

      const an = nodes.get(ab),
        bn = nodes.get(bb)

      if (!an || !bn) {
        throw new Error('Unknown exact source lineage')
      }

      const entered = baseline() - (events.length === 0 ? 0 : 1)
      const legacy = original(a, b, ab, bb, gap, threshold)
      const event: Event = {
        root: events.length === 0,
        a: an,
        b: bn,
        entered,
        after: baseline(),
        threshold,
        legacy
      }

      events.push(event)
      if (legacy <= threshold) {
        if (!axes) {
          poses = [a.pose, b.pose]
          axes = directions(a.pose, b.pose, () => charge('prepare'))
        }

        expect(a.pose).toBe(poses?.[0])
        expect(b.pose).toBe(poses?.[1])
        event.candidate = crossGap(ab, a.pose, bb, b.pose, axes, () =>
          charge('attempt')
        )
      }

      return legacy
    }

    let result: ReturnType<typeof queryOriginalPartPair>

    try {
      result = queryOriginalPartPair(
        {
          workcell: snapshot.workcell,
          trajectory: snapshot.trajectory,
          a: pair.a,
          b: pair.b,
          interval: [time, time]
        },
        {
          ...snapshot.method.settings,
          threshold: snapshot.rule.minimumClearance,
          maxIntervals: snapshot.budget.maxIntervals
        },
        () => undefined,
        context
      )
    } finally {
      if (descriptor) {
        Object.defineProperty(owner, 'projectGap', descriptor)
      } else {
        Reflect.deleteProperty(owner, 'projectGap')
      }
    }

    const originalWork = baseline()

    expect(originalWork).toBe(16564)
    expect(result.coverage).toBe('complete')
    expect(result.leaves[0]).toMatchObject({
      lower: 0.0006410267376114053,
      upper: 0.007203098142746448,
      penetration: false,
      state: 'finding'
    })

    const descendant = (
      node: mesh.MeshNode,
      ancestor: mesh.MeshNode
    ): boolean => {
      let current: mesh.MeshNode | undefined = node

      while (current) {
        if (current === ancestor) {
          return true
        }

        current = parents.get(current)
      }

      return false
    }

    const beneath = (child: Event, parent: Event) =>
      descendant(child.a, parent.a) &&
      descendant(child.b, parent.b) &&
      (child.a !== parent.a || child.b !== parent.b)

    const spans: { start: number; end: number; index: number }[] = []
    let retainedAttempts = 0,
      positive = 0,
      prunedAttempts = 0

    for (const [index, event] of events.entries()) {
      if (event.candidate === undefined) {
        continue
      }

      if (
        spans.some(
          (span) => event.entered >= span.start && event.entered < span.end
        )
      ) {
        prunedAttempts += 9
        continue
      }

      retainedAttempts += 9
      if (event.candidate <= event.threshold) {
        continue
      }

      positive++
      if (event.root) {
        expect(result.upper).not.toBeNull()
        expect(event.candidate).toBeLessThanOrEqual(result.upper ?? Infinity)
      }

      const next = event.root
        ? undefined
        : events.slice(index + 1).find((other) => !beneath(other, event))
      const end = next?.entered ?? originalWork

      expect(end).toBeGreaterThanOrEqual(event.after)
      if (end > event.after) {
        spans.push({ start: event.after, end, index })
      }
    }

    const avoidedUpperLimit = spans.reduce(
      (sum, span) => sum + span.end - span.start,
      0
    )
    const prospectiveCost = extraPreparation + retainedAttempts

    expect(extraAttempts).toBe(retainedAttempts + prunedAttempts)
    // eslint-disable-next-line no-console -- one source-complete passive upper limit, not actual candidate savings
    console.info(
      JSON.stringify({
        profile: 'cross-axis-frontier',
        frame: 67,
        time,
        originalWork,
        preparation,
        refinement,
        queryWork: originalWork - preparation - refinement,
        visitedPairs: events.length,
        attemptedPairs: extraAttempts / 9,
        positiveMaximalPairs: positive,
        extraPreparation,
        extraAttempts,
        totalWork: context.work,
        avoidedUpperLimit,
        prospectiveRetainedAttemptCost: retainedAttempts,
        prospectiveCost,
        netSavingUpperLimit: avoidedUpperLimit - prospectiveCost,
        prunedDiagnosticAttempts: prunedAttempts,
        spans: spans.slice(0, 8)
      })
    )
  }, 0)
})
