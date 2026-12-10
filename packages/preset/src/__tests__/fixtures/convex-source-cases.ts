import type { TriangleMesh, ProbeCamera } from './general-mesh.js'

export function convexSourceCase(
  mode: 'closed' | 'open' | 'reversed' | 'concave' = 'closed'
): TriangleMesh {
  const positions = [
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1,
    -1, 1, 1
  ]
  let indices = [
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0,
    1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2
  ]

  if (mode === 'open') {
    indices = indices.slice(3)
  }

  if (mode === 'reversed') {
    indices = indices.reverse()
  }

  if (mode === 'concave') {
    positions.splice(18, 3, 0, 0, 0)
  }

  return {
    kind: 'mesh',
    shape: { kind: 'triangles', positions, indices },
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    color: 0,
    opacity: 1,
    selectable: true,
    wireframe: false
  }
}

export function convexSourceViews(): ProbeCamera[] {
  return [
    {
      kind: 'camera',
      position: [3, 3, 5],
      target: [0, 0, 0],
      up: [0, 1, 0],
      fov: 45,
      near: 0.1,
      far: 100
    },
    {
      kind: 'camera',
      position: [0, 0, 1.05],
      target: [0, 0, 0],
      up: [0, 1, 0],
      fov: 45,
      near: 0.1,
      far: 100
    },
    {
      kind: 'camera',
      position: [0, 0, 0],
      target: [0, 0, -1],
      up: [0, 1, 0],
      fov: 45,
      near: 0.1,
      far: 100
    }
  ]
}
