// @vitest-environment node
import type { SelectionPreview } from '@asyra/core'
import { BaseSelection } from '@asyra/selection'
import { EntityTypes } from '@asyra/utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clearAreaSelection: vi.fn(),
  defineFeature: vi.fn(
    (
      _name: string,
      _event: string,
      definition: {
        api?: Record<string, unknown>
        session?: {
          onStart: (snapshot: unknown) => unknown
          onUpdate: (snapshot: unknown, state: unknown) => void
          onEnd: (snapshot: unknown, state: unknown) => void
          onCancel: (snapshot: unknown, state: unknown) => void
        }
      }
    ) => ({
      api: definition.api ?? {},
      dispose: vi.fn()
    })
  ),
  getElementIdAtClientPos: vi.fn(),
  getElementIdsInBounds: vi.fn<(bounds: unknown) => string[]>(),
  getSelectedIds: vi.fn<() => string[]>(),
  getMousePosInWorkspace: vi.fn(),
  getPathEditingMode: vi.fn(),
  metadata: vi.fn(),
  published: vi.fn(),
  capture: vi.fn(() => new Set(['workspace'])),
  resolveAtClientPos: vi.fn(),
  runTransaction: vi.fn((operation: () => unknown) => operation()),
  preview: vi.fn(),
  commit: vi.fn(),
  cancel: vi.fn(),
  selectElements: vi.fn()
}))

vi.mock('@asyra/core', async (original) => ({
  ...(await original<typeof import('@asyra/core')>()),
  default: { defineFeature: mocks.defineFeature }
}))

vi.mock('../../../contexts', () => ({
  default: {
    getElementIdsInBounds: mocks.getElementIdsInBounds,
    getElementMetadata: mocks.metadata,
    getUIProperty: mocks.published,

    getSelection: () => ({
      getSelectedIds: () =>
        new Set(mocks.getSelectedIds.getMockImplementation()?.() ?? [])
    }),

    getCurrentWorkspaceId: () => 'workspace',

    getSelectedElementIds: mocks.getSelectedIds,

    getElementChangesInBounds: (bounds: { sequence: object }) => {
      const hits = mocks.getElementIdsInBounds(bounds)
      const reset = bounds.sequence !== token
      const added = hits.flatMap((id, rank) =>
        reset || last[rank] !== id ? [{ id, rank }] : []
      )
      const removed = reset
        ? []
        : last.flatMap((id, rank) => (hits[rank] === id ? [] : [rank]))

      last = hits
      token = bounds.sequence

      return { reset, added, removed }
    },

    beginSelectionPreview: () => {
      const state = new BaseSelection({
        selectionType: 'fixture',
        selectAction: 'select',
        eventName: 'select'
      })
      const update = state.beginRankedPreview()

      return {
        updateRanked(...args: Parameters<SelectionPreview['updateRanked']>) {
          update(...args)
          mocks.preview([...state.getSelectedIds()])
        },

        commit: mocks.commit,
        cancel: mocks.cancel
      }
    },

    selectElements: mocks.selectElements
  }
}))

vi.mock('../../../common-apis', async () => ({
  selectionApis: (await import('../../../common-apis/selection')).selectionApis,
  elementApis: {
    ...(await import('../../../common-apis/element/apis')).elementApis,
    getElementIdAtClientPos: mocks.getElementIdAtClientPos,
    getMousePosInWorkspace: mocks.getMousePosInWorkspace,

    hasMovedBeyondThreshold: () => true
  },
  systemContextApis: {
    clearAreaSelection: mocks.clearAreaSelection,
    exitPathEditingMode: vi.fn(),
    getPathEditingMode: mocks.getPathEditingMode,
    getPathEditingVectorId: vi.fn(),
    setAreaSelection: vi.fn()
  },
  transactionApis: {
    runTransaction: mocks.runTransaction
  }
}))

vi.mock('../../../controllers/canvas-hierarchy-target', () => ({
  captureCanvasSelectionScope: mocks.capture,
  resolveCanvasHierarchyTargetAtClientPos: mocks.resolveAtClientPos
}))

import { FeatureNames, PrimaryToolType } from '../../../constants'
import { selectionFeature } from '../feature'

let token: object | undefined
let last: string[] = []
const startSnapshot = {
  primaryTool: PrimaryToolType.SELECT,
  mousePosition: { x: 10, y: 20 },
  mouseDown: true,
  keyShift: false
}

const selectionSession = mocks.defineFeature.mock.calls.find(
  ([featureName]) => featureName === FeatureNames.SELECTION
)?.[2].session

if (!selectionSession) {
  throw new Error('Missing selection feature session')
}

describe('selection canvas hierarchy target handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveAtClientPos.mockReturnValue(null)
    mocks.getSelectedIds.mockReturnValue([])
    mocks.published.mockImplementation(
      () => new Proxy({}, { get: (_, id) => mocks.metadata(id) })
    )
    mocks.getPathEditingMode.mockReturnValue(false)
    mocks.getMousePosInWorkspace.mockReturnValue({ x: 10, y: 20 })
    mocks.metadata.mockImplementation((id) => ({
      id,
      parentId: 'workspace',
      lock: id === 'locked',
      visible: id !== 'hidden'
    }))
  })

  it('keeps object commands out of an active path session before querying rows', () => {
    mocks.getPathEditingMode.mockReturnValue(true)
    mocks.getElementIdsInBounds.mockReturnValue([])
    selectionFeature.api.selectElements(['other'])
    selectionFeature.api.toggleSelection('other')
    selectionFeature.api.clearSelection()
    selectionFeature.api.selectArea({ x: 0, y: 0, width: 5, height: 5 }, [])
    expect(mocks.getElementIdsInBounds).not.toHaveBeenCalled()
    expect(mocks.metadata).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
  })

  it('selects the shared resolved target without using the legacy raw fallback', () => {
    mocks.resolveAtClientPos.mockReturnValue('group-1')

    expect(
      selectionSession.onStart({
        ...startSnapshot,
        hoveredElementId: 'group-1'
      })
    ).toEqual({
      mode: 'click'
    })
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).toHaveBeenCalledWith(['group-1'], undefined)
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('does not select a rejected cross-parent raw hit', () => {
    mocks.resolveAtClientPos.mockReturnValue(null)

    expect(selectionSession.onStart(startSnapshot)).toMatchObject({
      mode: 'area'
    })
    expect(mocks.resolveAtClientPos).not.toHaveBeenCalled()
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.getElementIdAtClientPos).not.toHaveBeenCalled()
  })

  it('shares one canonical read per candidate and ancestor per sample and refreshes permissions on the next move', () => {
    let locked = false

    mocks.metadata.mockImplementation((id) =>
      id === 'group'
        ? { type: EntityTypes.GROUP, childCount: 2, parentId: 'workspace' }
        : { parentId: 'group', lock: locked && id === 'b' }
    )
    mocks.getElementIdsInBounds.mockReturnValue(['a', 'b'])
    const state = selectionSession.onStart(startSnapshot)
    const drag = { ...startSnapshot, mouseDragging: true }

    selectionSession.onUpdate(drag, state)
    expect(mocks.preview.mock.calls[0][0]).toEqual(['group'])
    expect(mocks.metadata.mock.calls.map(([id]) => id).sort()).toEqual([
      'a',
      'b',
      'group'
    ])

    locked = true
    mocks.metadata.mockClear()
    selectionSession.onUpdate(
      { ...drag, keyMeta: true, mousePosition: { x: 40, y: 50 } },
      state
    )
    expect(mocks.preview.mock.calls[1][0]).toEqual(['a'])
    expect(mocks.metadata.mock.calls.map(([id]) => id).sort()).toEqual([
      'a',
      'b',
      'group'
    ])
  })

  it('uses the published rows during a gesture, observing replacement permissions without materializing canonical metadata', () => {
    const leaf = { id: 'leaf', parentId: 'workspace' }

    mocks.published.mockReturnValue({ leaf })
    mocks.getElementIdsInBounds.mockReturnValue(['leaf'])
    const state = selectionSession.onStart(startSnapshot)

    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, state)
    expect(mocks.preview.mock.calls[0][0]).toEqual(['leaf'])
    mocks.getSelectedIds.mockReturnValue(['leaf'])
    mocks.published.mockReturnValue({ leaf: { ...leaf, lock: true } })
    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, state)
    expect(mocks.preview.mock.calls[1]?.[0]).toEqual([])
    expect(mocks.metadata).not.toHaveBeenCalled()
  })

  it('takes the accepted parent scope once without resolving selected metadata again', () => {
    mocks.getSelectedIds.mockReturnValue(['held'])
    mocks.capture.mockReturnValueOnce(new Set(['group']))
    mocks.published.mockReturnValue({
      other: { id: 'other', parentId: 'group' }
    })
    mocks.getElementIdsInBounds.mockReturnValue(['other'])
    const state = selectionSession.onStart(startSnapshot)

    for (const x of [56, 61]) {
      selectionSession.onUpdate(
        { ...startSnapshot, mouseDragging: true, mousePosition: { x, y: 20 } },
        state
      )
    }

    expect(mocks.capture).toHaveBeenCalledOnce()
    expect(mocks.metadata).not.toHaveBeenCalled()
    expect(mocks.getSelectedIds).not.toHaveBeenCalled()
    expect(mocks.preview.mock.calls[0][0]).toEqual(['other'])
  })

  it('resolves retained hits once per hierarchy and invalidates on a new publication or mode', () => {
    const parent = vi.fn(() => ({
      parentId: 'workspace',
      type: EntityTypes.GROUP
    }))
    const leaf = vi.fn(() => ({ parentId: 'group' }))

    mocks.published.mockReturnValue({
      get group() {
        return parent()
      },

      get leaf() {
        return leaf()
      }
    })
    mocks.getElementIdsInBounds.mockReturnValue(['leaf'])
    const state = selectionSession.onStart(startSnapshot)
    const drag = { ...startSnapshot, mouseDragging: true }

    selectionSession.onUpdate(drag, state)
    selectionSession.onUpdate(drag, state)
    expect(parent).toHaveBeenCalledOnce()
    expect(leaf).toHaveBeenCalledOnce()
    expect(mocks.preview).toHaveBeenLastCalledWith(['group'])
    selectionSession.onUpdate({ ...drag, keyMeta: true }, state)
    expect(mocks.preview).toHaveBeenLastCalledWith(['leaf'])
    mocks.published.mockReturnValue({
      leaf: { parentId: 'workspace', lock: true }
    })
    selectionSession.onUpdate({ ...drag, keyMeta: true }, state)
    expect(mocks.preview).toHaveBeenLastCalledWith([])
  })

  it('resolves the gesture scope before preview and never promotes deep hits to groups', () => {
    const tree = new Map([
      [
        'frame',
        { type: EntityTypes.FRAME, parentId: 'workspace', childCount: 1 }
      ],
      ['group', { type: EntityTypes.GROUP, parentId: 'frame', childCount: 2 }]
    ])

    mocks.metadata.mockImplementation((id) => ({
      id,
      ...(tree.get(id) ?? { type: 'rect', parentId: 'group', childCount: 0 })
    }))
    mocks.getElementIdsInBounds.mockReturnValue(['a'])
    const state = selectionSession.onStart(startSnapshot)
    const drag = { ...startSnapshot, mouseDragging: true }

    selectionSession.onUpdate(drag, state)
    expect(mocks.preview.mock.calls.at(-1)?.[0]).toEqual(['frame'])
    mocks.getSelectedIds.mockReturnValue(['frame'])
    mocks.getElementIdsInBounds.mockReturnValue(['a', 'b', 'group'])
    selectionSession.onUpdate(drag, state)
    expect(mocks.preview.mock.calls[1][0]).toEqual(['frame'])
    selectionSession.onUpdate({ ...drag, keyMeta: true }, state)
    expect(mocks.preview.mock.calls.at(-1)?.[0]).toEqual(['a', 'b'])
  })

  it('toggles live and final hits against one snapshot and excludes locked and hidden IDs', () => {
    mocks.getSelectedIds.mockReturnValue(['keep', 'toggle'])
    mocks.getElementIdsInBounds.mockReturnValue([
      'toggle',
      'new',
      'locked',
      'hidden'
    ])
    const state = selectionSession.onStart({ ...startSnapshot, keyShift: true })
    const drag = { ...startSnapshot, mouseDragging: true }

    mocks.getMousePosInWorkspace.mockReturnValue({ x: 2, y: 4 })
    selectionSession.onUpdate(drag, state)
    selectionSession.onUpdate(drag, state)
    expect(mocks.getElementIdsInBounds).toHaveBeenCalledWith({
      x: 2,
      y: 4,
      width: 8,
      height: 16,
      purpose: 'interaction',
      sequence: expect.any(Object),
      enclose: expect.any(Function)
    })
    expect(mocks.preview).toHaveBeenLastCalledWith(['keep', 'new'])
    expect(mocks.selectElements).not.toHaveBeenCalled()
    expect(mocks.commit).not.toHaveBeenCalled()

    mocks.getElementIdsInBounds.mockReturnValue(['last'])
    selectionSession.onUpdate(
      { ...drag, mousePosition: { x: 15, y: 20 } },
      state
    )
    selectionSession.onEnd(drag, state)
    expect(mocks.preview).toHaveBeenLastCalledWith(['keep', 'toggle', 'last'])
    expect(mocks.commit).toHaveBeenCalledOnce()
    expect(mocks.getSelectedIds).toHaveBeenCalledOnce()
    expect(mocks.getElementIdsInBounds).toHaveBeenCalledTimes(3)
    expect(mocks.runTransaction).not.toHaveBeenCalled()
  })

  it('keeps the last live selection without turning an interruption into a click or a second area query', () => {
    const interrupted = { ...startSnapshot, detail: { cancelled: true } }
    const before = selectionSession.onStart(startSnapshot)

    selectionSession.onEnd(interrupted, before)
    expect(mocks.commit).not.toHaveBeenCalled()
    const state = selectionSession.onStart(startSnapshot)

    mocks.getElementIdsInBounds.mockReturnValue(['held'])
    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, state)
    selectionSession.onEnd(interrupted, state)
    expect(mocks.getElementIdsInBounds).toHaveBeenCalledOnce()
    expect(mocks.preview).toHaveBeenCalledOnce()
    expect(mocks.preview.mock.calls[0][0]).toEqual(['held'])
    expect(mocks.commit).toHaveBeenCalledOnce()
  })

  it('clears a cancelled preview and starts a fresh replacement gesture', () => {
    mocks.getSelectedIds.mockReturnValue(['original'])
    mocks.getElementIdsInBounds.mockReturnValue(['hit'])
    const state = selectionSession.onStart({ ...startSnapshot, keyShift: true })

    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, state)
    mocks.clearAreaSelection.mockClear()
    selectionSession.onCancel({}, state)
    expect(mocks.cancel).toHaveBeenCalledOnce()
    expect(mocks.clearAreaSelection).toHaveBeenCalledOnce()
    expect(mocks.runTransaction).not.toHaveBeenCalled()
    const next = selectionSession.onStart(startSnapshot)

    selectionSession.onUpdate({ ...startSnapshot, mouseDragging: true }, next)
    selectionSession.onEnd(startSnapshot, next)
    expect(mocks.preview).toHaveBeenLastCalledWith(['hit'])
    expect(mocks.commit).toHaveBeenCalledOnce()
  })
})
