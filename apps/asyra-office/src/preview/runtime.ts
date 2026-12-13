import { startSpatialHost } from '../spatial/host'
import { createPreviewController } from './controller'
import {
  createAssetReviewController,
  type ReviewAsset
} from './vegetation-controller'

export function startAssetPreview(host: HTMLElement, asset?: ReviewAsset) {
  return startSpatialHost(host, {
    defaults: [],
    backgroundColor: 0xf4f1e9,
    spatial: {
      lighting: {
        hemisphere: [0xffffff, 0xe1d8c8, 1.6],
        keyPosition: [-3, 6, 5],
        fillPosition: [4, 3, -2],
        shadowExtent: 4,
        shadowFar: 20,
        keyIntensity: 2.1,
        fillIntensity: 0.65,
        castShadows: false
      }
    },

    create(owner, layer, size) {
      const controller = asset
        ? createAssetReviewController(layer, asset, size)
        : createPreviewController(layer, size)
      const { api } = owner.defineFeature(
        'asset-preview.presentation',
        undefined,
        {
          api: {
            setView: controller.setView,
            setNeutral: controller.setNeutral
          },
          priority: 10,
          exclusive: true
        }
      )

      return {
        runtime: {
          ...api,
          getSnapshot: controller.getSnapshot,
          subscribe: controller.subscribe
        },

        resize: ({ height, width, pixelRatio }) =>
          controller.resize(height, pixelRatio, width),

        dispose: controller.dispose
      }
    }
  })
}

export type PreviewRuntime = Awaited<ReturnType<typeof startAssetPreview>>
