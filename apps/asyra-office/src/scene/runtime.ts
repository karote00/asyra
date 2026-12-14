import { PresetDefaults } from '@asyra/preset'
import { startSpatialHost } from '../spatial/host'
import { bindCameraKeyboard } from '../ui/camera-keyboard'
import { createSceneController } from './controller'
import { loadScene } from './load-scene'
import { registerNavigation } from './navigation'

export function startReferenceScene(host: HTMLElement) {
  return startSpatialHost(host, {
    defaults: [PresetDefaults.INPUT],
    backgroundColor: 0xc9c5b5,
    spatial: {
      bloom: { strength: 0.315, radius: 8 },
      lighting: {
        hemisphere: [0xfff4df, 0xb0aa8e, 0.95],
        keyPosition: [-3, 12, 4],
        fillPosition: [6, 7, -8],
        keyColor: 0xffe6be,
        keyIntensity: 3.4,
        fillColor: 0xdce7eb,
        fillIntensity: 0.65,
        shadowExtent: 9,
        shadowFar: 30,
        castShadows: true
      }
    },

    async create(owner, layer, size) {
      const { meshes, assemblies } = await loadScene()
      const controller = createSceneController(layer, size.width / size.height)

      layer.submit({ camera: controller.getCamera(), meshes })
      const { api } = owner.defineFeature(
        'reference-scene.presentation',
        undefined,
        {
          priority: 10,
          exclusive: true,
          api: {
            overview: controller.overview,
            focusPlace: controller.focusPlace,
            follow: controller.follow,
            orbit: controller.orbit,
            zoom: controller.zoom,
            move: controller.move
          }
        }
      )
      const bindNavigation = registerNavigation(owner, api)
      const triangles = meshes.reduce(
        (sum, { descriptor }) =>
          sum +
          (descriptor.shape.kind === 'triangles'
            ? (descriptor.shape.indices.length / 3) *
              (descriptor.instances?.length ?? 1)
            : 0),
        0
      )

      return {
        runtime: {
          ...api,
          getSnapshot: controller.getSnapshot,
          subscribe: controller.subscribe,
          stats: { assemblies, draws: meshes.length, triangles }
        },

        resize: ({ width, height }) => controller.resize(width / height),

        dispose: controller.dispose,

        connect() {
          const canvas = owner.getCanvas()
          const browser = canvas?.ownerDocument.defaultView

          if (!canvas || !browser) {
            throw new Error('Missing scene input canvas')
          }

          const stopKeyboard = bindCameraKeyboard(browser, api.move, owner)
          const stopNavigation = bindNavigation(canvas)

          return () => {
            stopNavigation()
            stopKeyboard()
          }
        }
      }
    }
  })
}

export type SceneRuntime = Awaited<ReturnType<typeof startReferenceScene>>
