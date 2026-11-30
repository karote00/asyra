import spec from '../../../../assets/asyra-office/models/lounge-furnishings/lounge-furnishings-spec.json'
import photoAtlas from '../../../../assets/asyra-office/models/lounge-furnishings/review/lounge-photo-atlas.png?url'
import { requiredSpecValue } from '../assets/specification'
import { catalogAsset } from '../assets/catalog'
import { append, emptyMesh, type Vec } from '../assets/geometry'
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
  const { add, plant, labels } = c,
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
  const pillow = throwPillow({
    scale: [spec.pillows.scale, spec.pillows.scale, spec.pillows.scale]
  })

  for (const [i, x] of spec.pillows.localX.entries()) {
    const rotation = spec.pillows.rotations[i] as Vec
    let bottom = Infinity
    const parts = pillow.map((source) => {
      const mesh = emptyMesh(),
        reduced = emptyMesh()
      const distant = requiredSpecValue(
        source.distant,
        'authored distant pillow'
      )

      append(mesh, source.mesh, [0, 0, 0], rotation)
      append(reduced, distant.mesh, [0, 0, 0], rotation)
      for (let n = 2; n < mesh.positions.length; n += 3) {
        bottom = Math.min(bottom, mesh.positions[n])
      }

      return { ...source, mesh, distant: { ...distant, mesh: reduced } }
    })

    add(
      'lounge-pillow-' + (i === 0 ? 'left' : 'right'),
      'throw-pillow',
      parts,
      [
        sofa.position[0] + x * sofa.scale,
        sofa.position[1] + spec.pillows.localY * sofa.scale,
        floor + spec.pillows.seatHeight * sofa.scale - bottom
      ],
      0,
      [1, 1, 1]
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

  const flowerPosition: Vec = [west + 0.34, -1.23, floor]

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
