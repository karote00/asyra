// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { bootstrap } from '../bootstrap'
import { ThreeEngine, type GraphicsDriver } from '../../engine/three-engine'
import {
  enumerate,
  inspectTrial,
  type StudyRun
} from '../../analysis/pattern/search'
import { baseProgram } from '../../analysis/program/catalog'
import { defaultStudy } from '../../analysis/pattern/study'
import {
  colors,
  surface,
  emitters,
  createPatternProjection,
  processCamera
} from '../../render-app/pattern-frame'
import { encodeProject, decodeProject } from '../../storage/project-format'
import * as optics from '../../analysis/pattern/image'
import { PropertyFields } from '../../constants'

it('replays contact geometry and validates study ownership through history and project admission', async () => {
  const host = document.createElement('div')

  host.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  const driver: GraphicsDriver = {
    domElement: document.createElement('canvas'),
    autoClear: true,
    setSize: vi.fn(),
    setPixelRatio: vi.fn(),
    setClearColor: vi.fn(),
    clear: vi.fn(),
    clearDepth: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn()
  }

  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()

      disconnect = vi.fn()

      unobserve = vi.fn()
    }
  )

  const start = () =>
    new ThreeEngine({
      createDriver: () => driver,

      requestFrame: () => 1,

      cancelFrame: vi.fn()
    })

  const runtime = await bootstrap(host, start, undefined, undefined, 'pattern')

  try {
    const view = runtime.patternView

    expect(view.getSnapshot().recipe).toEqual(defaultStudy)
    const before = runtime.getHistoryDepth()
    const source = structuredClone(defaultStudy)

    const invalid = structuredClone(baseProgram)

    invalid.steps.reverse()
    await expect(
      runtime.features.edit.editPattern({ ...source, program: invalid })
    ).rejects.toThrow(/Step 1/)
    expect(runtime.getHistoryDepth()).toBe(before)
    expect(view.getSnapshot().recipe).toEqual(defaultStudy)
    source.apertures = [{ kind: 'rectangle', x: 0, y: 0, width: 1, height: 2 }]
    source.exposureSeconds = [4]
    source.developmentSeconds = [5]
    source.etchSeconds = [350]
    await runtime.features.edit.editPattern(source)
    expect(runtime.getHistoryDepth()).toBe(before + 1)
    await runtime.features.history.undo()
    expect(view.getSnapshot().recipe).toEqual(defaultStudy)
    await runtime.features.history.redo()
    expect(view.getSnapshot().recipe).toEqual(source)
    const run: StudyRun = {
      id: 'study-1',
      source,
      trials: Array.from(enumerate(source)),
      outcome: 'complete'
    }

    await runtime.features.edit.retainPattern(run)
    expect(view.getSnapshot().runs).toEqual([run])
    const solve = vi.spyOn(optics, 'imageField')
    const detail = inspectTrial(source, 0)
    const initial = {
      stage: 'Expose',
      fraction: 0,
      cut: false,
      site: 0,
      liquid: true
    } as const
    const project = createPatternProjection(detail, false)
    const meshes = project(initial)
    const later = project({ ...initial, fraction: 0.5 })
    const wet = project({ ...initial, stage: 'Wet etch', fraction: 0.95 })
    const rinse = project({ ...initial, stage: 'Rinse', fraction: 0.1 })
    const endWet = project({ ...initial, stage: 'Wet etch', fraction: 1 })

    const find = (frame: typeof meshes, prefix: string) =>
      frame.find((m) => m.id.startsWith(prefix))?.descriptor.shape

    expect(find(meshes, 'mask')).toBe(find(later, 'mask'))
    expect(find(meshes, 'oxide')).toBe(find(later, 'oxide'))
    expect(find(wet, 'oxide')).not.toBe(find(later, 'oxide'))
    expect(find(rinse, 'oxide')).toBe(find(endWet, 'oxide'))
    expect(find(wet, 'resist')).toBe(find(rinse, 'resist'))
    const heads = emitters(detail, detail.recipe.source.heads, true)

    expect(heads.filter((h) => h.descriptor.selectable)).toHaveLength(2)
    expect(meshes.some((m) => m.id.startsWith('mask-'))).toBe(true)
    const camera = processCamera(detail, true)

    runtime.setFrame({ camera, meshes: [...meshes, ...heads] })
    const site = detail.sites.findIndex((s) => s.x === 0 && s.y === 0)

    for (const cut of [false, true]) {
      const final = createPatternProjection(
        detail,
        cut
      )({
        ...initial,
        stage: 'Strip',
        fraction: 1,
        site
      })

      expect(final.some((m) => m.id.startsWith('resist'))).toBe(false)
      const oxide = final.find((m) => m.id.startsWith('oxide'))?.descriptor
        .shape

      if (oxide?.kind !== 'triangles') {
        throw Error('Missing oxide')
      }

      const { positions } = oxide
      const z = positions.filter((_, i) => i % 3 === 2)

      expect(Math.max(...z)).toBe(cut ? detail.layout.pitch : 2)
      expect(Math.min(...z)).toBe(-2)
      expect(positions.every(Number.isFinite)).toBe(true)
      runtime.setFrame({ camera, meshes: final })
      runtime.setCamera(processCamera(detail, false))
    }

    expect(solve).toHaveBeenCalledTimes(1)
    const text = encodeProject({
      document: await runtime.save(),
      loadIssues: []
    })
    const restored = decodeProject(text)

    expect(encodeProject(restored)).toBe(text)
    const broken = JSON.parse(text)

    for (const prop of Object.values(broken.document.props) as Record<
      string,
      StudyRun
    >[]) {
      if (prop[PropertyFields.PATTERN_RESULT]) {
        prop[PropertyFields.PATTERN_RESULT].trials = []
      }
    }

    expect(() => decodeProject(JSON.stringify(broken))).toThrow(/pattern/i)
    await runtime.features.history.undo()
    expect(view.getSnapshot().runs).toHaveLength(0)
    await runtime.features.history.redo()
    expect(view.getSnapshot().runs).toEqual([run])
  } finally {
    await runtime.dispose()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('ends both illumination envelopes at the visible mask boundary for every section', () => {
  for (const y of [-1.25, 0, 0.75]) {
    const detail = inspectTrial({ ...defaultStudy, probe: { x: 0, y } }, 0)

    for (const cut of [true, false]) {
      const lights = emitters(detail, detail.recipe.source.heads, cut)
      const shifted = emitters(
        detail,
        [{ ...detail.recipe.source.heads[0], x: 4 }],
        cut
      )

      expect(shifted.some((m) => m.id.startsWith('axis-'))).toBe(false)
      const beams = lights.filter((m) => m.id.startsWith('light-'))
      const front = cut ? y + detail.layout.pitch : 2

      expect(beams).toHaveLength(4)
      for (const m of [
        ...beams,
        ...shifted.filter((m) => m.id.startsWith('light-'))
      ]) {
        const { shape } = m.descriptor

        if (shape.kind !== 'triangles') {
          throw Error('Missing beam')
        }

        const { positions } = shape
        const z = positions.filter(
          (_, i) => i % 3 === 2 && positions[i - 1] === surface(detail)
        )

        expect(Math.min(...z)).toBe(-2)
        expect(Math.max(...z)).toBe(front)
        const x = positions.filter(
          (_, i) => i % 3 === 0 && positions[i + 1] === surface(detail)
        )

        expect(Math.max(...x.map(Math.abs))).toBeLessThanOrEqual(4)
      }

      expect(lights.filter((m) => m.id.startsWith('axis-'))).toHaveLength(
        front < 0 ? 0 : 2
      )
    }
  }
})

it('opens the wet resist geometry in process and section before the final frame without changing oxide', () => {
  const detail = inspectTrial(defaultStudy, 0)
  const site = detail.sites.findIndex((s) => !s.x && !s.y)
  const base = detail.source.substrate.oxideNm / 1000

  for (const cut of [false, true]) {
    const project = createPatternProjection(detail, cut)

    const sample = (fraction: number, liquid = true) =>
      project({ stage: 'Strip', fraction, site, liquid })

    const initial = sample(0)
    const oxide = initial.find((m) => m.id.startsWith('oxide-'))

    const faces = (frame: typeof initial) =>
      frame.filter((m) => m.id.startsWith('resist-'))

    const area = (frame: typeof initial) => {
      let total = 0

      for (const m of faces(frame)) {
        const { shape } = m.descriptor

        if (shape.kind !== 'triangles') {
          throw Error('Missing resist geometry')
        }

        const { positions: p, indices } = shape

        for (let k = 0; k < indices.length; k += 3) {
          const a = indices[k] * 3,
            b = indices[k + 1] * 3,
            c = indices[k + 2] * 3
          const ny =
            (p[b + 2] - p[a + 2]) * (p[c] - p[a]) -
            (p[b] - p[a]) * (p[c + 2] - p[a + 2])

          if (ny > 0) {
            total += ny / 2
          }
        }
      }

      return total
    }

    expect(oxide).toBeDefined()
    expect(
      faces(initial)
        .map((m) => m.descriptor.color)
        .sort()
    ).toEqual([colors.resist, colors.exposed].sort())
    const first = sample(0.1)
    const fringe = sample(0.49)
    const mid = sample(0.5)
    const dry = sample(0.5, false)
    const late = sample(0.98)
    const final = sample(1)

    expect(area(first)).toBeLessThan(area(initial))
    expect(area(mid)).toBeLessThan(area(first))
    expect(area(late)).toBeLessThan(area(mid))
    expect(area(late)).toBeGreaterThan(0)
    expect(faces(final)).toHaveLength(0)
    const overhang = faces(fringe).find((m) =>
      m.id.startsWith('resist-overhang-')
    )

    expect(overhang?.descriptor.opacity).toBeLessThan(0.01)
    expect(faces(mid).every((m) => !m.id.startsWith('resist-overhang-'))).toBe(
      true
    )
    expect(faces(mid)[0].descriptor.opacity).toBe(1)
    expect(faces(late)[0].descriptor.opacity).toBeLessThan(0.01)

    const bath = (frame: typeof initial) =>
      frame.find((m) => m.id === 'strip-solvent')

    expect(bath(mid)?.descriptor.opacity).toBeGreaterThan(0)
    // A closed bath box would draw its bottom over the exposed silicon.
    const solvent = bath(mid)?.descriptor
    const shape = solvent?.shape

    if (!solvent || shape?.kind !== 'triangles') {
      throw Error('Expected a free surface and side walls')
    }

    expect(shape).toBe(bath(first)?.descriptor.shape)
    const etchant = project({
      stage: 'Wet etch',
      fraction: 1,
      site,
      liquid: true
    }).find((m) => m.id === 'solution')

    expect(etchant?.descriptor.shape).toBe(shape)
    const { positions, indices } = shape

    for (let k = 0; k < indices.length; k += 3) {
      const y = indices
        .slice(k, k + 3)
        .map((j) => positions[3 * j + 1] + solvent.position[1])

      expect(Math.max(...y)).toBeGreaterThan(0)
    }

    for (const frame of [initial, dry, final]) {
      expect(bath(frame)).toBeUndefined()
    }

    expect(faces(dry)[0]).toBe(faces(mid)[0])
    for (const frame of [first, mid, dry, late, final]) {
      expect(frame.find((m) => m.id.startsWith('oxide-'))).toBe(oxide)
    }

    expect(area(sample(0.1))).toBe(area(first))
    // Changing the die changes support even at the same strip instant.
    const edge = project({
      stage: 'Strip',
      fraction: 0.1,
      site: 0,
      liquid: true
    })

    const suspended = (frame: typeof initial) =>
      faces(frame).filter((m) => m.id.startsWith('resist-overhang-'))

    expect(area(suspended(edge))).toBeLessThan(area(suspended(first)))
    expect(area(suspended(sample(0.1)))).toBe(area(suspended(first)))
    const wall = faces(first).find((m) => m.descriptor.color === colors.exposed)
      ?.descriptor.shape

    if (wall?.kind !== 'triangles') {
      throw Error('Missing overhang')
    }

    expect(
      wall.positions.some(
        (y, i) => i % 3 === 1 && Math.abs(y - (base + 0.076)) < 1e-6
      )
    ).toBe(true)
  }
})
