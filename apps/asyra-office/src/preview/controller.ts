import type { SpatialVector } from '@asyra/preset/spatial-contract'
import { presentReview, reviewMesh } from './presentation'
import {
  readSpatialCamera,
  type SpatialCamera,
  spatialCameraDistance,
  type SpatialLayer
} from '@asyra/preset/spatial'
import { createWall, type WallPart } from '../assets/wall'

export const REVIEW_VIEWS = [
  'Front',
  'Right',
  'Back',
  'Top',
  'Bottom',
  'Three-quarter',
  'Cap detail',
  'Distant'
] as const

export type ReviewView = (typeof REVIEW_VIEWS)[number]
export type ReviewSnapshot = Readonly<{
  view: ReviewView
  neutral: boolean
  detail: 'near' | 'distant'
  triangles: number
}>
const target: SpatialVector = [0, 1.25, 0]

export function cameraForView(view: ReviewView): SpatialCamera {
  const positions: Record<ReviewView, SpatialVector> = {
    Front: [0, 1.25, 180],
    Right: [180, 1.25, 0],
    Back: [0, 1.25, -180],
    Top: [0, 181.25, 0.001],
    Bottom: [0, -178.75, 0.001],
    'Three-quarter': [120, 86.25, 120],
    'Cap detail': [1.2, 2.65, 0.5],
    Distant: [15, 12, 25]
  }

  if (!Object.hasOwn(positions, view)) {
    throw new Error('Unknown review view')
  }

  let fov = 1

  if (view === 'Cap detail') {
    fov = 20
  }

  if (view === 'Distant') {
    fov = 35
  }

  const focus: SpatialVector = view === 'Cap detail' ? [0.42, 2.46, 0] : target
  const distance = Math.hypot(...positions[view].map((n, i) => n - focus[i]))

  return readSpatialCamera({
    kind: 'camera',
    position: positions[view],
    target: focus,
    fov,
    near: view === 'Cap detail' ? 0.02 : distance - 5,
    far: view === 'Cap detail' ? 5 : distance + 5
  })
}

/** Camera policy belongs to the preview; no mesh construction occurs here. */
export function detailForError(
  previous: 'near' | 'distant',
  projectedError: number
) {
  if (!Number.isFinite(projectedError) || projectedError < 0) {
    throw new Error('Invalid projected error')
  }

  if (previous === 'near' && projectedError < 0.4) {
    return 'distant'
  }

  if (previous === 'distant' && projectedError > 0.6) {
    return 'near'
  }

  return previous
}

export function createPreviewController(
  layer: Pick<SpatialLayer, 'submit' | 'submitCamera'>,
  dimensions: { height: number; pixelRatio: number },
  build: () => readonly WallPart[] = createWall
) {
  // This immutable construction result belongs to this session, not to each view.
  const parts = build()
  let { height, pixelRatio } = dimensions

  return presentReview(layer, {
    camera: cameraForView,

    resize(nextHeight, ratio) {
      if (height === nextHeight && pixelRatio === ratio) {
        return false
      }

      height = nextHeight
      pixelRatio = ratio

      return true
    },

    detail(view, camera, previous) {
      if (view !== 'Distant') {
        return 'near'
      }

      const error =
        (0.004 * height * pixelRatio) /
        (2 *
          Math.tan((camera.fov * Math.PI) / 360) *
          Math.max(0.001, spatialCameraDistance(camera) - 1.4))

      return detailForError(previous, error)
    },

    triangles: (detail) => (detail === 'near' ? 64 : 32),

    meshes: (detail, neutral) =>
      parts.map(({ id, descriptor: source }) => {
        const shape =
          detail === 'distant' ? source.distant?.shape : source.shape

        if (!shape) {
          throw new Error('Missing distant shape')
        }

        return {
          id,
          visible: true,
          descriptor: reviewMesh(source, {
            shape,
            instances: undefined,
            distant: undefined,
            color: neutral ? 0xb9b9b9 : source.color
          })
        }
      })
  })
}

export type PreviewController = ReturnType<typeof createPreviewController>
