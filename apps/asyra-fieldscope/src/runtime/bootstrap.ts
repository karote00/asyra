import { orbitSpatialCamera, zoomSpatialCamera } from '@asyra/preset/spatial'
import { SpatialBoundsOwner } from '@asyra/preset/spatial'
import {
  continuousHarvest,
  type HarvestRun,
  type RunOptions
} from './continuous-harvest'
import { continuousOrigin } from '../engine/harvest-station'
import { separateLeaf } from '../engine/harvester-leaf'
import {
  Box3,
  Vector3,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type Object3D
} from 'three'
import { approachIndicator } from '../engine/harvester-indicator'
import type { HarvestContact } from '../engine/harvester-contact'
import {
  harvestCutPoint,
  initialSession,
  type Point,
  type Session
} from '../domain/harvester-session'
import { createHarvestClearance } from '../engine/harvester-clearance'
import { createGreenhouseDriver } from '../engine/greenhouse-driver'
import {
  loadParkedHarvester,
  loadHarvesterRig,
  type ReviewPart
} from '../engine/harvester-rig'
import {
  selectHarvestStation,
  separateHarvestFruit,
  harvestCandidates
} from '../engine/harvester-field'
import { release } from '../engine/arm-bench-view'
import { createSceneDemandWorkspace } from './scene-demand-workspace'
import { SiteGeometry } from '@asyra/fieldscope/site-geometry'
import { moveCamera, lookCamera } from '@asyra/fieldscope/camera-flight'
import {
  DEFAULT_CONFIGURATION,
  validateConfiguration,
  type FarmConfiguration
} from '@asyra/fieldscope/farm-configuration'
import core, {
  getSessionManager,
  runTransaction,
  undoWithRenderPolicy,
  redoWithRenderPolicy,
  getPropertyComponentAccessor,
  unregisterPropertyComponent
} from '@asyra/core'
import { applyPreset, PresetProfiles } from '@asyra/preset'
import type { RenderEngineProvider } from '@asyra/render-engine'
import { ThreeEngine } from '@asyra/fieldscope/three-engine'
import {
  SpatialLayer,
  SPATIAL_LAYER_NAME,
  type SpatialCamera
} from '@asyra/fieldscope/spatial-layer'
import {
  buildSiteMeshes,
  projectView,
  cameraPreset,
  fitCamera,
  INITIAL_VIEW,
  INITIAL_LAYERS,
  type ViewState,
  type CameraMode,
  type LayerId
} from '@asyra/fieldscope/site-projection'

import {
  cameraDistance,
  measureScene,
  fitScene,
  panCamera,
  setCameraDistance
} from '@asyra/fieldscope/camera-navigation'

const RuntimeKeys = { VIEW: 'farm.view', FRAME: 'farm.frame' } as const
const FeatureNames = {
  VIEW: 'farm.view.change',
  CAMERA: 'farm.camera.navigate',
  CONFIGURATION: 'farm.configuration.change',
  HISTORY: 'farm.configuration.history'
} as const

export async function bootstrap(
  host: HTMLElement,
  provider: (installation: Group) => ReturnType<RenderEngineProvider> = (
    installation
  ) =>
    new ThreeEngine({
      createDriver: () => createGreenhouseDriver(installation)
    }),
  loadMachine = loadParkedHarvester
) {
  let closed = false,
    revision = 0
  let observer: ResizeObserver | undefined
  let disposePromise: Promise<void> | undefined
  let config = validateConfiguration(DEFAULT_CONFIGURATION)
  let configurationId = ''
  const configListeners = new Set<() => void>()
  let view = INITIAL_VIEW

  const initialBounds = host.getBoundingClientRect()
  let width = Math.max(1, initialBounds.width),
    height = Math.max(1, initialBounds.height)
  let aspect = width / height
  let zoomPercent = 100
  const zoomListeners = new Set<() => void>()
  let movementSpeed = 6
  const speedListeners = new Set<() => void>()
  const listeners = new Set<() => void>()

  const assertLive = () => {
    if (closed) {
      throw new Error('Runtime is closed')
    }
  }

  const geometry = new SiteGeometry()
  let meshes = buildSiteMeshes(config, geometry)

  geometry.prepareScene(config, meshes)

  applyPreset(core, { profile: PresetProfiles.CUSTOM, defaults: [] })
  const installation = new Group()

  core.setRenderEngineProvider(() => provider(installation))
  core.defineSystemProperty(RuntimeKeys.VIEW, INITIAL_VIEW, {
    runtime: true,
    silent: true
  })
  core.defineSystemProperty(RuntimeKeys.FRAME, 0, {
    runtime: true,
    silent: true
  })

  const stationListeners = new Set<() => void>()
  let fixedStance = false
  let pairedStance = false
  let operation: Awaited<ReturnType<typeof installOperation>> | undefined
  let pending: ReturnType<typeof installOperation> | undefined
  let parked: Group | undefined

  const placeHarvester = (
    continuous?: RunOptions
  ):
    | (NonNullable<ReturnType<typeof selectHarvestStation>> & {
        continuous?: RunOptions
      })
    | undefined => {
    pending = undefined
    if (operation) {
      operation.dispose()
      operation = undefined
    }

    if (parked) {
      parked.visible = true
    }

    const station = selectHarvestStation(
      geometry.getScene(),
      config,
      view,
      fixedStance,
      pairedStance,
      continuous ? continuousOrigin : undefined
    )

    installation.visible = !!station
    if (station) {
      installation.position.set(...station.origin)
    }

    return station && { ...station, continuous }
  }

  let station = placeHarvester()
  let referenceCamera = cameraPreset(view.camera, config, station)
  let camera = referenceCamera
  const localBounds = new SpatialBoundsOwner()
  let sceneBounds = measureScene(meshes, localBounds)
  const configurationType = 'farm-configuration'

  core.definePropertyComponent({
    type: configurationType,
    defaults: { settings: DEFAULT_CONFIGURATION }
  })
  core.defineComponent({
    type: configurationType,
    idPrefix: 'farm',
    namePrefix: 'Farm',
    properties: [
      {
        name: 'settings',
        type: configurationType,
        defaultValue: DEFAULT_CONFIGURATION
      }
    ],

    renderStrategy: () => undefined
  })

  const invalidate = () => core.setSystemProperty(RuntimeKeys.FRAME, ++revision)

  const layer = new SpatialLayer(invalidate)

  core.registerRenderLayer(layer.registration)

  const submitScene = (): void =>
    layer.submit({
      meshes: projectView(operation?.meshes ?? meshes, view),
      camera: fitCamera(camera, aspect)
    })

  const sceneDemandWorkspace = createSceneDemandWorkspace(
    () => config,
    () => geometry.getScene()
  )

  const readZoom = (next: SpatialCamera) => {
    const reference = referenceCamera

    return (
      (100 *
        cameraDistance(reference) *
        Math.tan((reference.fov * Math.PI) / 360)) /
      (cameraDistance(next) * Math.tan((next.fov * Math.PI) / 360))
    )
  }

  const publishCamera = (next: SpatialCamera) => {
    camera = next
    const percent = Math.round(readZoom(next))

    if (percent !== zoomPercent) {
      zoomPercent = percent
      zoomListeners.forEach((listener) => listener())
    }

    layer.submitCamera(fitCamera(next, aspect))
  }

  async function installOperation() {
    const source = station

    if (!source) {
      throw new Error('No harvesting lane')
    }

    const specimens = new Map<ReviewPart, Object3D>()
    const rig = await loadHarvesterRig(specimens)

    if (closed || source !== station) {
      release(rig.machine)
      throw new Error('Harvest station changed')
    }

    const farm = geometry.getScene()
    const candidates = harvestCandidates(farm, source)
    let active = source
    let split = separateHarvestFruit(farm, active)
    let clearance = createHarvestClearance(farm, active, rig)
    let session = initialSession(source.target)

    rig.update(session)
    if (parked) {
      parked.visible = false
    }

    installation.add(rig.machine, split.moving, split.stem)
    const cutMarker = approachIndicator([0, 0, 0], 0.003)

    cutMarker.visible = false
    installation.add(cutMarker)
    let indicator: Group | undefined

    function clearIndicator() {
      if (indicator) {
        indicator.removeFromParent()
        release(indicator)
        indicator = undefined
        invalidate()
      }
    }

    const origin = source.origin

    function inspectPoint(
      point: Point,
      distance: number,
      fromEntrance: boolean
    ) {
      const [x, y, z] = point.map((v, i) => v + origin[i])

      publishCamera({
        ...camera,
        target: [x, y, z],
        position: fromEntrance
          ? [x - distance * 0.65, y + distance * 0.93, z - distance * 0.75]
          : [x - distance, y + distance * 0.42, z + distance * 0.62],
        fov: 43
      })
    }

    let leafTip: Mesh | undefined
    let foliage: ReturnType<typeof separateLeaf> | undefined

    function restoreLeaf() {
      if (!foliage) {
        return
      }

      clearance.releaseLeaf()
      leafTip = undefined
      foliage.moving.removeFromParent()
      release(foliage.moving)
      foliage = undefined
      submitScene()
    }

    type Sweep = NonNullable<
      ReturnType<ReturnType<typeof clearance.leafDirections>['next']>['value']
    >

    let run: HarvestRun | undefined
    const retained = new Group()

    function replace(
      target: typeof active,
      guard: typeof clearance,
      next: Session
    ) {
      clearIndicator()
      restoreLeaf()
      const replacement = separateHarvestFruit(
        farm,
        target,
        run?.inventory.harvested
      )

      split.stem.removeFromParent()
      release(split.stem)
      split.moving.removeFromParent()
      if (run && session.fruit.placed && active.selected) {
        split.moving.name = active.selected.id
        retained.add(split.moving)
      } else {
        release(split.moving)
      }

      split = replacement
      installation.add(replacement.moving, replacement.stem)
      active = target
      clearance = guard
      session = next
      submitScene()
    }

    const controller = {
      get run() {
        return run
      },

      focusBasket() {
        const [x, , z] = source.origin

        publishCamera({
          ...camera,
          target: [x, 0.8, z],
          position: [x - 0.07, 1.44, z + 0.16],
          fov: 43
        })
      },

      get retainedSources() {
        const deposited = retained.children
          .map((item) => item.name)
          .filter(Boolean)

        if (session.fruit.placed && active.selected) {
          deposited.push(active.selected.id)
        }

        return deposited
      },

      clearIndicator,
      restoreLeaf,

      flexLeaf(sweep: Sweep, amount: number) {
        if (!foliage) {
          foliage = separateLeaf(split.meshes, sweep.leaf)
          const rest = sweep.leaf.tip.clone().applyMatrix4(sweep.leaf.frame)

          clearIndicator()
          indicator = approachIndicator(rest.toArray(), 0.005)
          leafTip = new Mesh(
            new SphereGeometry(0.0016, 12, 8),
            new MeshBasicMaterial({
              color: 0xff962a,
              depthTest: false,
              depthWrite: false
            })
          )
          leafTip.renderOrder = 1003
          indicator.add(leafTip)
          installation.add(foliage.moving, indicator)
          submitScene()
          inspectPoint(sweep.contact.point, 0.24, true)
        }

        const fraction = Math.max(
          0,
          (amount - sweep.touchFraction) / (1 - sweep.touchFraction)
        )
        const offset = sweep.offset.clone().multiplyScalar(fraction)

        clearance.bendLeaf(sweep.leaf, offset, sweep.contact, sweep.arm)
        leafTip?.position
          .copy(sweep.leaf.tip)
          .add(offset)
          .applyMatrix4(sweep.leaf.frame)
        foliage.update(offset)
        invalidate()
      },

      showApproach(armIndex: number, contact?: HarvestContact) {
        clearIndicator()
        const point = contact?.point ?? session.fruit.position
        const radius = contact ? 0.017 : (active.target?.radius ?? 0.015) * 1.65

        const link =
          contact &&
          rig.machine
            .getObjectByName('arm-' + armIndex)
            ?.getObjectByName(contact.part)

        indicator = approachIndicator(point, radius, contact, link)
        installation.add(indicator)
        if (!source.paired) {
          inspectPoint(point, contact ? 0.29 : 0.42, !contact)
        }

        invalidate()
      },

      get meshes() {
        return foliage?.meshes ?? split.meshes
      },

      get clearance() {
        return clearance
      },

      candidates,

      getTarget: () => active,

      chooseFruit(id: string) {
        if (run || session.fruit.cut || session.fruit.holder !== null) {
          return session
        }

        const target = candidates.find(
          (candidate) => candidate.selected?.id === id
        )

        if (!target || target.selected === active.selected) {
          return session
        }

        const fresh = initialSession(target.target)

        replace(target, createHarvestClearance(farm, target, rig), {
          ...session,
          target: fresh.target,
          fruit: fresh.fruit
        })

        return session
      },

      specimens,

      getSession: () => session,

      update(next: Session) {
        session = next
        rig.update(next)
        split.moving.position.set(...next.fruit.position)
        split.moving.rotation.z = next.fruit.roll
        split.updateStem(next.fruit.bend)
        cutMarker.visible =
          !!next.target?.pedicel &&
          next.fruit.holder !== null &&
          !next.fruit.cut
        if (cutMarker.visible) {
          cutMarker.position.set(...harvestCutPoint(next))
        }

        invalidate()
      },

      focusContact(contact: HarvestContact) {
        inspectPoint(contact.point, 0.29, false)
      },

      focusArms() {
        const bounds = new Box3()

        for (const name of ['arm-0', 'arm-1']) {
          const arm = rig.machine.getObjectByName(name)

          if (arm) {
            bounds.expandByObject(arm)
          }
        }

        if (bounds.isEmpty()) {
          return
        }

        const center = bounds.getCenter(new Vector3())
        const radius = bounds.getSize(new Vector3()).length() / 2
        const halfAngle = Math.atan(
          Math.tan((43 * Math.PI) / 360) * Math.min(aspect, 1)
        )
        const distance = radius / Math.sin(halfAngle)
        const aisle = cameraPreset('inside', config, source)
        const eye = new Vector3(
          source.origin[0] - 0.12,
          center.y + distance * 0.28,
          center.z + Math.sign(source.cameraDepth) * distance
        )

        // Keep the camera in the clear aisle, on the greenhouse side of the end wall.
        eye.z =
          source.cameraDepth > 0
            ? Math.min(eye.z, aisle.position[2] + rig.machine.position.z)
            : Math.max(eye.z, aisle.position[2] + rig.machine.position.z)

        publishCamera({
          ...camera,
          target: center.toArray(),
          position: eye.toArray(),
          fov: 43
        })
      },

      focus(detail: boolean) {
        if (!detail) {
          publishCamera(
            cameraPreset('inside', config, {
              ...source,
              origin: [
                source.origin[0],
                source.origin[1],
                source.origin[2] + rig.machine.position.z
              ]
            })
          )

          return
        }

        const target = session.target

        if (
          session.fruit.holder !== null &&
          target?.pedicel &&
          Math.hypot(
            ...session.fruit.position.map((v, i) => v - target.center[i])
          ) < 0.02
        ) {
          const [x, y, z] = harvestCutPoint(session).map(
            (v, i) => v + origin[i]
          )

          publishCamera({
            ...camera,
            target: [x, y, z],
            position: [x - 0.15, y + 0.018, z - 0.065],
            fov: 43
          })

          return
        }

        const [x, y, z] = session.fruit.position.map(
          (v, i) => v + source.origin[i]
        )

        publishCamera({
          ...camera,
          target: [x, y, z],
          position: [x - 0.23, y + 0.12, z + 0.2],
          fov: 43
        })
      },

      dispose() {
        run?.stop()
        restoreLeaf()
        clearIndicator()
        for (const object of [
          rig.machine,
          retained,
          split.moving,
          split.stem,
          cutMarker
        ]) {
          object.removeFromParent()
          release(object)
        }
      }
    }

    if (source.continuous) {
      run = continuousHarvest(
        {
          site: farm,
          rig,
          candidates,
          getSession: controller.getSession,

          isCurrent: () =>
            !closed && source === station && geometry.isCurrentScene(farm),

          update: controller.update,

          switchSource: (target, live) => {
            if (active.selected !== target.selected) {
              replace(target, clearance, live)
            } else {
              session = live
            }
          },

          contact: (attempt) => {
            const hit = attempt?.problem?.collision

            if (hit) {
              controller.showApproach(hit.arm, hit.contact)
            } else {
              clearIndicator()
            }
          }
        },
        source.continuous
      )
      installation.add(retained)
      if (run.initial.length) {
        const template = separateHarvestFruit(farm, source)

        release(template.stem)
        for (const item of run.initial) {
          const fruit = template.moving.clone(true)

          fruit.position.set(...item.center)
          fruit.rotation.z = item.roll
          retained.add(fruit)
        }
      }
    }

    operation = controller
    submitScene()

    return controller
  }

  const readConfiguration = () => {
    const propertyId = core.getElementData(configurationId)?.props?.settings
    const property = propertyId
      ? getPropertyComponentAccessor().getPropertyById(propertyId)
      : undefined

    if (!property) {
      throw new Error('Missing canonical farm configuration')
    }

    return validateConfiguration(
      (property.save() as unknown as { settings: FarmConfiguration }).settings
    )
  }

  const publishConfiguration = (
    next: FarmConfiguration,
    prepared = buildSiteMeshes(next, geometry),
    refreshSceneDemand = true
  ) => {
    config = next
    meshes = prepared
    geometry.prepareScene(config, meshes)
    sceneBounds = measureScene(meshes, localBounds)
    station = placeHarvester()
    stationListeners.forEach((listener) => listener())
    referenceCamera = cameraPreset(view.camera, config, station)
    camera = referenceCamera
    publishCamera(camera)
    if (refreshSceneDemand) {
      sceneDemandWorkspace.refresh(config, geometry.getScene())
    }

    submitScene()
    configListeners.forEach((listener) => listener())
  }

  const configFeature = core.defineFeature(
    FeatureNames.CONFIGURATION,
    undefined,
    {
      priority: 100,
      exclusive: true,
      api: {
        apply: async (draft: FarmConfiguration) => {
          assertLive()
          // Detach the request before it enters the session queue.
          const next = validateConfiguration(draft)

          return getSessionManager().runAfterCancellingActiveSessions(
            () => core.getSystemContextSnapshot(),
            () => {
              assertLive()
              if (JSON.stringify(next) === JSON.stringify(config)) {
                return
              }

              const prepared = buildSiteMeshes(next, geometry)

              runTransaction(() =>
                core.updateElementProperties([
                  {
                    elementId: configurationId,
                    values: {
                      settings: {
                        ...next,
                        strips: next.strips.map((strip) => ({ ...strip }))
                      }
                    }
                  }
                ])
              )
              publishConfiguration(readConfiguration(), prepared)
            },
            FeatureNames.CONFIGURATION
          )
        }
      }
    }
  )
  const historyFeature = core.defineFeature(FeatureNames.HISTORY, undefined, {
    priority: 100,
    exclusive: true,
    api: {
      replay: (redo: boolean) => {
        assertLive()

        return getSessionManager().runAfterCancellingActiveSessions(
          () => core.getSystemContextSnapshot(),
          async () => {
            assertLive()
            if (redo) {
              await redoWithRenderPolicy({ mode: 'atomic' })
            } else {
              await undoWithRenderPolicy({ mode: 'atomic' })
            }

            const next = readConfiguration()

            if (JSON.stringify(next) !== JSON.stringify(config)) {
              publishConfiguration(next, undefined, false)
            }

            sceneDemandWorkspace.refresh(config, geometry.getScene())
          },
          FeatureNames.HISTORY
        )
      }
    }
  })
  const viewFeature = core.defineFeature(FeatureNames.VIEW, undefined, {
    priority: 100,
    exclusive: true,
    api: {
      change: (
        patch: Partial<ViewState> | ((current: ViewState) => Partial<ViewState>)
      ) => {
        assertLive()

        return getSessionManager().runAfterCancellingActiveSessions(
          () => core.getSystemContextSnapshot(),
          () => {
            assertLive()
            const current = core.getSystemProperty<ViewState>(RuntimeKeys.VIEW)

            if (!current) {
              throw new Error('Missing view state')
            }

            const next = {
              ...current,
              ...(typeof patch === 'function' ? patch(current) : patch)
            }

            if (
              !Number.isFinite(next.filmOpacity) ||
              next.filmOpacity < 0 ||
              next.filmOpacity > 0.65
            ) {
              throw new Error('Film opacity must be between 0 and 0.65')
            }

            if (
              !['overview', 'top', 'front', 'inside', 'joint'].includes(
                next.camera
              )
            ) {
              throw new Error('Unknown camera preset')
            }

            if (
              Object.keys(next.layers).length !==
                Object.keys(INITIAL_LAYERS).length ||
              Object.keys(INITIAL_LAYERS).some(
                (key) => typeof next.layers[key as LayerId] !== 'boolean'
              )
            ) {
              throw new Error('Invalid display layers')
            }

            core.setSystemProperty(RuntimeKeys.VIEW, next)
          },
          FeatureNames.VIEW
        )
      }
    }
  })
  const cameraFeature = core.defineFeature(FeatureNames.CAMERA, undefined, {
    priority: 50,
    exclusive: true,
    // Presentation-only camera commands consume no editable document state.
    api: {
      move: (right: number, up: number, forward: number) => {
        assertLive()
        const movementScale = movementSpeed / 1.5

        publishCamera(
          moveCamera(
            camera,
            right * movementScale,
            up * movementScale,
            forward * movementScale
          )
        )
      },

      setMovementSpeed: (speed: number) => {
        assertLive()
        if (!Number.isFinite(speed) || speed < 0.01 || speed > 60) {
          throw new Error('Movement speed must be between 0.01 and 60 m/s')
        }

        if (speed === movementSpeed) {
          return
        }

        movementSpeed = speed
        speedListeners.forEach((listener) => listener())
      },

      look: (dx: number, dy: number) => {
        assertLive()
        publishCamera(lookCamera(camera, dx, dy))
      },

      orbit: (dx: number, dy: number) => {
        assertLive()
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
          return
        }

        publishCamera(
          orbitSpatialCamera(camera, -dx * 0.006, -dy * 0.006, {
            minPolar: 0.02,
            maxPolar: Math.PI - 0.015
          })
        )
      },

      dolly: (delta: number) => {
        assertLive()
        if (!Number.isFinite(delta)) {
          return
        }

        const current = readZoom(camera)
        const next = Math.max(
          1,
          Math.min(10000, current * Math.exp(-delta * 0.001))
        )

        publishCamera(
          setCameraDistance(
            camera,
            Math.max(
              camera.near * 1.01,
              (cameraDistance(camera) * current) / next
            )
          )
        )
      },

      zoom: (delta: number) => {
        assertLive()
        if (!Number.isFinite(delta)) {
          return
        }

        const current = readZoom(camera)
        const next = Math.max(
          1,
          Math.min(10000, current * Math.exp(-delta * 0.001))
        )

        // Optical magnification keeps the camera outside the inspected surfaces.
        publishCamera(zoomSpatialCamera(camera, next / current, 150))
      },

      pan: (dx: number, dy: number) => {
        assertLive()
        publishCamera(
          panCamera(
            camera,
            dx,
            dy,
            width,
            height,
            cameraDistance(referenceCamera),
            referenceCamera.fov
          )
        )
      },

      fit: () => {
        assertLive()
        publishCamera(
          fitScene(
            { ...camera, fov: referenceCamera.fov },
            sceneBounds,
            width,
            height
          )
        )
      },

      actualSize: () => {
        assertLive()
        publishCamera(
          setCameraDistance(
            { ...camera, fov: referenceCamera.fov },
            cameraDistance(referenceCamera)
          )
        )
      },

      reset: () => {
        assertLive()
        publishCamera(referenceCamera)
      }
    }
  })
  const subscription = core
    .getSystemPropertyObservable<ViewState>(RuntimeKeys.VIEW)
    ?.subscribe((next) => {
      if (closed) {
        return
      }

      const previous = view

      view = next
      const stationChanged = previous.layers.tomatoes !== next.layers.tomatoes

      if (stationChanged) {
        station = placeHarvester()
        stationListeners.forEach((listener) => listener())
      }

      if (
        previous.camera !== next.camera ||
        (stationChanged && next.camera === 'inside')
      ) {
        referenceCamera = cameraPreset(next.camera, config, station)
        camera = referenceCamera
      }

      submitScene()
      listeners.forEach((listener) => listener())
    })

  const dispose = () => {
    if (disposePromise) {
      return disposePromise
    }

    closed = true
    sceneDemandWorkspace.close()
    installation.removeFromParent()
    release(installation)
    geometry.clear()
    localBounds.dispose()
    observer?.disconnect()
    subscription?.unsubscribe()
    stationListeners.clear()
    configListeners.clear()
    listeners.clear()
    zoomListeners.clear()
    speedListeners.clear()
    disposePromise = Promise.resolve().then(async () => {
      try {
        core.unregisterRenderLayer(SPATIAL_LAYER_NAME)
        layer.dispose()
      } finally {
        await core.resetRuntime()
        core.unregisterComponent(configurationType)
        unregisterPropertyComponent(configurationType)
        sceneDemandWorkspace.unregister()
      }
    })

    return disposePromise
  }

  try {
    const rect = host.getBoundingClientRect()

    await core.start(host, {
      width: Math.max(1, rect.width),
      height: Math.max(1, rect.height),
      backgroundColor: 0xe8ede4
    })
    core.sceneTreeInit()
    runTransaction(() => {
      configurationId = core.createElement(
        {
          type: configurationType,
          x: 0,
          y: 0,
          settings: config,
          visible: false
        },
        undefined,
        undefined,
        { undoable: false }
      )
    })
    sceneDemandWorkspace.initialize()
    submitScene()
    observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect

      if (!closed && box && box.width > 0 && box.height > 0) {
        width = box.width
        height = box.height
        aspect = width / height
        layer.submitCamera(fitCamera(camera, aspect))
        core.resizeRenderer(box.width, box.height)
      }
    })
    observer.observe(host)

    const harvesterReady = loadMachine()
      .then((machine) => {
        if (closed) {
          release(machine)

          return 'closed' as const
        }

        parked = machine
        machine.visible = !operation
        installation.add(machine)
        invalidate()

        return 'ready' as const
      })
      .catch(() => 'error' as const)

    return {
      harvesterReady,

      getScene: () => {
        assertLive()

        return geometry.getScene()
      },

      isCurrentScene: (
        scene: import('@asyra/fieldscope/site-geometry').PreparedScene
      ) => !closed && geometry.isCurrentScene(scene),

      getSceneDemandConfiguration: sceneDemandWorkspace.getConfiguration,

      setSceneDemandConfiguration: sceneDemandWorkspace.setConfiguration,
      getSceneDemand: sceneDemandWorkspace.get,
      isCurrentSceneDemand: sceneDemandWorkspace.isCurrent,
      subscribeSceneDemand: sceneDemandWorkspace.subscribe,

      getHarvestStation: () => station,

      subscribeHarvestStation(listener: () => void) {
        stationListeners.add(listener)

        return () => {
          stationListeners.delete(listener)
        }
      },

      setFixedStance(value: boolean, paired = false, continuous?: RunOptions) {
        const fruit = operation?.getSession().fruit

        if (
          (value === fixedStance && paired === pairedStance && !continuous) ||
          (!operation?.run?.get().ended &&
            (fruit?.cut || fruit?.holder != null))
        ) {
          return
        }

        fixedStance = value
        pairedStance = value && paired
        station = placeHarvester(continuous)
        stationListeners.forEach((listener) => listener())
        referenceCamera = cameraPreset('inside', config, station)
        publishCamera(referenceCamera)
        submitScene()
      },

      operate: () => (pending ??= installOperation()),

      getConfiguration: () => config,

      subscribeConfiguration: (listener: () => void) => {
        configListeners.add(listener)

        return () => {
          configListeners.delete(listener)
        }
      },

      setConfiguration: configFeature.api.apply,

      undo: () => historyFeature.api.replay(false),

      redo: () => historyFeature.api.replay(true),

      getUndoDepth: () => core.getUndoHistoryDepth(),

      getView: () => view,

      getZoom: () => zoomPercent,

      getMovementSpeed: () => movementSpeed,

      subscribeMovementSpeed: (listener: () => void) => {
        assertLive()
        speedListeners.add(listener)

        return () => {
          speedListeners.delete(listener)
        }
      },

      setMovementSpeed: cameraFeature.api.setMovementSpeed,

      subscribeZoom: (listener: () => void) => {
        assertLive()
        zoomListeners.add(listener)

        return () => {
          zoomListeners.delete(listener)
        }
      },

      subscribe: (listener: () => void) => {
        assertLive()
        listeners.add(listener)

        return () => {
          listeners.delete(listener)
        }
      },

      setLayer: (key: Exclude<LayerId, 'base'>, visible: boolean) =>
        viewFeature.api.change((current) => ({
          layers: { ...current.layers, [key]: visible }
        })),

      setOpacity: (filmOpacity: number) =>
        viewFeature.api.change({ filmOpacity }),

      setCamera: async (mode: CameraMode) => {
        await viewFeature.api.change({ camera: mode })
        cameraFeature.api.reset()
      },

      move: cameraFeature.api.move,
      look: cameraFeature.api.look,
      pan: cameraFeature.api.pan,
      fit: cameraFeature.api.fit,
      actualSize: cameraFeature.api.actualSize,
      orbit: cameraFeature.api.orbit,
      zoom: cameraFeature.api.zoom,
      dolly: cameraFeature.api.dolly,
      dispose
    }
  } catch (error) {
    await dispose()
    throw error
  }
}

export type FarmRuntime = Awaited<ReturnType<typeof bootstrap>>
