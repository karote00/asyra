// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { bootstrap } from '../bootstrap'
import { ThreeEngine, type GraphicsDriver } from '../../engine/three-engine'
import {
  enumerate,
  inspectTrial,
  type StudyRun
} from '../../analysis/pattern/search'
import { defaultStudy } from '../../analysis/pattern/study'
import {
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
