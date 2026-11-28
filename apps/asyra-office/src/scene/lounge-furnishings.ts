import spec from '../../../../assets/asyra-office/models/lounge-furnishings/lounge-furnishings-spec.json'
import photoAtlas from '../../../../assets/asyra-office/models/lounge-furnishings/review/lounge-photo-atlas.png?url'
import { requiredSpecValue } from '../assets/specification'
import { catalogAsset, part } from '../assets/catalog'
import { append, cylinder, emptyMesh, type Vec } from '../assets/geometry'
import { mug } from '../assets/desk-items'
import { throwPillow } from '../assets/pillow'
import {
  hangingPhoto,
  loungeFloorLamp,
  loungeRug,
  loungeTableBook,
  smallFlowers
} from '../assets/lounge-accessories'
import { OFFICE_FIT, OFFICE_FLOORS } from './office-layout'
import { OFFICE_SEATING } from './office-seating'
import { addPrint } from './room-furnishing-helpers'
import type { OfficeComposer } from './office-interior'
import type { ArtworkRegion } from './artwork'

function photograph(tile: number, aspect: number): ArtworkRegion {
  const size = spec.artwork.tileSize,
    column = tile % 3,
    row = Math.floor(tile / 3)
  const width = Math.min(size - 4, (size - 4) * aspect),
    height = Math.min(size - 4, (size - 4) / aspect)
  const x = column * size + (size - width) / 2,
    y = row * size + (size - height) / 2

  return {
    source: photoAtlas,
    resolution: spec.artwork.resolution,
    corners: [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height]
    ]
  }
}

/** The complete lounge consumes completed assets once per reference-scene lifetime. */
export function addLoungeFurnishings(c: OfficeComposer, top: number) {
  const { add, block, plant, labels } = c,
    floor = OFFICE_FLOORS.lounge
  const west = OFFICE_FIT.parameters.loungeX + 0.07,
    rear = OFFICE_FIT.parameters.loungeY - 0.07
  const table = requiredSpecValue(
    OFFICE_SEATING.find((i) => i.id === 'lounge-coffee-table'),
    'lounge table'
  )

  add('lounge-rug', 'round-bound-rug', loungeRug(), [
    ...spec.rug.position,
    floor
  ] as Vec)
  const sofa = spec.sofa,
    chair = spec.chair

  add(
    'lounge-sofa',
    'two-seat-sofa',
    catalogAsset('two-seat-sofa'),
    [...sofa.position, floor] as Vec,
    sofa.rotation,
    [sofa.scale, sofa.scale, sofa.scale]
  )
  add(
    'lounge-armchair',
    'lounge-armchair',
    catalogAsset('lounge-armchair'),
    [...chair.position, floor] as Vec,
    chair.rotation,
    [chair.scale, chair.scale, chair.scale]
  )
  const pillow = throwPillow()
  const mesh = emptyMesh()
  const reduced = emptyMesh()
  const distant = requiredSpecValue(pillow.distant, 'authored distant pillow')

  append(mesh, pillow.mesh, [0, 0, 0], [spec.pillows.tilt, 0, 0])
  append(reduced, distant.mesh, [0, 0, 0], [spec.pillows.tilt, 0, 0])
  let bottom = Infinity

  for (let n = 2; n < mesh.positions.length; n += 3) {
    bottom = Math.min(bottom, mesh.positions[n])
  }

  // Both completed tiers share one authored tilt and the same seat datum.
  const parts = [{ ...pillow, mesh, distant: { ...distant, mesh: reduced } }]

  for (const [i, x] of spec.pillows.localX.entries()) {
    add(
      'lounge-pillow-' + (i === 0 ? 'left' : 'right'),
      'throw-pillow',
      parts,
      [
        sofa.position[0] + x * sofa.scale,
        sofa.position[1] + spec.pillows.localY * sofa.scale,
        floor + (spec.pillows.seatHeight - bottom) * sofa.scale
      ],
      0,
      [sofa.scale, sofa.scale, sofa.scale]
    )
  }

  add(
    'lounge-table-mug',
    'ceramic-mug',
    mug(),
    [table.position[0] - 0.2, table.position[1] - 0.12, top],
    0,
    [0.65, 0.65, 0.65]
  )
  plant(
    'lounge-table-plant',
    [table.position[0] - 0.105, table.position[1] + 0.105, top],
    0.85,
    { color: 0x9dabae, form: 'rosette' }
  )
  add(
    'lounge-table-book',
    'closed-book',
    loungeTableBook(),
    [table.position[0] + 0.17, table.position[1] - 0.025, top],
    -12
  )

  const console = spec.console,
    x = west + console.wallGap + console.depth / 2,
    y = console.y,
    consoleTop = floor + console.height

  block(
    'lounge-console-top',
    [console.depth, console.width, console.topThickness],
    [x, y, consoleTop - console.topThickness / 2],
    0xb48e63,
    'wood',
    0.005
  )
  block(
    'lounge-console-shelf',
    [console.depth - 0.04, console.width - 0.04, 0.018],
    [x, y, floor + console.lowerShelfTop - 0.009],
    0xaa8159,
    'wood',
    0.003
  )
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      block(
        `lounge-console-leg-${a}-${b}`,
        [0.025, 0.025, console.height - console.topThickness],
        [
          x + a * (console.depth / 2 - 0.025),
          y + b * (console.width / 2 - 0.025),
          floor + (console.height - console.topThickness) / 2
        ],
        0x8a6846,
        'wood',
        0.002
      )
    }
  }

  plant('lounge-console-plant', [x, y + 0.06, consoleTop], 0.55, {
    color: 0x788876,
    form: 'shrub'
  })
  plant(
    'lounge-console-lower-plant',
    [x, y - 0.07, floor + console.lowerShelfTop],
    0.42,
    { color: 0xa98b62, form: 'rosette' }
  )
  const flowerPosition: Vec = [west + 0.34, y + 0.43, floor]

  plant('lounge-floor-flowers', flowerPosition, 1.15, {
    color: 0xb08763,
    form: 'shrub'
  })
  add(
    'lounge-floor-flower-heads',
    'small-white-flowers',
    smallFlowers(),
    flowerPosition,
    0,
    [1.5, 1.5, 1.5]
  )

  const board = spec.noticeboard,
    boardX = west + 0.013

  addPrint(
    c,
    'lounge-side-print',
    '',
    board.size as [number, number],
    [boardX, y, board.centreZ],
    90
  )
  labels.pop()
  block(
    'lounge-board-backing',
    [0.008, board.size[0] - 0.036, board.size[1] - 0.036],
    [boardX, y, board.centreZ],
    0xb38958,
    'cork'
  )
  const pins = emptyMesh()

  for (const [i, dy, dz, w, h] of [
    [0, -0.12, 0.09, 0.09, 0.11],
    [1, 0.015, 0.09, 0.1, 0.08],
    [2, 0.125, 0.02, 0.08, 0.12],
    [3, -0.09, -0.08, 0.085, 0.09],
    [4, 0.045, -0.095, 0.105, 0.07]
  ]) {
    block(
      'lounge-board-card-' + i,
      [0.001, w, h],
      [boardX + 0.005, y + dy, board.centreZ + dz],
      0xf6f0e5
    )
    c.label(
      '',
      w - 0.012,
      h - 0.012,
      [boardX + 0.0056, y + dy, board.centreZ + dz],
      '#ffffff',
      '#ffffff',
      90
    )
    labels[labels.length - 1].artwork = photograph(i, w / h)
    append(
      pins,
      cylinder(0.0025, 0.004, 0.0025, 12),
      [boardX + 0.006, y + dy, board.centreZ + dz + h / 2 - 0.005],
      [0, 90, 0]
    )
  }

  add('lounge-board-pins', 'noticeboard-pins', [
    part('pins', pins, 0x6e583e, 'metal')
  ])
  for (const frame of spec.frames) {
    add(
      'lounge-photo-' + frame.tile,
      'cloth-hung-frame',
      hangingPhoto(frame.width, frame.height),
      [frame.x, rear - 0.01, frame.z]
    )
    const width = frame.width - 0.032,
      height = frame.height - 0.032

    c.label(
      '',
      width,
      height,
      [frame.x, rear - 0.0157, frame.z],
      '#ffffff',
      '#ffffff'
    )
    labels[labels.length - 1].artwork = photograph(frame.tile, width / height)
  }

  labels.push({
    text: 'Same\nCurious\nBraver\nTogether',
    kind: 'lettering',
    width: 0.43,
    height: 0.65,
    position: [2.63, rear - 0.005, 1.4],
    rotation: 0,
    color: '#62513f',
    background: 'transparent'
  })
  labels.push({
    text: '♥',
    kind: 'lettering',
    width: 0.07,
    height: 0.07,
    position: [2.91, rear - 0.005, 1.145],
    rotation: 0,
    color: '#b26743',
    background: 'transparent'
  })
  add('lounge-floor-lamp', 'curved-floor-lamp', loungeFloorLamp(), [
    west + spec.lamp.offsetFromWestRear[0],
    rear + spec.lamp.offsetFromWestRear[1],
    floor
  ])
  plant('lounge-floor-plant', [west + 0.265, rear - 0.43, floor], 1.6, {
    color: 0x3d3a32,
    form: 'broadleaf-round'
  })
}
