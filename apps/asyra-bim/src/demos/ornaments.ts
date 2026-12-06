import { admitMember, type Member } from '../domain/member.js'
import { member, between, beam, facePoint } from './members.js'

/** Open scrollwork and pendant fittings, proportioned from the finished facade. */
export function cloudMedallion(
  out: Member[],
  name: string,
  face: number,
  y: number,
  depth: number
): void {
  const frame = 0x93aaa7,
    dark = 0x355c62

  const ring = (
    label: string,
    u: number,
    dy: number,
    radius: number,
    thickness: number
  ) => {
    const position = facePoint(face, u, y + dy, depth)
    const orientation = between(
      'Ring axis',
      position,
      facePoint(face, u, y + dy, depth + 1),
      0.1,
      frame
    )

    out.push(
      admitMember({
        ...member(
          `${name} - ${label}`,
          'ornament',
          {
            kind: 'ring',
            radius,
            innerRadius: radius - thickness,
            height: 0.18,
            tolerance: 0.0002
          },
          position,
          frame
        ),
        rotation: orientation.rotation
      })
    )
  }

  ring('central scroll', 0, 0.4, 1.05, 0.16)
  ring('left scroll', -1.1, 0, 0.7, 0.14)
  ring('right scroll', 1.1, 0, 0.7, 0.14)
  ring('pendant', 0, -2.6, 0.38, 0.14)
  for (const side of [-1, 1]) {
    out.push(
      beam(
        `${name} - stem ${side}`,
        facePoint(face, side * 0.16, y - 0.55, depth),
        facePoint(face, side * 0.16, y - 2.3, depth),
        0.11,
        0.18,
        frame,
        'ornament'
      )
    )
    out.push(
      beam(
        `${name} - inset ${side}`,
        facePoint(face, side * 1.15, y - 0.65, depth - 0.04),
        facePoint(face, side * 0.4, y - 0.65, depth - 0.04),
        0.12,
        0.12,
        dark,
        'ornament'
      )
    )
  }
}
