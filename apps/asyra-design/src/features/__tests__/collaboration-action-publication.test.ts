// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  elementApis,
  movementApis,
  selectionApis,
  systemContextApis,
  transactionApis
} from '../../common-apis'
import { PrimaryToolType } from '../../constants'
import * as canvasHierarchyTargetApis from '../../controllers/canvas-hierarchy-target'
import { createElementSession } from '../create-element'
import { moveElementsSession } from '../move-elements'

const createStartSnapshot = {
  primaryTool: PrimaryToolType.RECTANGLE,
  mousePosition: { x: 0, y: 0 },
  mouseDragStart: { x: 0, y: 0 },
  mouseDragging: true
}

describe('Asyra Design canonical collaboration delivery timeline', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(elementApis, 'updateElementProperties').mockImplementation(
      (ids) => ({ acceptedIds: [...ids], changed: true })
    )
    vi.spyOn(elementApis, 'changeElementGeometry').mockImplementation((id) => ({
      value: null,
      acceptedIds: [id],
      changed: true,
      unavailableIds: []
    }))
    vi.spyOn(elementApis, 'createElement').mockReturnValue('element-created')
    vi.spyOn(elementApis, 'getElementBounds').mockReturnValue({
      x: 0,
      y: 0,
      width: 100,
      height: 100
    })
    vi.spyOn(elementApis, 'getMousePosInWorkspace').mockImplementation(
      (position) => position
    )
    vi.spyOn(elementApis, 'getPositionInParent').mockImplementation(
      (_parentId, position) => position
    )
    vi.spyOn(elementApis, 'hasMovedBeyondThreshold').mockReturnValue(true)
    vi.spyOn(
      elementApis,
      'normalizeGroupGeometryForElements'
    ).mockImplementation((ids) => ({
      value: null,
      acceptedIds: [...ids],
      unavailableIds: [],
      changed: true
    }))
    vi.spyOn(elementApis, 'resetElementSize').mockImplementation((id) => ({
      value: null,
      acceptedIds: [id],
      unavailableIds: [],
      changed: true
    }))
    vi.spyOn(movementApis, 'preview').mockImplementation(() => undefined)
    vi.spyOn(movementApis, 'commit').mockImplementation(() => undefined)
    vi.spyOn(selectionApis, 'selectElements').mockImplementation(
      () => undefined
    )
    vi.spyOn(systemContextApis, 'switchPrimaryTool').mockImplementation(
      () => undefined
    )
    vi.spyOn(
      canvasHierarchyTargetApis,
      'resolveCreateElementParentAtClientPos'
    ).mockReturnValue('workspace')
    vi.spyOn(transactionApis, 'runTransaction').mockImplementation((run) =>
      run()
    )
    vi.spyOn(
      transactionApis,
      'configureSharedDeliverySequence'
    ).mockImplementation(() => undefined)
  })

  it('keeps creation local and sends sizing samples to computed data', () => {
    const state = createElementSession.onStart?.(createStartSnapshot as never)

    expect(elementApis.createElement).toHaveBeenCalledWith(
      {
        type: PrimaryToolType.RECTANGLE,
        clientPosition: { x: 0, y: 0 },
        parentId: 'workspace'
      },
      { sharedDelivery: 'immediate' }
    )
    expect(selectionApis.selectElements).toHaveBeenCalledWith(
      ['element-created'],
      { sharedDelivery: 'immediate' }
    )

    createElementSession.onUpdate?.(
      {
        ...createStartSnapshot,
        mousePosition: { x: 30, y: 40 }
      } as never,
      state as never
    )

    expect(movementApis.preview).toHaveBeenCalledWith([
      {
        elementId: 'element-created',
        values: { x: 0, y: 0, width: 30, height: 40 }
      }
    ])
    expect(elementApis.changeElementGeometry).not.toHaveBeenCalled()
  })

  it('requests an immediate 100×100 mouse-up reset when movement stays below threshold', () => {
    vi.mocked(elementApis.hasMovedBeyondThreshold).mockReturnValue(false)
    const state = createElementSession.onStart?.(createStartSnapshot as never)

    createElementSession.onUpdate?.(
      {
        ...createStartSnapshot,
        mouseDragging: false,
        mousePosition: { x: 2, y: 2 }
      } as never,
      state as never
    )

    createElementSession.onEnd?.(
      {
        ...createStartSnapshot,
        mousePosition: { x: 2, y: 2 }
      } as never,
      state as never
    )

    expect(elementApis.resetElementSize).toHaveBeenCalledWith(
      'element-created',
      {
        sharedDelivery: 'immediate'
      }
    )
  })

  it.each([30, 35])('authors the final creation geometry once at x=%i', (x) => {
    const state = createElementSession.onStart?.(createStartSnapshot as never)

    createElementSession.onUpdate?.(
      { ...createStartSnapshot, mousePosition: { x: 30, y: 40 } } as never,
      state as never
    )
    createElementSession.onEnd?.(
      { ...createStartSnapshot, mousePosition: { x, y: x + 10 } } as never,
      state as never
    )
    expect(elementApis.changeElementGeometry).toHaveBeenCalledExactlyOnceWith(
      'element-created',
      { x: 0, y: 0, width: x, height: x + 10 },
      { sharedDelivery: 'immediate' }
    )
  })

  it('previews geometry locally and authors each final position once', () => {
    const state = {
      dragStartWorkspacePos: { x: 0, y: 0 },
      targets: [
        {
          elementId: 'element-a',
          authored: { x: 10, y: 20 },
          presented: { x: 10, y: 20 }
        },
        {
          elementId: 'element-b',
          authored: { x: 30, y: 40 },
          presented: { x: 30, y: 40 }
        }
      ],
      latest: null,
      startedFromSelectionBounds: true
    }
    const snapshot = {
      primaryTool: PrimaryToolType.SELECT,
      mousePosition: { x: 5, y: 7 },
      mouseDragStart: { x: 0, y: 0 },
      mouseDragging: true
    }
    const target = [
      { elementId: 'element-a', values: { x: 15, y: 27 } },
      { elementId: 'element-b', values: { x: 35, y: 47 } }
    ]

    moveElementsSession.onUpdate?.(snapshot as never, state as never)

    expect(movementApis.preview).toHaveBeenCalledWith(target)
    expect(movementApis.commit).not.toHaveBeenCalled()
    moveElementsSession.onEnd?.(snapshot as never, state as never)
    expect(movementApis.commit).toHaveBeenCalledExactlyOnceWith(target)
    expect(movementApis.preview).toHaveBeenCalledOnce()
    expect(elementApis.normalizeGroupGeometryForElements).not.toHaveBeenCalled()
  })

  it('delivers a newer final multi-element pointer position on mouse up', () => {
    const state = {
      dragStartWorkspacePos: { x: 0, y: 0 },
      targets: [
        {
          elementId: 'element-a',
          authored: { x: 10, y: 20 },
          presented: { x: 10, y: 20 }
        },
        {
          elementId: 'element-b',
          authored: { x: 30, y: 40 },
          presented: { x: 30, y: 40 }
        }
      ],
      latest: { x: 5, y: 7 },
      startedFromSelectionBounds: true
    }

    moveElementsSession.onEnd?.(
      {
        primaryTool: PrimaryToolType.SELECT,
        mousePosition: { x: 6, y: 8 },
        mouseDragStart: { x: 0, y: 0 },
        mouseDragging: false
      } as never,
      state as never
    )

    expect(movementApis.commit).toHaveBeenCalledWith([
      { elementId: 'element-a', values: { x: 16, y: 28 } },
      { elementId: 'element-b', values: { x: 36, y: 48 } }
    ])
    expect(elementApis.normalizeGroupGeometryForElements).not.toHaveBeenCalled()
  })
})
