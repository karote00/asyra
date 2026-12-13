import { updateSpatialDescriptor } from '@asyra/preset/spatial-contract'
import type {
  SpatialCamera,
  SpatialFrame,
  SpatialLayer,
  SpatialMesh
} from '@asyra/preset/spatial'
import { definePresentation } from '../spatial/presentation'
import type { ReviewView, ReviewSnapshot } from './controller'

type Detail = ReviewSnapshot['detail']
type Meshes = SpatialFrame['meshes']
interface Review {
  camera: (view: ReviewView) => SpatialCamera
  resize: (height: number, ratio: number, width?: number) => boolean
  detail: (view: ReviewView, camera: SpatialCamera, previous: Detail) => Detail
  triangles: (detail: Detail) => number
  meshes: (detail: Detail, neutral: boolean) => Meshes
}

export function reviewMesh(
  source: SpatialMesh,
  patch: Record<string, unknown>
): SpatialMesh {
  const descriptor = updateSpatialDescriptor(source, patch)

  if (descriptor.kind !== 'mesh') {
    throw new Error('Expected review mesh')
  }

  return descriptor
}

/** Retain at most two detail levels by two appearances for the current asset. */
export function presentReview(
  layer: Pick<SpatialLayer, 'submit' | 'submitCamera'>,
  policy: Review
) {
  const initial: ReviewSnapshot = Object.freeze({
    view: 'Three-quarter',
    neutral: false,
    detail: 'near',
    triangles: policy.triangles('near')
  })
  const state = definePresentation('asset-preview.view', initial)
  const variants = new Map<string, Meshes>()
  let disposed = false
  let camera = policy.camera(initial.view)

  function assertLive() {
    if (disposed) {
      throw new Error('Asset preview is disposed')
    }
  }

  function submit(detail: Detail, neutral: boolean) {
    const key = detail + (neutral ? '-neutral' : '-original')
    let meshes = variants.get(key)

    if (!meshes) {
      meshes = policy.meshes(detail, neutral)
      variants.set(key, meshes)
    }

    layer.submit({ camera, meshes })
  }

  function update(view: ReviewView, neutral: boolean, resized = false) {
    const previous = state.getSnapshot()
    const cameraChanged = resized || view !== previous.view

    if (!cameraChanged && neutral === previous.neutral) {
      return
    }

    if (cameraChanged) {
      camera = policy.camera(view)
    }

    const detail = cameraChanged
      ? policy.detail(view, camera, previous.detail)
      : previous.detail
    const modelChanged =
      neutral !== previous.neutral || detail !== previous.detail

    if (modelChanged) {
      submit(detail, neutral)
    } else {
      layer.submitCamera(camera)
    }

    if (modelChanged || view !== previous.view) {
      state.publish(
        Object.freeze({
          view,
          neutral,
          detail,
          triangles: policy.triangles(detail)
        })
      )
    }
  }

  submit(initial.detail, initial.neutral)

  return {
    getSnapshot: state.getSnapshot,

    subscribe(listener: () => void) {
      assertLive()

      return state.subscribe(listener)
    },

    setView(view: ReviewView) {
      assertLive()
      update(view, state.getSnapshot().neutral)
    },

    setNeutral(neutral: boolean) {
      assertLive()
      update(state.getSnapshot().view, neutral)
    },

    resize(height: number, ratio: number, width?: number) {
      assertLive()
      if (
        ![height, ratio, width ?? 1].every((n) => Number.isFinite(n) && n > 0)
      ) {
        throw new Error('Invalid viewport')
      }

      if (policy.resize(height, ratio, width)) {
        const { view, neutral } = state.getSnapshot()

        update(view, neutral, true)
      }
    },

    dispose() {
      disposed = true
      variants.clear()
    }
  }
}
