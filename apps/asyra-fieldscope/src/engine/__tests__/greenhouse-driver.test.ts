// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createGreenhouseDriver } from '../greenhouse-driver'

vi.mock('three', async (original) => {
  const actual = await original<typeof THREE>()

  return {
    ...actual,
    WebGLRenderer: class {
      domElement = document.createElement('canvas')

      shadowMap = { enabled: false, type: 0 }

      render = vi.fn()
    }
  }
})

it('updates only the App-owned installation before each perspective draw', () => {
  const installation = new THREE.Group()
  const chassis = new THREE.Mesh(new THREE.BoxGeometry())

  chassis.name = 'chassis'
  installation.add(chassis)
  installation.position.set(4, 2, 3)
  chassis.position.set(1, 0, 0)
  const scene = new THREE.Scene()

  scene.matrixWorldAutoUpdate = false
  const shared = new THREE.Group()

  scene.add(shared)
  shared.updateMatrixWorld = vi.fn()
  const driver = createGreenhouseDriver(installation)
  const camera = new THREE.PerspectiveCamera()

  driver.render(scene, camera)
  expect(chassis.matrixWorld.elements[12]).toBe(5)
  chassis.position.x = 2
  driver.render(scene, camera)
  expect(chassis.matrixWorld.elements[12]).toBe(6)
  expect(shared.updateMatrixWorld).not.toHaveBeenCalled()
  installation.visible = false
  driver.render(scene, camera)
  expect(installation.parent).toBeNull()
  chassis.geometry.dispose()
})
