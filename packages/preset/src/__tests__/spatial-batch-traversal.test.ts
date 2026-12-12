// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { setup, box, camera } from './fixtures/spatial-engine.js'

const fixtures: ReturnType<typeof setup>[] = []

afterEach(() => {
  fixtures.splice(0).forEach(({ engine }) => engine.destroy())
})

it('traverses only native batch output while logical members remain editable and selectable', () => {
  const fixture = setup(undefined, 1, true)

  fixtures.push(fixture)
  const { engine, driver, root, add } = fixture

  add(camera)
  const members = Array.from({ length: 128 }, (_, i) =>
    add({ ...box, position: [i * 2, 0, 0] })
  )

  engine.execute({ type: 'flush' })
  const scene = vi.mocked(driver.render).mock.calls[0][0]

  const traversal = () => {
    const nodes: THREE.Object3D[] = []

    scene.traverse((object) => nodes.push(object))

    return nodes
  }

  expect(traversal().length).toBeLessThan(10)
  const member = members[17]

  const hit = () =>
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 3, 10], direction: [0, 0, -1] }
    })

  const update = (properties: Record<string, unknown>) => {
    engine.execute({ type: 'update-object', object: member, properties })
    engine.execute({ type: 'flush' })
  }

  update({ 'spatialV0.position': [34, 3, 0] })
  expect(hit()).toMatchObject({
    hits: [{ object: member, point: [34, 3, 0.5] }]
  })
  expect(traversal().length).toBeLessThan(10)
  const batch = traversal().find(
    (object) => object instanceof THREE.InstancedMesh
  ) as THREE.InstancedMesh
  const matrix = new THREE.Matrix4()

  batch.getMatrixAt(17, matrix)
  expect(matrix.elements.slice(12, 15)).toEqual([34, 3, 0])

  update({ 'spatialV0.opacity': 0.5 })
  expect(hit()).toMatchObject({ hits: [{ object: member }] })
  expect(
    traversal().filter(
      (object) => object instanceof THREE.Mesh && !('isInstancedMesh' in object)
    )
  ).toHaveLength(1)
  update({ 'spatialV0.opacity': 1 })
  expect(traversal().length).toBeLessThan(10)
  expect(hit()).toMatchObject({ hits: [{ object: member }] })

  engine.execute({
    type: 'update-object',
    object: root,
    properties: { visible: false }
  })
  engine.execute({ type: 'flush' })
  expect(hit()).toMatchObject({ hits: [] })
  update({ 'spatialV0.opacity': 0.5 })
  expect(hit()).toMatchObject({ hits: [] })
  const visible: THREE.Object3D[] = []

  scene.traverseVisible((object) => visible.push(object))
  expect(
    visible.some(
      (object) => object instanceof THREE.Mesh && !('isInstancedMesh' in object)
    )
  ).toBe(false)
  engine.execute({
    type: 'update-object',
    object: root,
    properties: { visible: true }
  })
  engine.execute({ type: 'flush' })
  expect(hit()).toMatchObject({ hits: [{ object: member }] })
  update({ 'spatialV0.opacity': 1 })

  engine.execute({ type: 'remove-child', parent: root, child: member })
  engine.execute({ type: 'flush' })
  expect(hit()).toMatchObject({ hits: [] })
  engine.execute({ type: 'append-child', parent: root, child: member })
  engine.execute({ type: 'flush' })
  expect(hit()).toMatchObject({ hits: [{ object: member }] })
  expect(traversal().length).toBeLessThan(10)
})

it('omits empty screen wrappers and updates only the screen branch when graphics appear or disappear', () => {
  const fixture = setup(undefined, 1, true)

  fixtures.push(fixture)
  const { engine, driver, root, add } = fixture

  add(camera)
  const wrappers = Array.from({ length: 128 }, (_, i) => {
    const wrapper = engine.execute({
      type: 'create-object',
      requestId: `wrapper-${i}`,
      objectType: 'graphics',
      properties: { x: 10, y: 20 }
    }).object
    const member = add({ ...box, position: [i * 2, 0, 0] })

    if (!wrapper) {
      throw new Error('Missing graphics wrapper')
    }

    engine.execute({ type: 'append-child', parent: root, child: wrapper })
    engine.execute({ type: 'append-child', parent: wrapper, child: member })

    return { wrapper, member }
  })

  const flush = () => engine.execute({ type: 'flush' })

  flush()
  const world = vi.mocked(driver.render).mock.calls[0][0]
  const screen = vi.mocked(driver.render).mock.calls[1][0]

  const nodes = (scene: THREE.Scene) => {
    const result: THREE.Object3D[] = []

    scene.traverse((node) => result.push(node))

    return result
  }

  expect(nodes(screen)).toHaveLength(1)
  expect(nodes(world).length).toBeLessThan(10)
  const worldAdd = vi.spyOn(world, 'add')

  const draw = (index: number, clear = false) => {
    engine.execute({
      type: 'draw',
      object: wrappers[index].wrapper,
      operations: clear
        ? [{ type: 'clear' }]
        : [
            { type: 'rect', x: 0, y: 0, width: 10, height: 10 },
            { type: 'fill', paint: { color: 0xff0000, alpha: 1 } }
          ]
    })
    flush()
  }

  draw(17)
  const first = nodes(screen).find(
    (node) => node instanceof THREE.Mesh
  ) as THREE.Mesh

  expect(first.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([
    10, 20, 0
  ])
  expect(nodes(screen).length).toBeLessThan(10)
  draw(16)
  const meshes = nodes(screen).filter((node) => node instanceof THREE.Mesh)

  expect(meshes[1]).toBe(first)
  draw(16, true)
  expect(nodes(screen).filter((node) => node instanceof THREE.Mesh)).toEqual([
    first
  ])
  draw(17, true)
  expect(nodes(screen)).toHaveLength(1)
  expect(worldAdd).not.toHaveBeenCalled()
  expect(
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 0, 10], direction: [0, 0, -1] }
    })
  ).toMatchObject({ hits: [{ object: wrappers[17].member }] })

  const group = engine.execute({
    type: 'create-object',
    requestId: 'nested-screen',
    objectType: 'container',
    properties: { x: 30, y: 40 }
  }).object

  if (!group) {
    throw new Error('Missing nested screen group')
  }

  engine.execute({ type: 'append-child', parent: root, child: group })
  for (const i of [16, 17]) {
    engine.execute({
      type: 'append-child',
      parent: group,
      child: wrappers[i].wrapper
    })
  }

  flush()
  worldAdd.mockClear()
  expect(
    engine.query({
      type: 'to-global',
      object: wrappers[17].wrapper,
      point: { x: 2, y: 3 }
    })
  ).toEqual({ type: 'point', point: { x: 42, y: 63 } })
  expect(
    engine.query({
      type: 'to-local',
      object: wrappers[17].wrapper,
      point: { x: 42, y: 63 }
    })
  ).toEqual({ type: 'point', point: { x: 2, y: 3 } })
  draw(17)
  const nested = nodes(screen).find(
    (node) => node instanceof THREE.Mesh
  ) as THREE.Mesh

  expect(nested.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([
    40, 60, 0
  ])
  draw(16)
  expect(nodes(screen).filter((node) => node instanceof THREE.Mesh)[1]).toBe(
    nested
  )
  expect(worldAdd).not.toHaveBeenCalled()
  engine.execute({
    type: 'set-child-index',
    parent: group,
    child: wrappers[17].wrapper,
    index: 0
  })
  flush()
  expect(nodes(screen).filter((node) => node instanceof THREE.Mesh)[0]).toBe(
    nested
  )
  engine.execute({
    type: 'update-object',
    object: group,
    properties: { visible: false }
  })
  flush()
  const shown: THREE.Object3D[] = []

  screen.traverseVisible((node) => shown.push(node))
  expect(shown.some((node) => node instanceof THREE.Mesh)).toBe(false)
  draw(16, true)
  draw(17, true)
  expect(nodes(screen)).toHaveLength(1)
  engine.execute({ type: 'destroy-object', object: wrappers[17].wrapper })
  flush()
  expect(
    engine.query({
      type: 'spatial-raycast',
      ray: { origin: [34, 0, 10], direction: [0, 0, -1] }
    })
  ).toMatchObject({ hits: [] })
})
