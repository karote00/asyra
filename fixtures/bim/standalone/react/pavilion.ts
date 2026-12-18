import type { BimEditor, Member } from '@asyra/bim'

export const finishes = {
  Redwood: '#bf653f',
  Lagoon: '#1c7978',
  Slate: '#415666',
  Ochre: '#d49b44',
  Chalk: '#eee8d5'
}

export const parts = [
  'Roof fascia',
  'North glazing',
  'Entrance door',
  'Corner column',
  'Landing'
]

/** A small authored model in metres. Each physical part is independently editable. */
export function placePavilion(editor: BimEditor) {
  const members: Member[] = []

  function box(
    name: string,
    role: string,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    color: string
  ) {
    members.push({
      name,
      role,
      position: [x, y, z],
      scale: [1, 1, 1],
      rotation: [0, 0, 0, 1],
      geometry: {
        kind: 'prism',
        width,
        topWidth: width,
        height,
        depth,
        topDepth: depth
      },
      fill: { kind: 'solid', color, opacity: 1 }
    })
  }

  const { Redwood, Chalk, Slate } = finishes

  box('Footing', 'slab', 0, 0, 0, 11, 0.48, 6.6, '#607675')
  box('Landing', 'slab', 0, 0.48, 0.22, 12, 0.22, 7.56, Chalk)
  for (let i = 0; i < 3; i++) {
    box(
      'Front step ' + (i + 1),
      'slab',
      1.45,
      0,
      4.225 + i * 0.45,
      4.8,
      0.525 - i * 0.175,
      0.45,
      '#d5d3c4'
    )
  }

  box('North glazing', 'wall', 0, 0.7, -0.28, 9.96, 3.42, 5.64, '#487c80')
  for (const x of [-5, -3.75, -2.5, -1.25, 0, 1.25, 2.5, 3.75, 5]) {
    box('Glazing bar ' + x, 'column', x, 0.7, 2.57, 0.065, 3.42, 0.11, Slate)
  }

  for (const x of [-5, 5]) {
    for (const z of [-3.1, -1.7, -0.3, 1.1, 2.5]) {
      box('Return bar', 'column', x, 0.7, z, 0.08, 3.42, 0.065, Slate)
    }
  }

  box('Entrance door', 'wall', 1.25, 0.7, 2.67, 1.68, 2.94, 0.13, Redwood)
  box('Door pull', 'beam', 1.84, 1.55, 2.77, 0.036, 1.1, 0.07, Chalk)
  for (let i = 0; i < 18; i++) {
    box(
      'Timber fin ' + (i + 1),
      'column',
      -4.83 + i * 0.237,
      0.7,
      2.88,
      0.095,
      3.42,
      0.44,
      '#c18151'
    )
  }

  for (const x of [-5.58, 0.02, 5.58]) {
    for (const z of [-3.06, 3.44]) {
      box(
        x > 5 && z > 0 ? 'Corner column' : 'Post',
        'column',
        x,
        0.7,
        z,
        0.21,
        3.42,
        0.21,
        Chalk
      )
    }
  }

  box('Soffit', 'slab', 0, 4.12, 0.2, 12.64, 0.14, 8.16, Slate)
  box('Roof fascia', 'slab', 0, 4.26, 0.2, 12.7, 0.46, 8.22, Redwood)
  box('Roof deck', 'slab', 0, 4.72, 0.2, 12.43, 0.06, 7.96, '#d8dcca')
  for (const z of [-3.54, 3.94]) {
    box('Parapet', 'beam', 0, 4.78, z, 11.88, 0.14, 0.12, Chalk)
  }

  for (const x of [-5.88, 5.88]) {
    box('Return', 'beam', x, 4.78, 0.2, 0.12, 0.14, 7.36, Chalk)
  }

  const ids = editor.addMembers(members)

  editor.fit()
  editor.select([ids[members.findIndex((m) => m.name === parts[0])]])
}
