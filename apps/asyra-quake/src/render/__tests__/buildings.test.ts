import { expect, it, vi } from 'vitest'
import { InstancedMesh, Mesh, Vector3 } from 'three'
import { fabric, type Atlas } from '../atlas'
import { buildings } from '../buildings'
import { sites, surface } from '../../domain/district'

it('moving one roof does not rewrite any shared GPU instance buffers, including after rewind', () => {
  vi.stubGlobal('document', {
    createElement: () => ({ getContext: () => ({ fillRect: vi.fn() }) })
  })
  try {
    const blocks = fabric()
    const city = buildings({ blocks } as Atlas)

    city.district(1)
    const shared: InstancedMesh[] = []
    const parts: Mesh[] = []

    city.group.traverse((node) => {
      if (node instanceof InstancedMesh) {
        shared.push(node)
      } else if (node instanceof Mesh) {
        parts.push(node)
      }
    })

    const versions = () =>
      shared.map((node) => [
        node.instanceMatrix.version,
        node.instanceColor?.version
      ])

    const prior = versions()

    expect(shared.length).toBeGreaterThan(0)
    const z = surface(sites[0], 1)

    for (let i = 0; i < 100; i++) {
      city.place(0, z, 30, 0x68e5ce, i / 10)
    }

    expect(versions()).toEqual(prior)
    // The spatial engine only commits registered object transforms. The
    // app-owned extension must publish its own world transforms on mutation.
    expect(parts[0].matrixWorld.elements).toEqual(parts[0].matrix.elements)
    expect(parts[1].matrixWorld.elements).toEqual(parts[1].matrix.elements)
    const tip = new Vector3(0, 0.5, 0).applyMatrix4(parts[0].matrix)
    const base = new Vector3(0, -0.5, 0).applyMatrix4(parts[0].matrix)

    expect(tip.x).toBeCloseTo(sites[0].x + 9.9)
    expect(base.x).toBeCloseTo(sites[0].x)
    expect(tip.y - base.y).toBeCloseTo(30)
    expect(parts[1].matrix.elements[12]).toBeCloseTo(tip.x)
    for (const phase of [0, 2, 1]) {
      city.district(phase)
    }

    expect(versions()).toEqual(prior)
    city.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})
