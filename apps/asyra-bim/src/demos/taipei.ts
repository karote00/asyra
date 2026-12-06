import { cloudMedallion } from './ornaments.js'
import { steppedFacade } from './facade.js'
import { pinnacle } from './crown.js'
import { admitMember, type Member } from '../domain/member.js'
import {
  assembleMembers,
  block,
  member,
  between,
  beam,
  facePoint
} from './members.js'

const glass = 0x527e82,
  frame = 0x93aaa7,
  stone = 0xb8bcb3

/** ABRI Figure 3.3c: level 1 datum, 84 standard 4.2 m intervals, RF 448 m. */
export function floorElevation(floor: number): number {
  if (!Number.isInteger(floor) || floor < 1 || floor > 101) {
    throw new Error('Invalid floor')
  }

  if (floor === 1) {
    return 0
  }

  if (floor === 2) {
    return 4.2
  }

  if (floor <= 7) {
    return 12.6 + (floor - 3) * 6.3
  }

  if (floor <= 91) {
    return 37.8 + (floor - 7) * 4.2
  }

  if (floor <= 96) {
    return 390.6 + (floor - 91) * 3.45
  }

  if (floor <= 100) {
    return 407.85 + (floor - 96) * 5.75
  }

  return 438
}

/** Facade profiles are declared reconstructions; level elevations are sourced. */
export function taipei101(): readonly Member[] {
  const out: Member[] = []

  const facade = (
    ...args: Parameters<typeof steppedFacade> extends [Member[], ...infer P]
      ? P
      : never
  ) => steppedFacade(out, ...args)

  facade(
    'Lower tower - estimated envelope',
    25.65,
    117.6 - 25.65,
    60.8 + ((45.6 - 60.8) * 25.65) / 117.6,
    45.6,
    Array.from({ length: 26 }, (_, i) => floorElevation(i + 1))
  )
  for (let face = 0; face < 4; face++) {
    for (const side of [-1, 1]) {
      for (const inset of [7.5, 10.5]) {
        const base = (60.8 + ((45.6 - 60.8) * 25.2) / 117.6) / 2
        const top = (60.8 + ((45.6 - 60.8) * 79.8) / 117.6) / 2

        out.push(
          beam(
            `Lower tower - exposed facade pier ${face} ${side} ${inset}`,
            facePoint(face, side * (base - inset), 25.2, base + 0.45),
            facePoint(face, side * (top - inset), 79.8, top + 0.45),
            0.95,
            0.65,
            frame,
            'facade-pier'
          )
        )
      }
    }
  }

  for (let tier = 0; tier < 8; tier++) {
    const y = 117.6 + tier * 33.6

    facade(
      `Tier ${tier + 1} - estimated`,
      y,
      33.6,
      45.6,
      53.8,
      Array.from({ length: 8 }, (_, i) => y + i * 4.2)
    )
    for (let ledge = 0; ledge < 3; ledge++) {
      out.push(
        member(
          `Tier ${tier + 1} - cornice course ${ledge + 1}`,
          'cornice',
          {
            kind: 'notched-prism',
            width: 54.2 + ledge * 0.5,
            depth: 54.2 + ledge * 0.5,
            topWidth: 54.2 + ledge * 0.5,
            topDepth: 54.2 + ledge * 0.5,
            height: 0.24,
            cornerRatio: 0.045
          },
          [0, y + 32.7 + ledge * 0.3, 0],
          frame
        )
      )
    }

    for (let face = 0; face < 4; face++) {
      cloudMedallion(
        out,
        `Tier ${tier + 1} - cloud medallion ${face}`,
        face,
        y + 31,
        27.2
      )
      for (const side of [-1, 1]) {
        const u = side * 22.1

        out.push(
          beam(
            `Tier ${tier + 1} - corner bracket ${face} ${side}`,
            facePoint(face, u, y + 29.8, 27),
            facePoint(face, u, y + 32.5, 27.5),
            0.5,
            0.55,
            frame,
            'ornament'
          )
        )
      }
    }
  }

  facade(
    'Observation crown - estimated envelope',
    386.4,
    21.45,
    28,
    31,
    Array.from({ length: 6 }, (_, i) => floorElevation(90 + i)),
    'crown'
  )
  facade(
    'Upper crown - estimated envelope',
    407.85,
    30.15,
    18.5,
    24,
    Array.from({ length: 5 }, (_, i) => floorElevation(96 + i)),
    'crown'
  )
  facade(
    'Roof lantern - estimated envelope',
    438,
    10,
    15.5,
    13,
    [438, 442, 446],
    'crown'
  )
  for (const [level, width] of [
    [390.6, 33],
    [407.85, 32],
    [430.85, 25],
    [438, 25],
    [448, 16]
  ]) {
    out.push(
      member(
        `Crown - cornice at ${level} m`,
        'cornice',
        {
          kind: 'notched-prism',
          width,
          depth: width,
          height: 0.5,
          topWidth: width,
          topDepth: width,
          cornerRatio: 0.045
        },
        [0, level, 0],
        frame
      )
    )
  }

  for (let face = 0; face < 4; face++) {
    for (const side of [-1, 1]) {
      out.push(
        beam(
          `Crown - exposed brace ${face} ${side}`,
          facePoint(face, side * 12, 407.85, 12.2),
          facePoint(face, side * 7, 414.6, 10.2),
          0.42,
          0.42,
          frame,
          'crown-brace'
        )
      )
    }
  }

  pinnacle(out)

  // Four facade coins with an open square centre, authored as editable members.
  for (let face = 0; face < 4; face++) {
    const y = 100,
      depth = (60.8 + ((45.6 - 60.8) * y) / 117.6) / 2 + 0.55

    for (const radius of [3.45, 4]) {
      const centre = facePoint(face, 0, y, depth)
      const direction = between(
        'Orientation',
        centre,
        facePoint(face, 0, y, depth + 1),
        0.1,
        frame
      )

      out.push(
        admitMember({
          ...member(
            `Coin ${face + 1} - ring ${radius}`,
            'ornament',
            {
              kind: 'ring',
              radius: radius + 0.15,
              innerRadius: radius - 0.15,
              height: 0.25,
              tolerance: 0.001
            },
            centre,
            0xc0bfa3
          ),
          rotation: direction.rotation
        })
      )
    }

    for (const side of [-1, 1]) {
      out.push(
        beam(
          `Coin ${face} - square horizontal ${side}`,
          facePoint(face, -1.25, y + side * 1.25, depth),
          facePoint(face, 1.25, y + side * 1.25, depth),
          0.25,
          0.25,
          0xc0bfa3,
          'ornament'
        )
      )
      out.push(
        beam(
          `Coin ${face} - square vertical ${side}`,
          facePoint(face, side * 1.25, y - 1.25, depth),
          facePoint(face, side * 1.25, y + 1.25, depth),
          0.25,
          0.25,
          0xc0bfa3,
          'ornament'
        )
      )
    }
  }

  // Mall podium: stepped perimeter, glazed bays, entrance frames and roof lanterns.
  out.push(
    block(
      'Mall podium - estimated',
      116,
      25.2 - 0.45,
      94,
      [0, 0.45, 0],
      stone,
      'podium'
    )
  )
  for (let floor = 0; floor <= 6; floor++) {
    out.push(
      block(
        `Podium - horizontal course ${floor}`,
        117,
        0.45,
        95,
        [0, floor * 4.2, 0],
        frame,
        'podium-cornice'
      )
    )
  }

  for (let face = 0; face < 4; face++) {
    const length = face % 2 === 0 ? 116 : 94,
      distance = face % 2 === 0 ? 47.08 : 58.08
    const bays = Math.floor(length / 3.8)

    for (let bay = 0; bay < bays; bay++) {
      const u = (bay - (bays - 1) / 2) * 3.8

      for (let floor = 0; floor < 6; floor++) {
        const base = facePoint(face, u, floor * 4.2 + 0.6, distance)

        out.push(
          block(
            `Podium - face ${face} bay ${bay} floor ${floor + 1}`,
            face % 2 === 0 ? 2.9 : 0.12,
            3.1,
            face % 2 === 0 ? 0.12 : 2.9,
            base,
            glass,
            'podium-window'
          )
        )
      }

      out.push(
        beam(
          `Podium - pier ${face} ${bay}`,
          facePoint(face, u - 1.7, 0.45, distance + 0.08),
          facePoint(face, u - 1.7, 25.2, distance + 0.08),
          0.3,
          0.3,
          stone,
          'podium-pier'
        )
      )
    }

    for (const side of [-1, 1]) {
      out.push(
        beam(
          `Entrance ${face} - portal jamb ${side}`,
          facePoint(face, side * 7.5, 0.6, distance + 0.35),
          facePoint(face, side * 7.5, 7.2, distance + 0.35),
          0.65,
          0.65,
          stone,
          'entrance-frame'
        )
      )
    }

    for (let door = -3; door <= 3; door++) {
      out.push(
        beam(
          `Entrance ${face} - door stile ${door}`,
          facePoint(face, door * 1.7, 0.6, distance + 0.2),
          facePoint(face, door * 1.7, 4, distance + 0.2),
          0.075,
          0.1,
          frame,
          'entrance-frame'
        )
      )
    }

    out.push(
      beam(
        `Entrance ${face} - door transom`,
        facePoint(face, -6, 4, distance + 0.2),
        facePoint(face, 6, 4, distance + 0.2),
        0.12,
        0.1,
        frame,
        'entrance-frame'
      )
    )
    for (let step = 0; step < 6; step++) {
      const distanceToFace = distance + 0.7 + step * 0.4

      out.push(
        beam(
          `Entrance ${face} - stair ${step}`,
          facePoint(face, -7.5, 0.15 + (5 - step) * 0.15, distanceToFace),
          facePoint(face, 7.5, 0.15 + (5 - step) * 0.15, distanceToFace),
          0.3,
          0.45,
          stone,
          'entrance-step'
        )
      )
    }

    out.push(
      beam(
        `Entrance ${face} - canopy`,
        facePoint(face, -7.5, 7.2, distance + 1),
        facePoint(face, 7.5, 7.2, distance + 1),
        0.5,
        2,
        frame,
        'entrance'
      )
    )
  }

  for (const x of [-43, 43]) {
    out.push(
      block(
        `Podium - rooftop lantern ${x}`,
        13,
        3.8,
        65,
        [x, 25.65, 0],
        glass,
        'roof-lantern',
        9,
        60
      )
    )
    for (let z = -30; z <= 30; z += 3) {
      out.push(
        block(
          `Podium - lantern rib ${x} ${z}`,
          13,
          0.16,
          0.12,
          [x, 29.5, z],
          frame,
          'roof-rib'
        )
      )
    }
  }

  return assembleMembers(out)
}
