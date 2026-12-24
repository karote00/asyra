// @vitest-environment node
import { assert, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  elementApis,
  movementApis,
  selectionApis,
  systemContextApis,
  transactionApis
} from '../../common-apis'
import { PrimaryToolType } from '../../constants'
import * as canvasHierarchyTargetApis from '../../controllers/canvas-hierarchy-target'
import * as elementSelection from '../../controllers/element-selection'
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
    vi.spyOn(elementApis, 'getMousePosInWorkspace').mockImplementation(
      ({ x, y }) => ({ x: x + 10, y: y + 20 })
    )
    const state = createElementSession.onStart?.(createStartSnapshot as never)

    expect(elementApis.createElement).toHaveBeenCalledWith(
      {
        type: PrimaryToolType.RECTANGLE,
        workspacePosition: { x: 10, y: 20 },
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
        values: { x: 10, y: 20, width: 30, height: 40 }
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

  it.each([
    { x: 5, y: 7, previews: 1 },
    { x: 6, y: 8, previews: 2 }
  ])(
    'previews locally and commits the final positions once at ($x, $y)',
    ({ x, y, previews }) => {
      const ids = ['element-a', 'element-b']

      vi.spyOn(elementSelection, 'selectedElements').mockReturnValue(
        new Set(ids)
      )
      vi.spyOn(elementApis, 'isElementLocked').mockReturnValue(false)
      vi.spyOn(systemContextApis, 'getPathEditingMode').mockReturnValue(false)
      vi.spyOn(movementApis, 'origins').mockReturnValue([
        new Float64Array([10, 30]),
        new Float64Array([20, 40])
      ])
      const press = {
        primaryTool: PrimaryToolType.SELECT,
        hoveredElementId: ids[0],
        mousePosition: { x: 0, y: 0 },
        mouseDragStart: { x: 0, y: 0 },
        mouseDragging: false
      }
      const state = moveElementsSession.onStart(press as never)

      assert.isNotNull(state)

      const expectPreview = (dx: number, dy: number) => {
        expect(movementApis.preview).toHaveBeenLastCalledWith({
          elementIds: ids,
          fields: [
            expect.objectContaining({
              key: 'x',
              values: new Float64Array([10 + dx, 30 + dx])
            }),
            expect.objectContaining({
              key: 'y',
              values: new Float64Array([20 + dy, 40 + dy])
            })
          ]
        })
      }

      moveElementsSession.onUpdate(
        {
          ...press,
          mousePosition: { x: 5, y: 7 },
          mouseDragging: true
        } as never,
        state
      )
      expectPreview(5, 7)
      expect(movementApis.commit).not.toHaveBeenCalled()
      moveElementsSession.onEnd(
        { ...press, mousePosition: { x, y } } as never,
        state
      )
      expectPreview(x, y)
      expect(movementApis.preview).toHaveBeenCalledTimes(previews)
      expect(movementApis.commit).toHaveBeenCalledExactlyOnceWith(ids, [
        'x',
        'y'
      ])
      expect(movementApis.preview).toHaveBeenCalledBefore(movementApis.commit)
      expect(
        elementApis.normalizeGroupGeometryForElements
      ).not.toHaveBeenCalled()
    }
  )
})
