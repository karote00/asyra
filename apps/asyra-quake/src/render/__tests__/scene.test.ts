import { it, expect } from 'vitest'
import { Group, BoxGeometry, Mesh } from 'three'
import { replaceContents } from '../scene-lifetime'

it('retains the visible parent of a street or rupture when replacing its geometry', () => {
  const scene = new Group(),
    group = new Group()

  scene.add(group)
  const geometry = new BoxGeometry()
  let calls = 0

  geometry.addEventListener('dispose', () => {
    calls++
  })
  group.add(new Mesh(geometry))
  replaceContents(group)
  expect(group.parent === scene).toBe(true)
  expect(group.children).toHaveLength(0)
  expect(calls).toBe(1)
})
