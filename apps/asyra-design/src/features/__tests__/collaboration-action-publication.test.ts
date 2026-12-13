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

  it('delivers mouse-down create and every applied drag geometry through the canonical immediate path', () => {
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

    expect(elementApis.changeElementGeometry).toHaveBeenLastCalledWith(
      'element-created',
      { x: 0, y: 0, width: 30, height: 40 },
      {
        sharedDelivery: 'immediate',
        history: {
          mode: 'replace-latest',
          key: 'create-element:geometry'
        }
      }
    )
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

  it('does not replay the same create geometry on mouse up but sends a newer final pointer position', () => {
    const state = createElementSession.onStart?.(createStartSnapshot as never)

    createElementSession.onUpdate?.(
      {
        ...createStartSnapshot,
        mousePosition: { x: 30, y: 40 }
      } as never,
      state as never
    )

    vi.mocked(elementApis.changeElementGeometry).mockClear()
    createElementSession.onEnd?.(
      {
        ...createStartSnapshot,
        mousePosition: { x: 30, y: 40 }
      } as never,
      state as never
    )
    expect(elementApis.changeElementGeometry).not.toHaveBeenCalled()

    createElementSession.onEnd?.(
      {
        ...createStartSnapshot,
        mousePosition: { x: 35, y: 45 }
      } as never,
      state as never
    )
    expect(elementApis.changeElementGeometry).toHaveBeenCalledWith(
      'element-created',
      { x: 0, y: 0, width: 35, height: 45 },
      {
        sharedDelivery: 'immediate',
        history: {
          mode: 'replace-latest',
          key: 'create-element:geometry'
        }
      }
    )
  })

  it('delivers multi-element drag positions immediately without a restore-final mouse-up replay', () => {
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
      delivery: { immediate: true },
      published: false,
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

    expect(movementApis.commit).toHaveBeenLastCalledWith(target, {
      sharedDelivery: 'immediate',
      history: {
        mode: 'replace-latest',
        key: 'move-elements:positions'
      }
    })

    vi.mocked(movementApis.commit).mockClear()
    moveElementsSession.onEnd?.(snapshot as never, state as never)
    expect(movementApis.commit).not.toHaveBeenCalled()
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
      delivery: { immediate: true },
      published: true,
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

    expect(movementApis.commit).toHaveBeenCalledWith(
      [
        { elementId: 'element-a', values: { x: 16, y: 28 } },
        { elementId: 'element-b', values: { x: 36, y: 48 } }
      ],
      {
        sharedDelivery: 'immediate',
        history: {
          mode: 'replace-latest',
          key: 'move-elements:positions'
        }
      }
    )
    expect(elementApis.normalizeGroupGeometryForElements).not.toHaveBeenCalled()
  })
})
