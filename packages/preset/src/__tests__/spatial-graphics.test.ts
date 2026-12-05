import { expect, it } from 'vitest'
import * as THREE from 'three'
import { drawGraphics, disposeObject } from '../spatial/graphics'
import type { RenderEngineDrawOperation } from '@asyra/render-engine'

const paint = () => ({ color: 0x2563eb, alpha: 1 })

it('consumes each stroked path once instead of repeating earlier selection edges', () => {
  const ops: RenderEngineDrawOperation[] = []

  for (let i = 0; i < 100; i++) {
    ops.push(
      { type: 'move-to', x: i, y: 0 },
      { type: 'line-to', x: i, y: 10 },
      { type: 'stroke', width: 1, paint: 0x2563eb }
    )
  }

  const group = drawGraphics(ops, paint)

  try {
    expect(group.children).toHaveLength(100)
    group.children.forEach((child, i) => {
      expect(child).toBeInstanceOf(THREE.Line)
      const positions = (child as THREE.Line).geometry.getAttribute('position')

      expect(positions.getX(0)).toBe(i)
      expect(positions.getY(positions.count - 1)).toBe(10)
    })
  } finally {
    disposeObject(group)
  }
})

it('preserves immediate fill and stroke pairing but starts the next shape independently', () => {
  const group = drawGraphics(
    [
      { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
      { type: 'fill', paint: 0x2563eb },
      { type: 'stroke', paint: 0x2563eb, width: 1 },
      { type: 'rect', x: 20, y: 0, width: 10, height: 10 },
      { type: 'fill', paint: 0x2563eb },
      { type: 'stroke', paint: 0x2563eb, width: 1 }
    ],
    paint
  )

  try {
    expect(group.children).toHaveLength(4)
  } finally {
    disposeObject(group)
  }
})
