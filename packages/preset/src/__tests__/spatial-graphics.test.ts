// @vitest-environment node
import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { RenderEngineDrawOperation } from '@asyra/render-engine'
import { drawGraphics, disposeObject } from '../spatial-engine.js'

const paint = { color: 0x123456, alpha: 1 }

const resolve = (value: { color?: number | string; alpha?: number }) => ({
  color: value.color ?? 0,
  alpha: value.alpha ?? 1
})

const rect: RenderEngineDrawOperation = {
  type: 'rect',
  x: 0,
  y: 0,
  width: 10,
  height: 10
}
const fill: RenderEngineDrawOperation = { type: 'fill', paint }
const stroke: RenderEngineDrawOperation = { type: 'stroke', width: 1, paint }

it('consumes independent strokes once and preserves each stroke color', () => {
  const group = drawGraphics(
    [
      { type: 'move-to', x: 0, y: 0 },
      { type: 'line-to', x: 10, y: 0 },
      { ...stroke, paint: { color: 0xff0000 } },
      { type: 'move-to', x: 0, y: 10 },
      { type: 'line-to', x: 10, y: 10 },
      { ...stroke, paint: { color: 0x0000ff } }
    ],
    resolve
  )

  try {
    expect(group.children).toHaveLength(2)
    expect(
      group.children.map((line) =>
        (
          line as THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>
        ).material.color.getHex()
      )
    ).toEqual([0xff0000, 0x0000ff])
  } finally {
    disposeObject(group)
  }
})

for (const pair of [
  [fill, stroke],
  [stroke, fill]
]) {
  it(`retains ${pair[0].type}/${pair[1].type} pairing without repainting earlier shapes`, () => {
    const group = drawGraphics(
      [rect, ...pair, { ...rect, x: 20 }, ...pair],
      resolve
    )

    try {
      expect(group.children).toHaveLength(4)
      for (const [index, child] of group.children.entries()) {
        const bounds = new THREE.Box3().setFromObject(child)

        expect(bounds.min.x).toBe(index < 2 ? 0 : 20)
        expect(bounds.max.x).toBe(index < 2 ? 10 : 30)
      }
    } finally {
      disposeObject(group)
    }
  })
}

it('starts continuation from the last pen point without repeating a painted segment', () => {
  const group = drawGraphics(
    [
      { type: 'move-to', x: 0, y: 0 },
      { type: 'line-to', x: 10, y: 0 },
      stroke,
      { type: 'line-to', x: 20, y: 0 },
      stroke
    ],
    resolve
  )

  try {
    expect(group.children).toHaveLength(2)
    const bounds = new THREE.Box3().setFromObject(group.children[1])

    expect(bounds.min.x).toBe(10)
    expect(bounds.max.x).toBe(20)
  } finally {
    disposeObject(group)
  }
})

it('does not repaint a consumed shape for repeated identical paint operations', () => {
  const group = drawGraphics([rect, fill, fill, stroke, stroke], resolve)

  try {
    expect(group.children).toHaveLength(1)
  } finally {
    disposeObject(group)
  }
})

it('releases painted resources on clear, invalid operation and final disposal', () => {
  const geometry = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose')
  const material = vi.spyOn(THREE.Material.prototype, 'dispose')

  try {
    const group = drawGraphics(
      [rect, fill, { type: 'clear' }, rect, stroke],
      resolve
    )

    expect(group.children).toHaveLength(1)
    expect(geometry).toHaveBeenCalledTimes(1)
    expect(material).toHaveBeenCalledTimes(1)
    disposeObject(group)
    expect(geometry).toHaveBeenCalledTimes(2)
    expect(material).toHaveBeenCalledTimes(2)
    expect(() =>
      drawGraphics([rect, fill, { ...stroke, width: 2 }], resolve)
    ).toThrow(/one device pixel/)
    expect(geometry).toHaveBeenCalledTimes(3)
    expect(material).toHaveBeenCalledTimes(3)
  } finally {
    geometry.mockRestore()
    material.mockRestore()
  }
})
