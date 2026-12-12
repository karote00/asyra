import core from '@asyra/core'
import { SpatialLayer, type SpatialCamera } from '@asyra/preset/spatial'
import { ThreeEngine } from '@asyra/preset/spatial-engine'
import { WebGLRenderer, Scene, FogExp2, Vector3 } from 'three'
import { sites, levelLoss, clamp, type Point } from '../domain/district'
import type { Frame } from '../domain/model'
import type { Atlas } from './atlas'
import { scenery, worldPoint } from './scenery'
import { gestures } from '../runtime/gestures'
import { configure } from '../runtime/surface'
import { t } from '../i18n/text'

export function createCity(
  host: HTMLElement,
  labels: HTMLElement,
  atlas: Atlas,
  select: (i: number) => void
) {
  const invalidate = configure()
  const spatial = new SpatialLayer(invalidate)
  const scene = scenery(atlas)
  let yaw = 0.34,
    tilt = 0.87,
    distance = 690
  let frame: Frame | undefined
  let dirty = true,
    initialized = false
  const buttons = sites.map((s, i) => {
    const button = document.createElement('button')

    button.textContent = s.id + '  ' + t(s.name)
    button.onclick = () => select(i)
    labels.append(button)

    return button
  })
  const projected = new Vector3()
  let width = 1,
    height = 1

  function driver() {
    const renderer = new WebGLRenderer({ antialias: true })
    const render = renderer.render.bind(renderer)

    renderer.render = (source, camera) => {
      const main = source instanceof Scene && 'isPerspectiveCamera' in camera

      if (main && source instanceof Scene && scene.root.parent !== source) {
        source.add(scene.root)
        source.fog = new FogExp2(0xb6ceda, 0.00067)
      }

      render(source, camera)
      if (main && frame && dirty) {
        const f = frame

        buttons.forEach((button, i) => {
          const site = sites[i]

          projected
            .copy(
              worldPoint(
                site,
                f.stage,
                site.levels * 5 * (1 - levelLoss[f.conditions[i]]) + 5
              )
            )
            .project(camera)
          const x = ((1 + projected.x) * width) / 2,
            y = ((1 - projected.y) * height) / 2

          button.hidden =
            x < 18 || x > width - 18 || y < 26 || y > height || projected.z > 1
          button.style.left = x + 'px'
          button.style.top = y + 'px'
          button.dataset.selected = String(f.choice.site === i)
          button.dataset.condition = f.conditions[i]
        })
        dirty = false
      }
    }

    return renderer
  }

  core.setRenderEngineProvider(() => new ThreeEngine({ createDriver: driver }))
  core.registerRenderLayer(spatial.registration)

  function aim() {
    if (!frame) {
      return
    }

    dirty = true
    const ratio = clamp((760 - distance) / 480, 0, 1)
    const x = -50 + (frame.building.x + 50) * ratio,
      y = -5 + (frame.building.y + 5) * ratio
    const d = distance * Math.max(1, (1.36 * height) / width)
    const dx = d * Math.sin(yaw) * Math.cos(tilt),
      dz = d * Math.cos(yaw) * Math.cos(tilt)
    const camera: SpatialCamera = {
      kind: 'camera',
      position: [x + dx, 14 + d * Math.sin(tilt), y + dz],
      target: [x, 14, y],
      fov: 38,
      near: 1,
      far: 2600
    }

    if (initialized) {
      spatial.submitCamera(camera)
    } else {
      spatial.submit({ camera, meshes: [] })
    }

    initialized = true
    invalidate()
  }

  function zoom(delta: number) {
    distance = clamp(distance * delta, 255, 920)
    aim()
  }

  const release = gestures(
    host,
    (start) => {
      const a = yaw,
        b = tilt

      function move(p: Point) {
        yaw = a - (p.x - start.x) * 0.009
        tilt = clamp(b + (p.y - start.y) * 0.006, 0.32, 1.48)
        aim()
      }

      return {
        move,
        end: move,

        cancel() {
          yaw = a
          tilt = b
          aim()
        }
      }
    },
    (delta) => zoom(Math.exp(delta * 0.0018))
  )

  return {
    show(next: Frame) {
      const change =
        !frame ||
        frame.choice.site !== next.choice.site ||
        frame.stage !== next.stage ||
        frame.choice.retrofit !== next.choice.retrofit

      scene.show(next)
      frame = next
      if (change) {
        aim()
      } else {
        invalidate()
      }
    },

    camera(op: 'near' | 'far' | 'reset') {
      if (op === 'reset') {
        distance = 690
        tilt = 0.87
        yaw = 0.34
        aim()
      } else {
        zoom(op === 'near' ? 0.8 : 1.25)
      }
    },

    resize(size: { width: number; height: number }) {
      width = size.width
      height = size.height
      aim()
    },

    dispose() {
      release()
      buttons.forEach((b) => b.remove())
      scene.dispose()
      spatial.dispose()
    }
  }
}
