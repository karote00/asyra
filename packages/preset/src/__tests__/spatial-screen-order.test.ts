// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { camera, setup } from './fixtures/spatial-engine.js'

it('preserves screen stacking across mixed opacity, partial redraw and sibling reordering', () => {
  const { engine, driver, root, add } = setup()

  function graphic(requestId: string) {
    const { object } = engine.execute({
      type: 'create-object',
      objectType: 'graphics',
      requestId
    })

    if (!object) {
      throw new Error('Expected a graphics handle')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })

    return object
  }

  function paint(
    object: ReturnType<typeof graphic>,
    color: number,
    alpha: number
  ) {
    engine.execute({
      type: 'draw',
      object,
      operations: [
        { type: 'clear' },
        { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
        { type: 'fill', paint: { color, alpha } },
        { type: 'stroke', width: 1, paint: { color, alpha } }
      ]
    })
  }

  function readOrder() {
    engine.execute({ type: 'flush' })
    const screen = vi.mocked(driver.render).mock.calls.at(-1)?.[0]
    const order = new Map<number, number>()

    screen?.traverseVisible((node) => {
      if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
        // A separate opaque pass would take precedence over the sibling order.
        expect(node.material.transparent).toBe(true)
        expect(node.material.depthWrite).toBe(false)
        if (!node.parent) {
          throw new Error('Expected an attached screen primitive')
        }

        order.set(node.material.color.getHex(), node.parent.renderOrder)
      }
    })
    expect(order.size).toBe(2)

    const back = order.get(0xff0000)
    const front = order.get(0x0000ff)

    if (back === undefined || front === undefined) {
      throw new Error('Missing screen draw')
    }

    return [back, front]
  }

  try {
    add(camera)
    const back = graphic('back')
    const front = graphic('front')

    paint(back, 0xff0000, 0.5)
    paint(front, 0x0000ff, 1)
    const [lower, upper] = readOrder()

    expect(lower).toBeLessThan(upper)
    paint(back, 0xff0000, 0.8)
    expect(readOrder()).toEqual([lower, upper])
    engine.execute({
      type: 'set-child-index',
      parent: root,
      child: front,
      index: 0
    })
    const [after, before] = readOrder()

    expect(after).toBeGreaterThan(before)
  } finally {
    engine.destroy()
  }
})
