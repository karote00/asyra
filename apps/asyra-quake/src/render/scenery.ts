import { replaceContents as renew } from './scene-lifetime'
import { prepareHeights } from './heights'
import { debris } from './debris'
import { disposeObject } from '@asyra/preset/spatial-engine'
import {
  CanvasTexture,
  Color,
  Mesh,
  Group,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  TubeGeometry,
  LineCurve3,
  SphereGeometry,
  RingGeometry,
  DoubleSide
} from 'three'
import {
  sites,
  levelLoss,
  fault,
  surface,
  point,
  type Point,
  tones
} from '../domain/district'
import type { Frame } from '../domain/model'
import type { Paths } from '../domain/routes'
import { span, depth, type Atlas } from './atlas'
import { buildings } from './buildings'

export function worldPoint(p: Point, stage: number, above = 0) {
  return new Vector3(p.x, surface(p, stage) + above, p.y)
}

function pipe(
  parent: Group,
  a: Vector3,
  b: Vector3,
  color: number,
  radius: number
) {
  const mesh = new Mesh(
    new TubeGeometry(new LineCurve3(a, b), 1, radius, 6, false),
    new MeshBasicMaterial({ color })
  )

  parent.add(mesh)
}

export function scenery(atlas: Atlas) {
  const root = new Group()
  const terrain = new PlaneGeometry(span, depth, 216, 158)

  terrain.rotateX(-Math.PI / 2)
  const elevations = prepareHeights(terrain.attributes.position)
  const rubble = debris()

  root.add(rubble.mesh)
  const texture = new CanvasTexture(atlas.ground)

  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  const plane = new Mesh(
    terrain,
    new MeshBasicMaterial({ map: texture, color: new Color(0xeff6ff) })
  )
  const city = buildings(atlas)
  const fracture = new Group(),
    course = new Group()
  const beacon = new Mesh(
    new RingGeometry(34, 36, 64),
    new MeshBasicMaterial({ color: 0x38ecff, side: DoubleSide })
  )

  beacon.rotation.x = -Math.PI / 2
  root.add(plane, city.group, fracture, course, beacon)
  const dot = new Mesh(
    new SphereGeometry(2.8, 10, 8),
    new MeshBasicMaterial({ color: 0xf1ffb9 })
  )

  root.add(dot)
  let phase = -1,
    prior: Paths | undefined
  let selected = -1
  let segments: Vector3[] = []
  let lastMotion = -1
  let variant = false

  function terrainState(stage: number) {
    phase = stage
    const position = terrain.attributes.position
    const row = elevations(stage)

    for (let i = 0; i < position.count; i++) {
      position.setY(i, row[i])
    }

    position.needsUpdate = true
    terrain.computeBoundingSphere()
    city.district(stage)
    renew(fracture)
    if (stage) {
      const path = Array.from({ length: 81 }, (_, i) =>
        worldPoint(point(fault(i * 8 - 320), i * 8 - 320), stage, 3.7)
      )
      // Merge the entire rupture into a single strip per stage.
      const strip = new PlaneGeometry(1, 1, 1, path.length - 1)
      const coordinates = strip.attributes.position

      path.forEach((p, i) => {
        const w = 2.1 + stage + Math.sin(i * 5) * 1.3

        coordinates.setXYZ(2 * i, p.x - w, p.y, p.z)
        coordinates.setXYZ(2 * i + 1, p.x + w, p.y, p.z)
      })
      fracture.add(
        new Mesh(
          strip,
          new MeshBasicMaterial({ color: 0xab4828, side: DoubleSide })
        )
      )
    }
  }

  function show(f: Frame) {
    const changed = phase !== f.stage

    if (changed) {
      terrainState(f.stage)
    }

    const { site, retrofit } = f.choice

    if (changed || variant !== retrofit) {
      rubble.update(f.stage, f.conditions)
    }

    const motion =
      (f.t >= 0 && f.t < 36) || (f.t >= 52 && f.t < 88) ? f.index : -1

    if (
      changed ||
      motion !== lastMotion ||
      selected !== site ||
      variant !== retrofit
    ) {
      sites.forEach((s, i) => {
        const condition = f.conditions[i],
          loss = levelLoss[condition]
        const drift =
          motion < 0
            ? 0
            : f.signals[i][Number(retrofit)].series[f.index] * 0.026
        const intact = site === i ? 0x20bde0 : 0x8bdacc
        const color = condition === 'intact' ? intact : tones[condition]

        city.place(
          i,
          surface(s, f.stage),
          s.levels * 5 * (1 - loss),
          color,
          drift + loss * 11
        )
      })
      selected = site
      variant = retrofit
      lastMotion = motion
    }

    beacon.position.copy(worldPoint(f.building, f.stage, 1.8))
    beacon.scale.setScalar(1 + Math.sin(f.t * 3) * 0.045)
    beacon.updateMatrixWorld()
    if (prior !== f.paths) {
      renew(course)
      prior = f.paths
      segments = (prior.route?.street ?? []).map((p) =>
        worldPoint(p, f.stage, 5)
      )
      for (let i = 1; i < segments.length; i++) {
        pipe(course, segments[i - 1], segments[i], 0x14f8c2, 2.2)
      }
    }

    course.visible = !f.shaking
    dot.visible = segments.length > 1 && course.visible
    if (dot.visible) {
      const v = ((f.t + 15) / 2) % (segments.length - 1),
        i = Math.floor(v)

      dot.position.lerpVectors(segments[i], segments[i + 1], v - i)
      dot.updateMatrixWorld()
    }
  }

  return {
    root,
    show,

    dispose() {
      disposeObject(root)
      texture.dispose()
      city.dispose()
    }
  }
}
