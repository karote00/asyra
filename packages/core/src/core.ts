import type {
  EVENT_OPTIONS,
  SceneTreeRawData,
  CoreRawData,
  PropertySchema,
  PositionData
} from '@asyra/utils'
import { isRecord, idCounter } from '@asyra/utils'
import factory, {
  Factory,
  type SharedPublication,
  type FactoryMutationDeliverySequence
} from '@asyra/factory'
import inputSystem, {
  InputSystem,
  type InputEventCombo
} from '@asyra/input-system'
import sceneTree, {
  connectPropertyProjection,
  componentRegistry,
  SceneTree,
  type Group
} from '@asyra/scene-tree'
import props, {
  commitDeclarativePropertyTypeDefinition,
  getDeclarativePropertyTypeDefinition,
  PropsManager,
  registerPropertySchema,
  registerPropertyComponent,
  unregisterPropertyRegistration,
  PropertyTypeDefinitionError,
  type PropertyTypeDefinition
} from '@asyra/props-manager'
import type { PropertyRegistrationScope } from '@asyra/props-manager'
import * as sharedFeatures from '@asyra/feature-system'
import {
  createFeatureSystem,
  type FeatureSystem,
  type FeatureAPI,
  type FeatureDefinition,
  type FeatureKeyMap
} from '@asyra/feature-system'
import selection, { SelectionManager } from '@asyra/selection'
import systemContext, { SystemContext } from '@asyra/system-context'
import type { FeatureSystemAPIs } from './types/feature-system.js'
import render, {
  Render,
  RenderAdapter,
  MissingRenderEngineProviderError,
  IRenderer,
  RenderOptions,
  RenderResult,
  getRenderProjection,
  resetSharedRenderRuntime,
  beginSharedRenderRuntime,
  type RenderEngineProviderCleanup,
  type RenderStrategy
} from '@asyra/render'
import type { RenderEngineProvider } from '@asyra/render-engine'
import sharedUI, { UIContext } from '@asyra/ui-context'
import {
  type DocumentLoadSource,
  type IPersistenceProvider,
  type SaveHook,
  type LoadHook
} from '@asyra/persistence'
import {
  EventTypes,
  type AllEvent,
  type SceneTreeChangedEvent,
  subscribeToAppliedEventBatches,
  type EventDefinition,
  type EventRegistration,
  eventRegistry,
  createEventRegistry,
  fileLoadComplete,
  runTransaction,
  runWithTransactionOwner,
  runInTransactionReplayMode,
  settleCooperativeRenderSlice
} from '@asyra/reactive-events'
import type { Subscription } from 'rxjs'
import {
  CoreRuntimeLifetime,
  CoreRuntimeResetError,
  type CoreRuntimeState
} from './runtime-lifetime.js'

import {
  CoreAPIs,
  ElementSelectionActionAPIs,
  InputSystemAPIs,
  RenderAPIs,
  SceneTreeAPIs,
  UIContextAPIs,
  SystemManagedPropertyAPIs
} from './types/index.js'
import { createAPIs } from './apis/index.js'
import type {
  LoadDiagnosticsHook,
  LoadValidationDiagnostic
} from './types/load-validation.js'
import type {
  ApplyRemoteCanonicalChangeSlicesInput,
  CoreCollaborationBridge,
  CoreCollaborationSession
} from './types/app-runtime.js'
import {
  LOAD_HOOK_EXECUTION_ERROR_CODES,
  LoadHookExecutionError
} from './types/load-migration.js'
import type { DataChannelObserverRegistration } from './data-channel-observer.js'
import * as dataChannelObserver from './data-channel-observer.js'
import {
  definePropertyComponent as definePropertyComponentRuntime,
  definePropertyChildRelation as definePropertyChildRelationRuntime,
  getPropertyChildRelations as getPropertyChildRelationsRuntime,
  removePropertyChildRelation as removePropertyChildRelationRuntime,
  type PropertyChildRelationMetadata,
  type PropertyComponentDefinition
} from './define-property-component.js'
import type { PropertyChildRelationDefinition } from '@asyra/props-manager'
import {
  defineComponent as defineComponentRuntime,
  defineComponentPropertyRelationForSceneTree as defineComponentPropertyRelationRuntime,
  getComponentPropertyRelations as getComponentPropertyRelationsRuntime,
  removeComponentPropertyRelationForSceneTree as removeComponentPropertyRelationRuntime,
  unregisterComponent as unregisterComponentRuntime,
  unregisterComponentGraphRegistration,
  type ComponentDefinition,
  type ComponentPropertyRelationMetadata,
  type UnregisterComponentOptions,
  type UnregisterComponentResult
} from './define-component.js'
import {
  RegistrationGraph,
  RegistrationRelationError,
  type RegistrationGraphOperation,
  type RegistrationDefinitionMetadata,
  type RegistrationNodeMetadata,
  type RegistrationRef,
  type RegistrationRelationMetadata,
  type RelationOperationSuccess,
  type UnregisterRegistrationSuccess
} from '@asyra/utils'

import {
  validatePropertyAlias,
  validatePropertyChild,
  validatePropertyRelations
} from './property-relations.js'

interface CoreDeps {
  eventRegistry?: typeof eventRegistry
  featureSystem?: FeatureSystem
  uiContext?: UIContext
  inputSystem: InputSystem
  factory: Factory
  dataChannelObservers?: dataChannelObserver.DataChannelObserverRegistry
  props: PropsManager
  render: Render
  sceneTree: SceneTree
  selection: SelectionManager
  systemContext: SystemContext
}

const DEFAULT_VERSION = '1.0.0'
const DATA_VERSION = '1.0.0'
const INLINE_COMPONENT_RENDER_RELATION = 'component-owner'
let didWarnAboutSetPersistence = false
const EMPTY_SCENE_TREE_DATA: SceneTreeRawData = {
  workspace: '',
  workspaceList: [],
  elements: {}
}

const cloneSerializationSnapshot = (data: CoreRawData): CoreRawData => {
  if (typeof globalThis.structuredClone === 'function') {
    return globalThis.structuredClone(data)
  }

  return JSON.parse(JSON.stringify(data)) as CoreRawData
}

const cloneLoadObservation = <T>(value: T): T => {
  if (typeof globalThis.structuredClone === 'function') {
    return globalThis.structuredClone(value)
  }

  return JSON.parse(JSON.stringify(value)) as T
}

class Core implements CoreAPIs {
  version: string = DEFAULT_VERSION

  private readonly defaultRenderer: IRenderer

  private renderer: IRenderer

  private renderEngineProviderToken: symbol | null = null

  private loadSource: DocumentLoadSource | null = null

  private saveHooks: SaveHook[] = []

  private loadHooks: LoadHook[] = []

  private loadDiagnosticsHooks: LoadDiagnosticsHook[] = []

  private startupPhase: 'initial' | 'starting' | 'ready' | 'failed' = 'initial'

  private propertyTypeRedefinitionInProgress = false

  private readonly elementLifetimeTokens = new WeakMap<object, object>()

  private readonly redefinedPropertyTypes = new Set<string>()

  private readonly dataChannelObservers: dataChannelObserver.DataChannelObserverRegistry

  private readonly registrationGraph = new RegistrationGraph({
    isCompositionOpen: () => this.isCompositionOpen()
  })

  private collaborationSession: CoreCollaborationSession | null = null

  private collaborationDestroyPromise: Promise<void> | null = null

  private readonly lifetime = new CoreRuntimeLifetime()

  private readonly runtimeFacade: Core

  private runtimeResetPromise: Promise<Core> | null = null

  private readonly runtimeCleanups = new Map<
    string,
    () => void | Promise<void>
  >()

  private readonly ownedEvents = new Map<string, EventRegistration>()

  private readonly ownedEventSubscriptions = new Set<Subscription>()

  private attachedCanvas: HTMLCanvasElement | null = null

  setupInputSystem!: InputSystemAPIs['setupInputSystem']

  getElementChangesInBounds!: RenderAPIs['getElementChangesInBounds']

  getElementIdsInBounds!: RenderAPIs['getElementIdsInBounds']

  suspendElementPresentation!: RenderAPIs['suspendElementPresentation']

  measureText!: RenderAPIs['measureText']

  measureElementContentBounds!: RenderAPIs['measureElementContentBounds']

  captureElementSnapshot!: RenderAPIs['captureElementSnapshot']

  initRender!: RenderAPIs['initRender']

  renderIsReady!: RenderAPIs['renderIsReady']

  registerRenderLayer!: RenderAPIs['registerRenderLayer']

  unregisterRenderLayer!: RenderAPIs['unregisterRenderLayer']

  setRenderLayerOrder!: RenderAPIs['setRenderLayerOrder']

  createRenderGradientFillStyle!: RenderAPIs['createRenderGradientFillStyle']

  createEvenOddFillStyle!: RenderAPIs['createEvenOddFillStyle']

  createMeshProjection!: RenderAPIs['createMeshProjection']

  registerRenderInteractionTargets!: RenderAPIs['registerRenderInteractionTargets']

  updateRenderInteractionTarget!: RenderAPIs['updateRenderInteractionTarget']

  unregisterRenderInteractionTarget!: RenderAPIs['unregisterRenderInteractionTarget']

  clearRenderInteractionTargets!: RenderAPIs['clearRenderInteractionTargets']

  registerRenderInteractionHandler!: RenderAPIs['registerRenderInteractionHandler']

  unregisterRenderInteractionHandler!: RenderAPIs['unregisterRenderInteractionHandler']

  propsLoadData!: CoreAPIs['propsLoadData']

  propsSaveData!: CoreAPIs['propsSaveData']

  preflightRestoreProperties!: CoreAPIs['preflightRestoreProperties']

  applyRestoreProperties!: CoreAPIs['applyRestoreProperties']

  updatePropertyComponents!: CoreAPIs['updatePropertyComponents']

  readElementPropertyTargets!: CoreAPIs['readElementPropertyTargets']

  updateElementPropertyTargets!: CoreAPIs['updateElementPropertyTargets']

  updateSharedPropertySources!: CoreAPIs['updateSharedPropertySources']

  resetElementPropertyOverrides!: CoreAPIs['resetElementPropertyOverrides']

  detachElementPropertyTargets!: CoreAPIs['detachElementPropertyTargets']

  shareElementPropertyTargets!: CoreAPIs['shareElementPropertyTargets']

  syncComputedToProperty!: CoreAPIs['syncComputedToProperty']

  updateElementProperties!: CoreAPIs['updateElementProperties']

  patchElementProperties!: CoreAPIs['patchElementProperties']

  applyCanonicalChanges!: CoreAPIs['applyCanonicalChanges']

  isTransactionBoundaryIdle!: CoreAPIs['isTransactionBoundaryIdle']

  startHistoryGroup!: CoreAPIs['startHistoryGroup']

  updateHistoryGroup!: CoreAPIs['updateHistoryGroup']

  endHistoryGroup!: CoreAPIs['endHistoryGroup']

  getHistoryGroupStatus!: CoreAPIs['getHistoryGroupStatus']

  sceneTreeInit!: SceneTreeAPIs['sceneTreeInit']

  sceneTreeLoadData!: SceneTreeAPIs['sceneTreeLoadData']

  sceneTreeSaveData!: SceneTreeAPIs['sceneTreeSaveData']

  createElement!: SceneTreeAPIs['createElement']

  createElementInParent!: SceneTreeAPIs['createElementInParent']

  createElementsInParent!: SceneTreeAPIs['createElementsInParent']

  createElementsInParentFromCanonicalData!: SceneTreeAPIs['createElementsInParentFromCanonicalData']

  getElementComputedData!: SceneTreeAPIs['getElementComputedData']

  moveElements!: SceneTreeAPIs['moveElements']

  applyHierarchyMoves!: SceneTreeAPIs['applyHierarchyMoves']

  applyElementDataChanges!: SceneTreeAPIs['applyElementDataChanges']

  removeSubtrees!: SceneTreeAPIs['removeSubtrees']

  removeSubtree!: SceneTreeAPIs['removeSubtree']

  removeSubtreeFromCanonicalData!: SceneTreeAPIs['removeSubtreeFromCanonicalData']

  removeElementsFromCanonicalData!: SceneTreeAPIs['removeElementsFromCanonicalData']

  preflightRestoreSubtree!: SceneTreeAPIs['preflightRestoreSubtree']

  applyRestoreSubtree!: SceneTreeAPIs['applyRestoreSubtree']

  updateLocalComputedData!: SceneTreeAPIs['updateLocalComputedData']

  patchLocalComputedData!: SceneTreeAPIs['patchLocalComputedData']

  projectLocalComputedDataFromPropertyIds!: SceneTreeAPIs['projectLocalComputedDataFromPropertyIds']

  getAllElementsBounds!: SceneTreeAPIs['getAllElementsBounds']

  isContainerType!: SceneTreeAPIs['isContainerType']

  beginSelectionPreview!: ElementSelectionActionAPIs['beginSelectionPreview']

  selectByChannel!: ElementSelectionActionAPIs['selectByChannel']

  selectElements!: ElementSelectionActionAPIs['selectElements']

  selectVectorPoints!: ElementSelectionActionAPIs['selectVectorPoints']

  selectVectorSegments!: ElementSelectionActionAPIs['selectVectorSegments']

  getSessionManager!: FeatureSystemAPIs['getSessionManager']

  getFeatureInteraction!: FeatureSystemAPIs['getFeatureInteraction']

  updateFeatureInteraction!: FeatureSystemAPIs['updateFeatureInteraction']

  invokeFeatureTask!: FeatureSystemAPIs['invokeFeatureTask']

  cancelFeatureTask!: FeatureSystemAPIs['cancelFeatureTask']

  defineUIProperty!: UIContextAPIs['defineUIProperty']

  registerUIProperty!: UIContextAPIs['registerUIProperty']

  getUIProperty!: UIContextAPIs['getUIProperty']

  setUIProperty!: UIContextAPIs['setUIProperty']

  getUIPropertySubject!: UIContextAPIs['getUIPropertySubject']

  onUIPropertyChange!: UIContextAPIs['onUIPropertyChange']

  defineSystemProperty!: SystemManagedPropertyAPIs['defineSystemProperty']

  registerSystemProperty!: SystemManagedPropertyAPIs['registerSystemProperty']

  getSystemProperty!: SystemManagedPropertyAPIs['getSystemProperty']

  setSystemProperty!: SystemManagedPropertyAPIs['setSystemProperty']

  getSystemPropertyObservable!: SystemManagedPropertyAPIs['getSystemPropertyObservable']

  hasSystemProperty!: SystemManagedPropertyAPIs['hasSystemProperty']

  unregisterSystemProperty!: SystemManagedPropertyAPIs['unregisterSystemProperty']

  /**
   * @deprecated App code must use the public Core facade. This dependency
   * container remains temporarily available only for compatibility while
   * package integrations migrate.
   */
  readonly deps: CoreDeps & {
    eventRegistry: typeof eventRegistry
    featureSystem: FeatureSystem
    uiContext: UIContext
  }

  constructor(deps: CoreDeps) {
    this.deps = {
      ...deps,
      eventRegistry: deps.eventRegistry ?? createEventRegistry(),
      featureSystem:
        deps.featureSystem ??
        createFeatureSystem(() => deps.factory.getTransactionOwner()),
      uiContext: deps.uiContext ?? new UIContext()
    }
    this.defaultRenderer = new RenderAdapter(deps.render)
    this.renderer = this.defaultRenderer
    this.dataChannelObservers =
      deps.dataChannelObservers ??
      new dataChannelObserver.DataChannelObserverRegistry(deps.factory)
    const apis = createAPIs(
      deps.sceneTree,
      deps.render,
      deps.selection,
      deps.props,
      deps.factory,
      deps.inputSystem,
      deps.systemContext,
      this.deps.uiContext,
      this.deps.featureSystem
    )

    Object.assign(this, apis as CoreAPIs)

    const registerLayer = this.registerRenderLayer

    this.registerRenderLayer = (registration, options) => {
      this.assertCompositionOpen('register-node')
      registerLayer(registration, options)
    }

    const unregisterLayer = this.unregisterRenderLayer

    this.unregisterRenderLayer = (name) => {
      this.assertResourceReleaseAllowed()

      return unregisterLayer(name)
    }

    const setSystemProperty = this.setSystemProperty

    this.setSystemProperty = ((key, value) => {
      setSystemProperty(key, value)
      deps.render.requestRender()
    }) as SystemManagedPropertyAPIs['setSystemProperty']

    const registerSystemProperty = this.registerSystemProperty

    this.registerSystemProperty = (key, value, options) => {
      this.assertCompositionOpen('register-node')

      return registerSystemProperty(key, value, options)
    }

    this.defineSystemProperty = this.registerSystemProperty
    const unregisterSystemProperty = this.unregisterSystemProperty

    this.unregisterSystemProperty = ((key) => {
      this.assertCompositionOpen('unregister-registration')

      return unregisterSystemProperty(key)
    }) as SystemManagedPropertyAPIs['unregisterSystemProperty']

    const defineUIProperty = this.defineUIProperty
    const registerUIProperty = this.registerUIProperty

    this.defineUIProperty = ((key, config) => {
      this.assertCompositionOpen('register-node')
      const source = { kind: 'ui-property', key }

      if (
        this.registrationGraph.getRegistration(source) ||
        this.deps.uiContext.registry.getAllPropertyKeys().includes(key)
      ) {
        this.registrationConflict(
          source,
          `[PropertyRegistry] Property "${key}" is already registered`
        )
      }

      this.preflightRegistrationDefinition(source, config.registration)
      defineUIProperty(key, config)
      this.ensureUIPropertyNode(key, config.registration)
      this.defineRegistrationRelations(source, config.registration)
    }) as UIContextAPIs['defineUIProperty']
    this.registerUIProperty = ((key, config) => {
      this.assertCompositionOpen('register-node')
      const source = { kind: 'ui-property', key }

      if (
        this.registrationGraph.getRegistration(source) ||
        this.deps.uiContext.registry.getAllPropertyKeys().includes(key)
      ) {
        this.registrationConflict(
          source,
          `[PropertyRegistry] Property "${key}" is already registered`
        )
      }

      this.preflightRegistrationDefinition(source, config.registration)
      registerUIProperty(key, config)
      this.ensureUIPropertyNode(key, config.registration)
      this.defineRegistrationRelations(source, config.registration)
    }) as UIContextAPIs['registerUIProperty']
    this.registerRuntimeCleanup(
      'scene-tree:property-projection',
      connectPropertyProjection(deps.props, deps.sceneTree)
    )
    this.runtimeFacade = this.lifetime.facade(this)

    return this.runtimeFacade
  }

  getRuntimeState(): CoreRuntimeState {
    return this.lifetime.state
  }

  registerRuntimeCleanup(
    key: string,
    cleanup: () => void | Promise<void>
  ): () => void {
    this.lifetime.assertActive()
    if (!key.trim() || this.runtimeCleanups.has(key)) {
      throw new Error(
        `Core runtime cleanup key is empty or already registered: "${key}"`
      )
    }

    this.runtimeCleanups.set(key, cleanup)
    let registered = true

    return () => {
      if (!registered) {
        return
      }

      registered = false
      if (this.runtimeCleanups.get(key) === cleanup) {
        this.runtimeCleanups.delete(key)
      }
    }
  }

  /** Terminal handoff; the App must stop admission and call outside Feature work. */
  resetRuntime(): Promise<Core> {
    if (this.runtimeResetPromise) {
      return this.runtimeResetPromise
    }

    try {
      this.lifetime.assertResetReady()
    } catch (error) {
      return Promise.reject(error)
    }

    this.lifetime.state = 'quiescing'

    let complete: (next: Core) => void = () => undefined

    let fail: (cause: unknown) => void = () => undefined

    this.runtimeResetPromise = new Promise<Core>((resolve, reject) => {
      complete = resolve
      fail = reject
    })
    // Install the shared result before abort/disposal callbacks can reenter.
    void this.performRuntimeReset().then(complete, fail)

    return this.runtimeResetPromise
  }

  private async performRuntimeReset(): Promise<Core> {
    let phase = 'quiescence'

    try {
      const settle = (operation: () => void | Promise<void>) => {
        try {
          return Promise.resolve(operation())
        } catch (error) {
          return Promise.reject(error)
        }
      }

      const session = this.collaborationSession

      this.collaborationSession = null
      const quiescence = await Promise.allSettled([
        settle(() =>
          this.deps.featureSystem.disposeFeatureSystem(() =>
            this.getSystemContextSnapshot()
          )
        ),
        settle(() => this.collaborationDestroyPromise ?? session?.dispose())
      ])

      await this.lifetime.drain()
      for (const result of quiescence) {
        if (result.status === 'rejected') {
          throw result.reason
        }
      }

      this.lifetime.state = 'retiring'
      this.renderEngineProviderToken = null

      const retire = (owner: string, operation: () => void) => {
        phase = owner
        operation()
      }

      retire('observers', () => this.dataChannelObservers.resetRuntime())
      retire('events', () => this.retireOwnedEvents())
      retire('input', () => this.deps.inputSystem.resetRuntime())
      retire('render', () => {
        if (this.renderer !== this.defaultRenderer) {
          this.renderer.destroy()
        }

        this.deps.render.resetRuntime()
        this.attachedCanvas?.remove()
        this.attachedCanvas = null
      })
      retire('shared-render', () => resetSharedRenderRuntime(this.deps.render))
      retire('factory', () => this.deps.factory.resetRuntime())
      retire('scene', () => this.deps.sceneTree.resetRuntime())
      retire('props', () => this.deps.props.resetRuntime())
      retire('selection', () => this.deps.selection.resetRuntime())
      retire('system-context', () => this.deps.systemContext.resetRuntime())
      retire('ui-context', () => this.deps.uiContext.registry.resetRuntime())
      retire('registrations', () => this.registrationGraph.disposeRuntime())
      phase = 'composition'
      const cleanups = [...this.runtimeCleanups.values()].reverse()

      this.runtimeCleanups.clear()
      const failures: unknown[] = []

      this.lifetime.cleanupActive = true
      try {
        for (const cleanup of cleanups) {
          try {
            await cleanup()
          } catch (error) {
            failures.push(error)
          }
        }
      } finally {
        this.lifetime.cleanupActive = false
      }

      if (failures.length > 0) {
        throw failures[0]
      }

      this.loadSource = null
      this.saveHooks = []
      this.loadHooks = []
      this.loadDiagnosticsHooks = []
      this.redefinedPropertyTypes.clear()
      phase = 'successor'
      const successor = new Core({
        ...this.deps,
        dataChannelObservers: this.dataChannelObservers
      })

      this.deps.featureSystem.beginFeatureSystemRuntime()
      beginSharedRenderRuntime(this.deps.render)
      this.lifetime.state = 'retired'
      if (core === this.runtimeFacade) {
        core = successor
      }

      return successor
    } catch (cause) {
      this.lifetime.state = 'failed'
      if (phase === 'successor') {
        // A failed begin must not leave a newly opened Feature queue accepting work.
        await Promise.resolve(
          this.deps.featureSystem.disposeFeatureSystem(() =>
            this.getSystemContextSnapshot()
          )
        ).catch(() => undefined)
      }

      throw new CoreRuntimeResetError(phase, cause)
    }
  }

  private retireOwnedEvents(): void {
    const subscriptions = [...this.ownedEventSubscriptions]

    this.ownedEventSubscriptions.clear()
    const events = [...this.ownedEvents]

    this.ownedEvents.clear()
    const failures: unknown[] = []

    for (const subscription of subscriptions) {
      try {
        subscription.unsubscribe()
      } catch (error) {
        failures.push(error)
      }
    }

    for (const [name, registration] of events) {
      try {
        if (this.deps.eventRegistry.get(name) === registration) {
          this.deps.eventRegistry.unregister(name)
        }
      } catch (error) {
        failures.push(error)
      }
    }

    if (failures.length > 0) {
      throw failures[0]
    }
  }

  /** Set an advanced full renderer replacement before startup. */
  setRenderer(renderer: IRenderer): void {
    this.assertRendererConfigurable('register-node')
    this.renderer = renderer
  }

  destroyRenderer(): void {
    this.renderer.destroy()
  }

  registerCollaborationSession(session: CoreCollaborationSession): void {
    if (
      !session ||
      typeof session.prepare !== 'function' ||
      typeof session.activate !== 'function' ||
      typeof session.dispose !== 'function'
    ) {
      throw new Error(
        'Core collaboration session must implement prepare, activate, and dispose'
      )
    }

    if (this.collaborationSession) {
      throw new Error('Core collaboration session is already registered')
    }

    this.collaborationSession = session
  }

  async destroy(): Promise<void> {
    if (this.collaborationDestroyPromise) {
      return this.collaborationDestroyPromise
    }

    const session = this.collaborationSession

    this.collaborationSession = null
    const destroying = (async () => {
      try {
        await session?.dispose()
      } finally {
        try {
          this.deps.inputSystem.detachBrowserHost()
        } finally {
          this.renderer.destroy()
        }
      }
    })()

    this.collaborationDestroyPromise = destroying.finally(() => {
      this.collaborationDestroyPromise = null
    })

    return this.collaborationDestroyPromise
  }

  registerInputKeyCombinations(
    combinations: Record<string, InputEventCombo[]>
  ): () => void {
    this.assertCompositionOpen('register-node')
    this.deps.inputSystem.registry.registerKeyCombinations(combinations)
    const eventNames = Object.keys(combinations)

    return this.lifetime.cleanup(() => {
      this.assertResourceReleaseAllowed()
      eventNames.forEach((eventName) => {
        this.deps.inputSystem.registry.unregister(eventName)
      })
    })
  }

  getElementData(elementId: string) {
    const data = this.deps.sceneTree.getElementById(elementId)?.save()

    return data === undefined ? undefined : cloneLoadObservation(data)
  }

  /** Opaque weak key for host data tied to this exact scene instance. */
  getElementLifetimeToken(elementId: string): object | undefined {
    const element = this.deps.sceneTree.getElementById(elementId)

    if (!element) {
      return undefined
    }

    let token = this.elementLifetimeTokens.get(element)

    if (!token) {
      token = Object.freeze({})
      this.elementLifetimeTokens.set(element, token)
    }

    return token
  }

  /** Sample numeric values through the registered property component. */
  readElementPropertyValues(
    elementIds: readonly string[],
    slot: string,
    keys: readonly string[]
  ) {
    return this.deps.sceneTree.readElementPropertyValues(elementIds, slot, keys)
  }

  /** Read one live field without creating a record of unrelated fields. */
  getElementComputedReader(elementId: string) {
    return this.deps.sceneTree.getElementComputedReader(
      elementId,
      this.canReadComputed
    )
  }

  private readonly canReadComputed = () => this.lifetime.isUsable()

  getElementMetadata(elementId: string) {
    const element = this.deps.sceneTree.getElementById(elementId)

    if (!element) {
      return undefined
    }

    const type = element.get('type')
    const childCount = this.isContainerType(type)
      ? (element as Group).getCanonicalChildCount()
      : 0

    return {
      id: element.get('id'),
      type,
      name: element.get('name'),
      parentId: element.get('parentId'),
      visible: element.get('visible'),
      lock: element.get('lock'),
      childCount
    }
  }

  getElementChildren(elementId: string, offset = 0, limit = 50) {
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit < 1
    ) {
      throw new Error(
        'Child page requires a nonnegative offset and positive limit'
      )
    }

    const element = this.deps.sceneTree.getElementById(elementId)
    const children =
      element && this.isContainerType(element.get('type'))
        ? (element as import('@asyra/utils').GroupInstanceTypes).get('children')
        : []

    return {
      available: Boolean(element),
      elementIds: children.slice(offset, offset + limit),
      total: children.length,
      nextOffset: offset + limit < children.length ? offset + limit : null
    }
  }

  getCurrentWorkspaceId(): string {
    return this.deps.sceneTree.workspace
  }

  /** Reserves identities only; does not create elements or document history. */
  allocateIds(types: readonly string[]): readonly string[] {
    return idCounter.allocate(types)
  }

  getAllElementData() {
    return Object.freeze(
      [...this.deps.sceneTree.getAllElements().entries()].map(
        ([elementId, element]) =>
          Object.freeze({
            elementId,
            data: cloneLoadObservation(element.save()),
            computed: cloneLoadObservation(element.getAllComputedData())
          })
      )
    )
  }

  getCanonicalElementCount(): number {
    return Math.max(
      0,
      this.deps.sceneTree.getAllElements().size -
        this.deps.sceneTree.workspaceList.length
    )
  }

  getCanonicalOwnerSnapshot() {
    return cloneLoadObservation({
      props: this.deps.props.save(),
      sceneTree: this.deps.sceneTree.save()
    })
  }

  /** Resolve affected elements through canonical nested/shared property indexes. */
  getPropertyOwnerElementIds(
    propertyIds: readonly string[],
    options?: { includeRetired?: boolean }
  ): string[] {
    const elementIds = new Set<string>()
    const componentIds = new Set(propertyIds)
    const activeIds = options?.includeRetired
      ? [...componentIds].filter((id) => this.deps.props.getPropertyById(id))
      : [...componentIds]

    for (const id of this.deps.props.resolvePropertyAncestorIds(activeIds)) {
      componentIds.add(id)
    }

    for (const propertyId of componentIds) {
      for (const relation of this.deps.sceneTree.getElementPropertyRelations(
        propertyId
      )) {
        elementIds.add(relation.ownerElementId)
      }
    }

    return [...elementIds]
  }

  projectLocalComputedDataForElements(
    elementIds: readonly string[],
    ...context: [options?: EVENT_OPTIONS]
  ): void {
    const propertyIds = new Set<string>()

    elementIds.forEach((elementId) => {
      const element = this.deps.sceneTree.getElementById(elementId)

      if (!element) {
        return
      }

      const props = element.props as typeof element.props & {
        getCanonicalRootPropertyIds?: () => readonly string[]
      }
      const canonicalPropertyIds = props.getCanonicalRootPropertyIds?.()

      if (!canonicalPropertyIds) {
        throw new Error(
          `[Core] element "${elementId}" has no canonical property owner evidence`
        )
      }

      canonicalPropertyIds.forEach((propertyId: string) => {
        propertyIds.add(propertyId)
      })
    })
    this.deps.sceneTree.projectLocalComputedDataFromPropertyIds(
      [...propertyIds],
      ...context
    )
  }

  updateElementData(
    elementId: string,
    values: Readonly<{
      name?: string
      visible?: boolean
      lock?: boolean
    }>,
    options?: Parameters<SceneTree['applyPreparedElementMutation']>[1]
  ): boolean {
    const prepared = this.deps.sceneTree.prepareElementDataMutation([
      { elementId, values }
    ])

    return (
      this.deps.sceneTree.applyPreparedElementMutation(prepared, options)
        .orderedElementIds.length > 0
    )
  }

  getSelectedElementIds(): string[] {
    return [...this.deps.selection.getElementSelectionIds()]
  }

  getSystemContextSnapshot() {
    return cloneLoadObservation(
      this.deps.systemContext.getSystemContextSnapshot()
    )
  }

  resizeRenderer(width: number, height: number): void {
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    ) {
      throw new RangeError('Renderer size must be finite and positive')
    }

    this.renderer.resize(width, height)
  }

  getCanvas(): HTMLCanvasElement | null {
    return this.renderer.getCanvas()
  }

  setCanvasCursor(cursor: string): boolean {
    const canvas = this.getCanvas()

    if (!canvas) {
      return false
    }

    canvas.style.cursor = cursor

    return true
  }

  getCanvasBounds(): DOMRect | null {
    return this.getCanvas()?.getBoundingClientRect() ?? null
  }

  getViewportPosition(): PositionData {
    const position = this.deps.render.getViewportPosition()

    // Engine positions may carry callbacks. The public contract is coordinate
    // data only, detached from the live engine object on every read.
    return { x: position.x, y: position.y }
  }

  getViewportScale(): number {
    return this.deps.render.getViewportScale()
  }

  getMousePosInWorkspace(mousePos: { clientX: number; clientY: number }) {
    return cloneLoadObservation(
      this.deps.render.getMousePosInWorkspace(mousePos)
    )
  }

  workspaceToCanvas(workspacePosition: PositionData): PositionData {
    return cloneLoadObservation(
      this.deps.render.workspaceToCanvas(workspacePosition)
    )
  }

  projectSpatialPoint(point: import('@asyra/render-engine').SpatialVector) {
    return this.deps.render.projectSpatialPoint(point)
  }

  getSpatialRayAtClientPoint(
    point: import('@asyra/render-engine').RenderEnginePoint
  ) {
    return this.deps.render.getSpatialRayAtClientPoint(point)
  }

  raycastSpatial(ray: import('@asyra/render-engine').SpatialRay) {
    return this.deps.render.raycastSpatial(ray)
  }

  convertSpatialPoint(
    visualId: string,
    point: import('@asyra/render-engine').SpatialVector,
    to: 'local' | 'world',
    instanceIndex?: number
  ) {
    return this.deps.render.convertSpatialPoint(
      visualId,
      point,
      to,
      instanceIndex
    )
  }

  getSpatialBounds(
    visualId: string,
    space: 'local' | 'world',
    instanceIndex?: number
  ) {
    return this.deps.render.getSpatialBounds(visualId, space, instanceIndex)
  }

  pickSpatialAtClientPoint(
    point: import('@asyra/render-engine').RenderEnginePoint
  ) {
    return this.deps.render.pickSpatialAtClientPoint(point)
  }

  /** Indexed picking can prune ineligible branches before the engine resolves the first hit. */
  getElementIdAtClientPos(
    clientPos: { x: number; y: number },
    includeIndexedBranch?: (id: string) => boolean
  ) {
    return this.deps.render.getElementIdAtClientPos(
      clientPos,
      includeIndexedBranch
    )
  }

  workspaceToElementLocal(
    elementId: string,
    workspacePosition: { x: number; y: number }
  ) {
    return cloneLoadObservation(
      this.deps.render.workspaceToElementLocal(elementId, workspacePosition)
    )
  }

  elementLocalToWorkspace(
    elementId: string,
    localPosition: { x: number; y: number }
  ) {
    return cloneLoadObservation(
      this.deps.render.elementLocalToWorkspace(elementId, localPosition)
    )
  }

  elementSourceToWorkspace(
    elementId: string,
    sourcePosition: PositionData
  ): PositionData | null {
    return cloneLoadObservation(
      this.deps.render.elementSourceToWorkspace(elementId, sourcePosition)
    )
  }

  workspaceToElementSource(
    elementId: string,
    workspacePosition: PositionData
  ): PositionData | null {
    return cloneLoadObservation(
      this.deps.render.workspaceToElementSource(elementId, workspacePosition)
    )
  }

  getProjectedElementCount(): number {
    return this.deps.render.getProjectedElementCount()
  }

  hasProjectedElement(elementId: string): boolean {
    return this.deps.render.getElementById(elementId) !== undefined
  }

  /** Observe the scene synchronously after application. Consume changes in
   * the callback. Use committed publications for retained document data. */
  subscribeToAppliedChanges(
    subscriber: (
      events: readonly AllEvent[],
      summary?: {
        readonly order: object
        readonly keys: readonly string[]
        readonly translation?: readonly number[]
      }
    ) => void
  ): () => void {
    const scene = this.deps.sceneTree
    const subscription = subscribeToAppliedEventBatches(
      (events) => {
        if (!this.lifetime.isUsable()) {
          return
        }

        const batch = scene.getAppliedFieldBatch(events)

        if (batch) {
          const { order, keys, translation } = batch

          subscriber(events, {
            order,
            keys: [...keys],
            translation: translation && [...translation]
          })

          return
        }

        const own = events.filter((event) => {
          if (event.type === EventTypes.SCENE_TREE_CHANGED) {
            return (
              (event as SceneTreeChangedEvent).payload.projectionOwner ===
              scene.projectionOwner
            )
          }

          return (
            (event.type === EventTypes.UPDATE_COMPUTED_DATA ||
              event.type === EventTypes.UPDATE_COMPUTED_DATA_PATCH) &&
            'projectionOwner' in event &&
            event.projectionOwner === scene.projectionOwner
          )
        })

        if (own.length) {
          subscriber(own)
        }
      },
      { synchronous: true }
    )

    return this.lifetime.cleanup(() => subscription.unsubscribe())
  }

  subscribeToFrameComplete(subscriber: () => void): () => void {
    return this.lifetime.cleanup(
      this.deps.render.subscribeToFrameComplete(() => {
        if (this.lifetime.isUsable()) {
          subscriber()
        }
      })
    )
  }

  isInUndoRedo(): boolean {
    return this.deps.factory.isInUndoRedo()
  }

  getUndoHistoryDepth(): number {
    return this.deps.factory.getUndoHistoryDepth()
  }

  subscribeToSharedPublication(
    subscriber: (publication: SharedPublication) => void,
    options?: Parameters<Factory['subscribeToSharedPublication']>[1]
  ): () => void {
    return this.lifetime.cleanup(
      this.deps.factory.subscribeToSharedPublication((publication) => {
        if (this.lifetime.isUsable()) {
          subscriber(publication)
        }
      }, options)
    )
  }

  subscribeToTransactionStatus(
    subscriber: Parameters<Factory['subscribeToTransactionStatus']>[0]
  ): () => void {
    return this.lifetime.cleanup(
      this.deps.factory.subscribeToTransactionStatus((status) => {
        if (this.lifetime.isUsable()) {
          subscriber(status)
        }
      })
    )
  }

  observeSharedDataChannel(
    channel: Parameters<Factory['observeSharedDataChannel']>[0],
    subscriber: Parameters<Factory['observeSharedDataChannel']>[1]
  ): () => void {
    return this.lifetime.cleanup(
      this.deps.factory.observeSharedDataChannel(channel, (change) => {
        if (this.lifetime.isUsable()) {
          subscriber(change)
        }
      })
    )
  }

  configureSharedDeliverySequence(
    sequence: FactoryMutationDeliverySequence
  ): void {
    const controller = this.deps.factory.getActiveStagedDeliveryController()

    if (!controller) {
      throw new Error(
        '[Core] shared delivery sequence requires an active transaction'
      )
    }

    controller.setDeliverySequence(sequence)
  }

  async applyRemoteCanonicalChangeSlices({
    origin,
    slices
  }: ApplyRemoteCanonicalChangeSlicesInput): Promise<void> {
    if (slices.length === 0) {
      return
    }

    let replayMode: 'redo' | 'rollback' | 'undo' | null = null

    if (origin === 'undo' || origin === 'redo') {
      replayMode = origin
    } else if (origin === 'rollback-compensation') {
      replayMode = 'rollback'
    }

    const mutations = slices.map((changes): (() => void) => () => {
      const apply = () => this.applyCanonicalChanges(changes)

      if (replayMode) {
        runInTransactionReplayMode(replayMode, apply)
      } else {
        apply()
      }
    })

    if (mutations.length === 1) {
      this.deps.factory.runRemoteTransaction(mutations[0] as () => void)

      return
    }

    await this.deps.factory.runRemoteTransactionProgressively(mutations, () =>
      settleCooperativeRenderSlice()
    )
  }

  private createCollaborationBridge(): CoreCollaborationBridge {
    const bridge: CoreCollaborationBridge = {
      applyRemoteCanonicalChangeSlices: (input) =>
        this.runtimeFacade.applyRemoteCanonicalChangeSlices(input),

      load: (data) => this.runtimeFacade.load(data),

      subscribeToSharedPublication: (subscriber, options) =>
        this.runtimeFacade.subscribeToSharedPublication(subscriber, options)
    }

    return Object.freeze(bridge)
  }

  setRenderEngineProvider(
    provider: RenderEngineProvider
  ): RenderEngineProviderCleanup {
    this.assertRendererConfigurable('register-node')
    if (this.renderEngineProviderToken) {
      throw new Error('Core render engine provider is already configured')
    }

    const renderCleanup = this.deps.render.setEngineProvider(provider)
    const token = Symbol('core-render-engine-provider')

    this.renderEngineProviderToken = token

    return () => {
      if (this.renderEngineProviderToken !== token) {
        return
      }

      this.assertRendererConfigurable('unregister-registration')
      renderCleanup()
      this.renderEngineProviderToken = null
    }
  }

  hasRenderEngineProvider(): boolean {
    return this.renderEngineProviderToken !== null
  }

  isStartupOpen(): boolean {
    return this.lifetime.state === 'active' && this.startupPhase === 'initial'
  }

  isCompositionOpen(): boolean {
    return (
      this.lifetime.state === 'active' &&
      (this.startupPhase === 'initial' || this.startupPhase === 'ready')
    )
  }

  private assertRendererConfigurable(
    operation: RegistrationGraphOperation
  ): void {
    if (!this.isStartupOpen()) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'COMPOSITION_CLOSED',
        operation,
        message: 'Renderer configuration requires an unstarted Core'
      })
    }

    this.assertCompositionOpen(operation)
  }

  registerDataChannelObserver<TChange = unknown>(
    registration: DataChannelObserverRegistration<TChange>
  ): void {
    this.assertCompositionOpen('register-node')
    this.dataChannelObservers.register(registration)
  }

  unregisterDataChannelObserver(name: string): boolean {
    this.assertResourceReleaseAllowed()

    return this.dataChannelObservers.unregister(name)
  }

  registerSharedDataChannel(
    name: Parameters<Factory['registerSharedDataChannel']>[0],
    channel: Parameters<Factory['registerSharedDataChannel']>[1]
  ): void {
    this.assertCompositionOpen('register-node')
    this.deps.factory.registerSharedDataChannel(name, channel)
  }

  unregisterSharedDataChannel(
    name: Parameters<Factory['unregisterSharedDataChannel']>[0]
  ): boolean {
    this.assertResourceReleaseAllowed()

    return this.deps.factory.unregisterSharedDataChannel(name)
  }

  hasSharedDataChannel(
    name: Parameters<Factory['hasSharedDataChannel']>[0]
  ): boolean {
    return this.deps.factory.hasSharedDataChannel(name)
  }

  createLocalSharedDataChannel(): ReturnType<
    Factory['createLocalSharedDataChannel']
  > {
    return this.deps.factory.createLocalSharedDataChannel()
  }

  /** Set the read-only source used during Core startup. */
  setLoadSource(source: DocumentLoadSource): void {
    this.loadSource = source
  }

  /**
   * @deprecated Use setLoadSource. Core does not call provider save or clear.
   * This compatibility adapter remains available through the 0.2.x migration
   * window and is planned for removal in the next major release.
   */
  setPersistence(provider: IPersistenceProvider): void {
    if (!didWarnAboutSetPersistence) {
      console.warn(
        'Core.setPersistence is deprecated. Use Core.setLoadSource; Core never saves or clears through this compatibility surface.'
      )
      didWarnAboutSetPersistence = true
    }

    this.setLoadSource(provider)
  }

  /**
   * Register a hook to transform data before saving
   * @param hook - Function that receives and returns CoreData
   */
  registerSaveHook(hook: SaveHook): void {
    this.saveHooks.push(hook)
  }

  /**
   * Register an app-owned hook in the synchronous load-migration chain.
   * @param hook - Function that receives raw input and returns a versioned document
   */
  registerLoadHook(hook: LoadHook): void {
    this.loadHooks.push(hook)
  }

  /**
   * Register a hook to receive non-blocking load diagnostics.
   * Hooks are called after load validation/apply finishes.
   */
  registerLoadDiagnosticsHook(hook: LoadDiagnosticsHook): () => void {
    this.loadDiagnosticsHooks.push(hook)

    return () => {
      const hookIndex = this.loadDiagnosticsHooks.indexOf(hook)

      if (hookIndex === -1) {
        return
      }

      this.loadDiagnosticsHooks.splice(hookIndex, 1)
    }
  }

  /**
   * Start the framework with a custom renderer
   * @param container - DOM element to attach canvas to
   * @param renderOptions - Options for renderer initialization
   */
  async start(
    container: HTMLElement,
    renderOptions: RenderOptions
  ): Promise<void> {
    if (this.propertyTypeRedefinitionInProgress) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'UNREGISTER_FAILED',
        operation: 'transfer-owner',
        message:
          'Core cannot start while a property type redefinition is in progress'
      })
    }

    if (this.startupPhase === 'starting') {
      throw new Error('Core startup is already in progress')
    }

    this.startupPhase = 'starting'

    const renderer = this.renderer
    const collaborationSession = this.collaborationSession
    let collaborationLoadSource: DocumentLoadSource | undefined

    try {
      this.registrationGraph.validateRelations()
      this.validateRedefinedPropertyRelations()

      // Phase 1: Prepare the optional app-owned collaboration session.
      const preparation = await collaborationSession?.prepare(
        this.createCollaborationBridge()
      )

      collaborationLoadSource = preparation?.loadSource

      // Phase 2: Initialize renderer.
      let result: RenderResult

      try {
        result = await renderer.init(container, renderOptions)
      } catch (error) {
        if (
          renderer !== this.defaultRenderer ||
          !(error instanceof MissingRenderEngineProviderError) ||
          this.hasRenderEngineProvider()
        ) {
          throw error
        }

        result = { canvas: null, instance: null }
      }

      if (result.canvas && container) {
        if (container !== result.canvas) {
          container.appendChild(result.canvas)
          this.attachedCanvas = result.canvas
        }

        // Setup input system to watch the canvas
        this.setupInputSystem(result.canvas)
      }

      this.dataChannelObservers.init()

      // Phase 3: Load canonical data from the collaboration checkpoint or
      // configured read-only source.
      await this.loadFromSource(collaborationLoadSource ?? this.loadSource)

      // Phase 4: Initialize features.
      const { featureSystem, render, inputSystem, systemContext } = this.deps

      featureSystem.setCorePackages(
        { render, inputSystem, systemContext },
        (name) => {
          const ref = { kind: 'feature', key: name }

          if (this.registrationGraph.getRegistration(ref)) {
            this.registrationGraph.rollbackUnavailable(ref)
          }
        }
      )

      // Phase 5: Apply the collaboration tail and activate live transport.
      await collaborationSession?.activate()

      // Phase 6: Notify ready only after the complete runtime is active.
      this.startupPhase = 'ready'
      this.renderIsReady()
    } catch (error) {
      this.startupPhase = 'failed'
      if (this.collaborationSession === collaborationSession) {
        this.collaborationSession = null
      }

      await Promise.resolve(collaborationSession?.dispose()).catch(
        () => undefined
      )
      throw error
    }
  }

  private async loadFromSource(
    source: DocumentLoadSource | null = this.loadSource
  ): Promise<void> {
    if (!source) {
      return
    }

    const data = await source.load()

    this.load(data)
  }

  registerEvent<TPayload = unknown, TOptions = unknown>(
    event: string | EventDefinition<TPayload, TOptions>
  ) {
    this.assertCompositionOpen('register-node')
    const registration = this.deps.eventRegistry.register(event)

    this.ownedEvents.set(
      registration.eventName,
      registration as EventRegistration
    )

    return {
      eventName: registration.eventName,

      publish: (payload?: TPayload, options?: TOptions) => {
        this.lifetime.assertActive()
        registration.publish(payload, options)
      },

      subscribe: (
        handler: (payload?: TPayload, options?: TOptions) => void
      ) => {
        this.lifetime.assertActive()

        return this.subscribeOwnedEvent(registration, handler)
      }
    }
  }

  unregisterEvent(event: string | EventDefinition): boolean {
    this.assertResourceReleaseAllowed()
    this.ownedEvents.delete(typeof event === 'string' ? event : event.eventName)

    return this.deps.eventRegistry.unregister(event)
  }

  private subscribeOwnedEvent<TPayload, TOptions>(
    registration: EventRegistration<TPayload, TOptions>,
    handler: (payload?: TPayload, options?: TOptions) => void
  ): Subscription {
    const subscription = registration.subscribe((payload, options) => {
      if (this.lifetime.isUsable()) {
        handler(payload, options)
      }
    })

    this.ownedEventSubscriptions.add(subscription)
    subscription.add(() => this.ownedEventSubscriptions.delete(subscription))

    return subscription
  }

  subscribeEvent<TPayload = unknown, TOptions = unknown>(
    event: string | EventDefinition<TPayload, TOptions>,
    handler: (payload?: TPayload, options?: TOptions) => void
  ): () => void {
    const eventName = typeof event === 'string' ? event : event.eventName
    const registration = this.deps.eventRegistry.get(event)

    if (!registration) {
      throw new Error(
        `[Core] Event "${eventName}" is not registered. Register it before subscribing.`
      )
    }

    const subscription = this.subscribeOwnedEvent(registration, handler)

    return () => subscription.unsubscribe()
  }

  registerPropertySchema(
    schema: PropertySchema,
    options?: Parameters<typeof registerPropertySchema>[1],
    registration?: RegistrationDefinitionMetadata
  ): void {
    this.assertCompositionOpen('register-node')
    const source = { kind: 'property', key: schema.type }

    if (
      this.getPropertySchema(schema.type) ||
      this.registrationGraph.hasPendingCleanup(source)
    ) {
      this.registrationConflict(
        source,
        `Property schema "${schema.type}" is already registered`
      )
    }

    this.preflightRegistrationDefinition(source, registration)
    this.deps.props.registries.schemas.register(schema, options)
    this.ensurePropertyNode(schema.type, registration)
    this.defineRegistrationRelations(source, registration)
  }

  getPropertySchema(type: string) {
    return this.deps.props.registries.schemas.get(type)
  }

  definePropertyComponent(
    definition: PropertyComponentDefinition
  ): ReturnType<typeof definePropertyComponentRuntime> {
    this.assertCompositionOpen('register-node')
    const source = { kind: 'property', key: definition.type }

    if (
      this.getPropertyComponent(definition.type) ||
      this.registrationGraph.hasPendingCleanup(source)
    ) {
      this.registrationConflict(
        source,
        `Property component "${definition.type}" is already registered`
      )
    }

    this.preflightRegistrationDefinition(
      source,
      definition.registration,
      'children' in definition && definition.children
        ? [definition.children.key]
        : []
    )
    if (
      'children' in definition &&
      definition.children &&
      !this.getPropertyComponent(definition.children.childType)
    ) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'RELATION_TARGET_NOT_FOUND',
        operation: 'define-relation',
        message: `Child property runtime "${definition.children.childType}" is not registered`,
        source: { kind: 'property', key: definition.type },
        relationName: definition.children.key,
        target: { kind: 'property', key: definition.children.childType }
      })
    }

    if ('children' in definition && definition.children) {
      this.assertRelationEndpointNotPending(
        { kind: 'property', key: definition.children.childType },
        'define-relation',
        source,
        definition.children.key,
        { kind: 'property', key: definition.children.childType }
      )
    }

    const Constructor = definePropertyComponentRuntime(
      definition,
      this.deps.props
    )

    this.ensurePropertyNode(definition.type, definition.registration)
    if ('children' in definition && definition.children) {
      this.ensurePropertyNode(definition.children.childType)
      this.registrationGraph.defineRelation(
        { kind: 'property', key: definition.type },
        {
          name: definition.children.key,
          target: { kind: 'property', key: definition.children.childType },
          onTargetUnregister: 'detach'
        }
      )
    }

    this.defineRegistrationRelations(source, definition.registration)

    return Constructor
  }

  registerPropertyComponent(
    type: string,
    component: Parameters<typeof registerPropertyComponent>[1],
    options?: Parameters<typeof registerPropertyComponent>[2]
  ): void {
    this.assertCompositionOpen('register-node')
    const source = { kind: 'property', key: type }

    if (
      this.getPropertyComponent(type) ||
      this.registrationGraph.hasPendingCleanup(source)
    ) {
      this.registrationConflict(
        source,
        `Property component "${type}" is already registered`
      )
    }

    this.deps.props.registries.components.register(type, component, options)
    this.ensurePropertyNode(type)
  }

  getPropertyComponent(type: string) {
    return this.deps.props.registries.components.get(type)
  }

  getPropertyTypeDefinition<TFields extends object = Record<string, unknown>>(
    type: string
  ): Readonly<PropertyTypeDefinition<TFields>> | undefined {
    this.assertCompositionOpen('transfer-owner', true)

    return getDeclarativePropertyTypeDefinition<TFields>(
      type,
      this.deps.props.registries
    )
  }

  redefinePropertyType<TFields extends object = Record<string, unknown>>(
    type: string,
    update: (
      current: Readonly<PropertyTypeDefinition<TFields>>
    ) => PropertyTypeDefinition<TFields>
  ): Readonly<PropertyTypeDefinition<TFields>> {
    const target = { kind: 'property', key: type }

    this.assertPropertyTypeRedefinitionTarget(target)
    this.propertyTypeRedefinitionInProgress = true

    try {
      const current = getDeclarativePropertyTypeDefinition<TFields>(
        type,
        this.deps.props.registries
      )

      if (!current) {
        throw new PropertyTypeDefinitionError({
          ok: false,
          code: 'PROPERTY_TYPE_DEFINITION_DRIFT',
          type,
          message: `Property type "${type}" has no declarative definition`
        })
      }

      const next = update(current)

      this.assertPropertyTypeRedefinitionTarget(target, true)
      const committed = commitDeclarativePropertyTypeDefinition(
        type,
        next,
        this.deps.props,
        this.startupPhase === 'ready'
          ? (candidate) =>
              validatePropertyRelations(
                this.registrationGraph,
                type,
                candidate,
                this.deps.props
              )
          : undefined
      )

      this.registrationGraph.transferRegistrationOwner(target, {
        packageName: 'app',
        name: type
      })
      this.redefinedPropertyTypes.add(type)

      return committed
    } finally {
      this.propertyTypeRedefinitionInProgress = false
    }
  }

  unregisterPropertyRegistration(
    type: string,
    scope: PropertyRegistrationScope = 'all'
  ) {
    this.assertCompositionOpen('unregister-registration')

    const ref = { kind: 'property', key: type }
    const graph = this.registrationGraph

    if (
      graph.hasPendingCleanup(ref) ||
      graph.getIncomingRelations(ref).length ||
      graph.getOutgoingRelations(ref).length
    ) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'REGISTRATION_IN_USE',
        operation: 'unregister-registration',
        message: `Property "${type}" requires graph-aware removal with unregisterPropertyType`,
        registration: ref
      })
    }

    const result = unregisterPropertyRegistration(type, this.deps.props, scope)

    if (
      result.ok &&
      !this.getPropertyComponent(type) &&
      !this.getPropertySchema(type) &&
      graph.getRegistration(ref)
    ) {
      this.unregisterPropertyType(type)
    }

    return result
  }

  definePropertyChildRelation(
    parentPropertyType: string,
    relation: PropertyChildRelationDefinition
  ): RelationOperationSuccess {
    this.assertRelationCanBeDefined(
      { kind: 'property', key: parentPropertyType },
      relation.key,
      { kind: 'property', key: relation.childType }
    )
    if (
      this.startupPhase === 'ready' &&
      this.redefinedPropertyTypes.has(parentPropertyType)
    ) {
      validatePropertyChild(
        parentPropertyType,
        relation,
        this.getPropertyTypeDefinition(parentPropertyType)
      )
    }

    const result = definePropertyChildRelationRuntime(
      parentPropertyType,
      relation,
      this.deps.props
    )

    this.registrationGraph.defineRelation(
      { kind: 'property', key: parentPropertyType },
      {
        name: relation.key,
        target: { kind: 'property', key: relation.childType },
        onTargetUnregister: 'detach'
      }
    )

    return result
  }

  removePropertyChildRelation(
    parentPropertyType: string,
    key: string
  ): RelationOperationSuccess {
    this.assertRelationCanBeRemoved(
      { kind: 'property', key: parentPropertyType },
      key
    )
    const result = removePropertyChildRelationRuntime(
      parentPropertyType,
      key,
      this.deps.props
    )

    this.registrationGraph.removeRelation(
      { kind: 'property', key: parentPropertyType },
      key
    )

    return result
  }

  getPropertyChildRelations(
    parentPropertyType: string
  ): readonly PropertyChildRelationMetadata[] {
    return getPropertyChildRelationsRuntime(parentPropertyType, this.deps.props)
  }

  unregisterPropertyType(type: string): UnregisterRegistrationSuccess {
    this.assertCompositionOpen('unregister-registration')
    const result = this.registrationGraph.unregister({
      kind: 'property',
      key: type
    })

    this.redefinedPropertyTypes.delete(type)

    return result
  }

  defineComponent(definition: ComponentDefinition): void {
    this.assertCompositionOpen('register-node')
    const componentRef = { kind: 'component', key: definition.type }

    if (
      this.registrationGraph.getRegistration(componentRef) ||
      componentRegistry.has(definition.type)
    ) {
      this.registrationConflict(
        componentRef,
        `Component "${definition.type}" is already registered`
      )
    }

    const inlineRenderRef = {
      kind: 'render-strategy',
      key: definition.type
    }

    if (
      definition.renderStrategy &&
      (this.registrationGraph.getRegistration(inlineRenderRef) ||
        this.deps.render.strategies.has(definition.type))
    ) {
      this.registrationConflict(
        inlineRenderRef,
        `Render strategy for "${definition.type}" is already registered`
      )
    }

    const propertyNames = new Set<string>()

    for (const property of definition.properties) {
      if (propertyNames.has(property.name)) {
        throw new RegistrationRelationError({
          ok: false,
          code: 'DUPLICATE_RELATION',
          operation: 'define-relation',
          message: `Component property relation "${definition.type}/${property.name}" is duplicated`,
          source: { kind: 'component', key: definition.type },
          relationName: property.name
        })
      }

      this.validateLiveAlias(definition.type, property)
      propertyNames.add(property.name)
      if (!this.getPropertyComponent(property.type)) {
        throw new RegistrationRelationError({
          ok: false,
          code: 'RELATION_TARGET_NOT_FOUND',
          operation: 'define-relation',
          message: `Property runtime "${property.type}" is not registered`,
          source: { kind: 'component', key: definition.type },
          relationName: property.name,
          target: { kind: 'property', key: property.type }
        })
      }

      this.assertRelationEndpointNotPending(
        { kind: 'property', key: property.type },
        'define-relation',
        componentRef,
        property.name,
        { kind: 'property', key: property.type }
      )
    }

    const source = componentRef

    this.preflightRegistrationDefinition(source, definition.registration, [
      ...propertyNames
    ])

    defineComponentRuntime(
      definition,
      this.deps.render.strategies,
      this.deps.props.registries
    )
    this.ensureComponentNode(definition.type, definition.registration)
    if (definition.renderStrategy) {
      this.ensureRenderStrategyNode(
        definition.type,
        definition.registration?.owner
          ? { owner: definition.registration.owner }
          : undefined
      )
      this.registrationGraph.defineRelation(inlineRenderRef, {
        name: INLINE_COMPONENT_RENDER_RELATION,
        target: componentRef,
        onTargetUnregister: 'unregister-source'
      })
    }

    definition.properties.forEach((property) => {
      this.ensurePropertyNode(property.type)
      this.registrationGraph.defineRelation(
        { kind: 'component', key: definition.type },
        {
          name: property.name,
          target: { kind: 'property', key: property.type },
          onTargetUnregister: 'detach'
        }
      )
    })
    this.defineRegistrationRelations(source, definition.registration)
  }

  unregisterComponent(
    type: string,
    options: UnregisterComponentOptions & { detailed: true }
  ): UnregisterComponentResult
  unregisterComponent(
    type: string,
    options?: UnregisterComponentOptions
  ): boolean
  unregisterComponent(
    type: string,
    options: UnregisterComponentOptions = {}
  ): boolean | UnregisterComponentResult {
    this.assertCompositionOpen('unregister-registration')
    if (
      !this.registrationGraph.getRegistration({ kind: 'component', key: type })
    ) {
      return unregisterComponentRuntime(
        type,
        options,
        this.deps.render.strategies,
        this.deps.props.registries,
        this.deps.sceneTree
      )
    }

    this.registrationGraph.unregister({ kind: 'component', key: type })
    if (options.detailed) {
      return { ok: true, removed: [`component:${type}`], skipped: [] }
    }

    return true
  }

  defineComponentPropertyRelation(
    componentType: string,
    property: Parameters<typeof defineComponentPropertyRelationRuntime>[1]
  ): RelationOperationSuccess {
    this.assertRelationCanBeDefined(
      { kind: 'component', key: componentType },
      property.name,
      { kind: 'property', key: property.type }
    )
    this.validateLiveAlias(componentType, property)
    const result = defineComponentPropertyRelationRuntime(
      componentType,
      property,
      this.deps.sceneTree,
      this.deps.props.registries
    )

    this.registrationGraph.defineRelation(
      { kind: 'component', key: componentType },
      {
        name: property.name,
        target: { kind: 'property', key: property.type },
        onTargetUnregister: 'detach'
      }
    )

    return result
  }

  removeComponentPropertyRelation(
    componentType: string,
    propertyName: string
  ): RelationOperationSuccess {
    this.assertRelationCanBeRemoved(
      { kind: 'component', key: componentType },
      propertyName
    )
    const result = removeComponentPropertyRelationRuntime(
      componentType,
      propertyName,
      this.deps.sceneTree
    )

    this.registrationGraph.removeRelation(
      { kind: 'component', key: componentType },
      propertyName
    )

    return result
  }

  getComponentPropertyRelations(
    componentType: string
  ): readonly ComponentPropertyRelationMetadata[] {
    return getComponentPropertyRelationsRuntime(componentType)
  }

  defineFeature<
    API extends Record<string, unknown> = Record<string, unknown>,
    State extends Record<string, unknown> = Record<string, unknown>,
    TaskInput = unknown,
    TaskResult = unknown
  >(
    name: string,
    keyConfig: FeatureKeyMap | undefined,
    definition: FeatureDefinition<API, State, TaskInput, TaskResult>
  ): { api: FeatureAPI<API>; dispose: () => boolean } {
    this.assertCompositionOpen('register-node')
    const source = { kind: 'feature', key: name }

    if (
      this.registrationGraph.getRegistration(source) ||
      this.deps.featureSystem.getFeatureRegistry().has(name)
    ) {
      this.registrationConflict(
        source,
        `Feature "${name}" is already registered`
      )
    }

    this.preflightRegistrationDefinition(source, definition.registration)
    const registration = this.deps.featureSystem.defineFeature(
      name,
      keyConfig,
      definition
    )

    const registry = this.deps.featureSystem.getFeatureRegistry()
    const entry = registry.getRegistration(name)

    const isCurrent = () => !!entry && registry.getRegistration(name) === entry

    this.ensureFeatureNode(name, isCurrent, definition.registration)
    this.defineRegistrationRelations(source, definition.registration)

    return {
      api: this.lifetime.featureAPI(registration.api, registry, name),

      dispose: () =>
        this.isCompositionOpen() && isCurrent() && this.unregisterFeature(name)
    }
  }

  runTransaction<T>(
    operation: () => T,
    options?: Parameters<typeof runTransaction>[1]
  ): T {
    return runWithTransactionOwner(
      this.deps.factory.getTransactionOwner(),
      () => runTransaction(operation, options)
    )
  }

  setFeatureInteractionEnabled(name: string, enabled: boolean): void {
    this.deps.featureSystem
      .getFeatureRegistry()
      .setInteractionEnabled(name, enabled)
  }

  getFeature(featureName: string): FeatureAPI {
    return this.lifetime.featureAPI(
      this.deps.featureSystem.getFeature(featureName),
      this.deps.featureSystem.getFeatureRegistry(),
      featureName
    )
  }

  unregisterFeature(featureName: string): boolean {
    this.assertCompositionOpen('unregister-registration')
    if (
      this.registrationGraph.getRegistration({
        kind: 'feature',
        key: featureName
      })
    ) {
      this.registrationGraph.unregister({ kind: 'feature', key: featureName })

      return true
    }

    return this.deps.featureSystem.unregisterFeature(featureName)
  }

  registerRenderStrategy(
    type: string,
    strategy: RenderStrategy,
    registration?: RegistrationDefinitionMetadata
  ): void {
    this.assertCompositionOpen('register-node')
    const source = { kind: 'render-strategy', key: type }

    if (
      this.registrationGraph.getRegistration(source) ||
      this.deps.render.strategies.has(type)
    ) {
      this.registrationConflict(
        source,
        `Render strategy for "${type}" is already registered`
      )
    }

    this.preflightRegistrationDefinition(source, registration)
    this.deps.render.strategies.register(type, strategy)
    this.ensureRenderStrategyNode(type, registration)
    this.defineRegistrationRelations(source, registration)
  }

  unregisterRenderStrategy(type: string): boolean {
    this.assertCompositionOpen('unregister-registration')
    if (
      this.registrationGraph.getRegistration({
        kind: 'render-strategy',
        key: type
      })
    ) {
      this.registrationGraph.unregister({ kind: 'render-strategy', key: type })

      return true
    }

    return this.deps.render.strategies.unregister(type)
  }

  unregisterUIProperty(key: string): boolean {
    this.assertCompositionOpen('unregister-registration')
    const exists = this.deps.uiContext.registry
      .getAllPropertyKeys()
      .includes(key)

    if (this.registrationGraph.getRegistration({ kind: 'ui-property', key })) {
      this.registrationGraph.unregister({ kind: 'ui-property', key })

      return true
    }

    this.deps.uiContext.registry.unregister(key)

    return exists
  }

  getRegistration(ref: RegistrationRef): RegistrationNodeMetadata | undefined {
    return this.registrationGraph.getRegistration(ref)
  }

  subscribeToRegistrationChanges(listener: () => void): () => void {
    return this.registrationGraph.subscribe(listener)
  }

  getRegistrations(): readonly RegistrationNodeMetadata[] {
    return this.registrationGraph.getRegistrations()
  }

  getRegistrationRelations(): readonly RegistrationRelationMetadata[] {
    return this.registrationGraph.getRelations()
  }

  defineSelection(
    type: Parameters<SelectionManager['register']>[0],
    selection: Parameters<SelectionManager['register']>[1]
  ): void {
    this.assertCompositionOpen('register-node')
    this.deps.selection.register(type, selection)
  }

  registerSelection(
    type: Parameters<SelectionManager['register']>[0],
    selection: Parameters<SelectionManager['register']>[1]
  ): void {
    this.defineSelection(type, selection)
  }

  unregisterSelection(
    type: Parameters<SelectionManager['unregister']>[0]
  ): boolean {
    this.assertResourceReleaseAllowed()

    return this.deps.selection.unregister(type)
  }

  getSelection(type: Parameters<SelectionManager['get']>[0]) {
    return this.deps.selection.get(type)
  }

  getPresetDependencies(): ReturnType<typeof getRenderProjection> &
    Pick<Core['deps'], 'sceneTree' | 'systemContext' | 'render' | 'uiContext'> {
    return {
      ...getRenderProjection(
        this.deps.render,
        this.deps.sceneTree,
        this.deps.selection
      ),
      uiContext: this.deps.uiContext,
      sceneTree: this.deps.sceneTree,
      systemContext: this.deps.systemContext,
      render: this.deps.render
    }
  }

  private assertResourceReleaseAllowed(): void {
    // Host resources acquired before startup still need disposal if startup fails.
    // Graph mutations remain closed until a new runtime is created.
    if (
      this.lifetime.cleanupActive ||
      (this.lifetime.state === 'active' && this.startupPhase === 'failed')
    ) {
      return
    }

    this.assertCompositionOpen('unregister-registration')
  }

  private assertCompositionOpen(
    operation: RegistrationGraphOperation,
    allowDuringPropertyRedefinition = false
  ): void {
    const open = this.isCompositionOpen()

    if (
      open &&
      (allowDuringPropertyRedefinition ||
        !this.propertyTypeRedefinitionInProgress)
    ) {
      return
    }

    throw new RegistrationRelationError({
      ok: false,
      code: open ? 'UNREGISTER_FAILED' : 'COMPOSITION_CLOSED',
      operation,
      message: open
        ? 'Registration mutation is blocked while a property type redefinition is in progress'
        : 'Registration composition is closed'
    })
  }

  private assertPropertyTypeRedefinitionTarget(
    target: RegistrationRef,
    allowInProgress = false
  ): void {
    this.assertCompositionOpen('transfer-owner', allowInProgress)
    if (!this.registrationGraph.getRegistration(target)) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'REGISTRATION_NOT_FOUND',
        operation: 'transfer-owner',
        message: `Registration "${target.kind}:${target.key}" was not found`,
        registration: target
      })
    }

    if (this.registrationGraph.hasPendingCleanup(target)) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'UNREGISTER_FAILED',
        operation: 'transfer-owner',
        message: `Registration "${target.kind}:${target.key}" has pending cleanup`,
        registration: target
      })
    }
  }

  private validateRedefinedPropertyRelations(): void {
    this.redefinedPropertyTypes.forEach((type) => {
      validatePropertyRelations(
        this.registrationGraph,
        type,
        getDeclarativePropertyTypeDefinition(type, this.deps.props.registries),
        this.deps.props
      )
    })
  }

  private validateLiveAlias(
    componentType: string,
    property: ComponentDefinition['properties'][number]
  ): void {
    if (
      this.startupPhase === 'ready' &&
      property.alias?.length &&
      this.redefinedPropertyTypes.has(property.type)
    ) {
      validatePropertyAlias(
        componentType,
        property,
        this.getPropertyTypeDefinition(property.type)
      )
    }
  }

  private registrationConflict(
    ref: RegistrationRef,
    message = `Registration "${ref.kind}:${ref.key}" must be unregistered before it can be defined again`
  ): never {
    throw new RegistrationRelationError({
      ok: false,
      code: 'UNREGISTER_FAILED',
      operation: 'register-node',
      message,
      registration: ref
    })
  }

  private assertRelationCanBeDefined(
    source: RegistrationRef,
    relationName: string,
    target: RegistrationRef
  ): void {
    this.assertCompositionOpen('define-relation')
    if (!this.registrationGraph.getRegistration(source)) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'REGISTRATION_NOT_FOUND',
        operation: 'define-relation',
        message: `Registration "${source.kind}:${source.key}" was not found`,
        source,
        relationName
      })
    }

    this.assertRelationEndpointNotPending(
      source,
      'define-relation',
      source,
      relationName,
      target
    )
    if (!this.registrationGraph.getRegistration(target)) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'RELATION_TARGET_NOT_FOUND',
        operation: 'define-relation',
        message: `Relation target "${target.kind}:${target.key}" was not found`,
        source,
        relationName,
        target
      })
    }

    this.assertRelationEndpointNotPending(
      target,
      'define-relation',
      source,
      relationName,
      target
    )
    if (
      this.registrationGraph
        .getOutgoingRelations(source)
        .some((relation) => relation.name === relationName)
    ) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'DUPLICATE_RELATION',
        operation: 'define-relation',
        message: `Relation "${source.kind}:${source.key}/${relationName}" is already defined`,
        source,
        relationName
      })
    }
  }

  private assertRelationCanBeRemoved(
    source: RegistrationRef,
    relationName: string
  ): void {
    this.assertCompositionOpen('remove-relation')
    if (!this.registrationGraph.getRegistration(source)) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'REGISTRATION_NOT_FOUND',
        operation: 'remove-relation',
        message: `Registration "${source.kind}:${source.key}" was not found`,
        source,
        relationName
      })
    }

    this.assertRelationEndpointNotPending(
      source,
      'remove-relation',
      source,
      relationName
    )
    if (
      !this.registrationGraph
        .getOutgoingRelations(source)
        .some((relation) => relation.name === relationName)
    ) {
      throw new RegistrationRelationError({
        ok: false,
        code: 'RELATION_NOT_FOUND',
        operation: 'remove-relation',
        message: `Relation "${source.kind}:${source.key}/${relationName}" was not found`,
        source,
        relationName
      })
    }
  }

  private preflightRegistrationDefinition(
    source: RegistrationRef,
    registration?: RegistrationDefinitionMetadata,
    reservedRelationNames: readonly string[] = []
  ): void {
    if (!registration?.relations?.length) {
      return
    }

    const relationNames = new Set([
      ...reservedRelationNames,
      ...this.registrationGraph
        .getOutgoingRelations(source)
        .map((relation) => relation.name)
    ])

    registration.relations.forEach((relation) => {
      if (relationNames.has(relation.name)) {
        throw new RegistrationRelationError({
          ok: false,
          code: 'DUPLICATE_RELATION',
          operation: 'define-relation',
          message: `Registration relation "${source.kind}:${source.key}/${relation.name}" is duplicated`,
          source,
          relationName: relation.name,
          target: relation.target
        })
      }

      relationNames.add(relation.name)
      if (!this.registrationGraph.getRegistration(relation.target)) {
        throw new RegistrationRelationError({
          ok: false,
          code: 'RELATION_TARGET_NOT_FOUND',
          operation: 'define-relation',
          message: `Relation target "${relation.target.kind}:${relation.target.key}" was not found`,
          source,
          relationName: relation.name,
          target: relation.target
        })
      }

      this.assertRelationEndpointNotPending(
        relation.target,
        'define-relation',
        source,
        relation.name,
        relation.target
      )
    })
  }

  private assertRelationEndpointNotPending(
    ref: RegistrationRef,
    operation: 'define-relation' | 'remove-relation',
    source: RegistrationRef,
    relationName: string,
    target?: RegistrationRef
  ): void {
    if (!this.registrationGraph.hasPendingCleanup(ref)) {
      return
    }

    throw new RegistrationRelationError({
      ok: false,
      code: 'UNREGISTER_FAILED',
      operation,
      message: `Registration "${ref.kind}:${ref.key}" still has pending cleanup`,
      registration: ref,
      source,
      relationName,
      target
    })
  }

  private defineRegistrationRelations(
    source: RegistrationRef,
    registration?: RegistrationDefinitionMetadata
  ): void {
    registration?.relations?.forEach((relation) => {
      this.registrationGraph.defineRelation(source, relation)
    })
  }

  private ensurePropertyNode(
    type: string,
    registration?: RegistrationDefinitionMetadata
  ): void {
    if (
      this.registrationGraph.getRegistration({ kind: 'property', key: type })
    ) {
      return
    }

    this.registrationGraph.registerNode({
      ref: { kind: 'property', key: type },
      owner: registration?.owner,
      handlers: {
        isPresent: () =>
          Boolean(
            this.getPropertyComponent(type) || this.getPropertySchema(type)
          ),

        preflightUnregister: () => this.assertPropertyTypeUnused(type),

        preflightDetachRelation: () => this.assertPropertyTypeUnused(type),

        detachRelation: (relation) => {
          removePropertyChildRelationRuntime(
            type,
            relation.name,
            this.deps.props
          )
        }
      },
      resources: [
        {
          key: `property:${type}`,

          dispose: () => {
            if (
              this.getPropertySchema(type) ||
              this.getPropertyComponent(type)
            ) {
              unregisterPropertyRegistration(type, this.deps.props, 'all')
            }

            this.redefinedPropertyTypes.delete(type)
          }
        }
      ]
    })
  }

  private ensureComponentNode(
    type: string,
    registration?: RegistrationDefinitionMetadata
  ): void {
    if (
      this.registrationGraph.getRegistration({ kind: 'component', key: type })
    ) {
      return
    }

    this.registrationGraph.registerNode({
      ref: { kind: 'component', key: type },
      owner: registration?.owner,
      handlers: {
        isPresent: () => componentRegistry.has(type),

        preflightUnregister: () => this.assertComponentTypeUnused(type),

        preflightDetachRelation: () => this.assertComponentTypeUnused(type),

        detachRelation: (relation) => {
          removeComponentPropertyRelationRuntime(
            type,
            relation.name,
            this.deps.sceneTree
          )
        }
      },
      resources: [
        {
          key: `component:${type}`,

          dispose: () => {
            unregisterComponentGraphRegistration(type)
          }
        }
      ]
    })
  }

  private ensureFeatureNode(
    name: string,
    isCurrent: () => boolean,
    registration?: RegistrationDefinitionMetadata
  ): void {
    this.registrationGraph.registerNode({
      ref: { kind: 'feature', key: name },
      owner: registration?.owner,
      handlers: {
        isPresent: isCurrent,

        preflightUnregister: () => {
          if (isCurrent()) {
            this.deps.featureSystem.assertFeatureRemovable(name)
          }
        }
      },
      resources: [
        {
          key: `feature:${name}`,

          dispose: () => {
            if (isCurrent()) {
              this.deps.featureSystem.unregisterFeature(name)
            }
          }
        }
      ]
    })
  }

  private ensureRenderStrategyNode(
    type: string,
    registration?: RegistrationDefinitionMetadata
  ): void {
    this.registrationGraph.registerNode({
      ref: { kind: 'render-strategy', key: type },
      owner: registration?.owner,
      handlers: { isPresent: () => this.deps.render.strategies.has(type) },
      resources: [
        {
          key: `render-strategy:${type}`,

          dispose: () => {
            this.deps.render.strategies.unregister(type)
          }
        }
      ]
    })
  }

  private ensureUIPropertyNode(
    key: string,
    registration?: RegistrationDefinitionMetadata
  ): void {
    if (this.registrationGraph.getRegistration({ kind: 'ui-property', key })) {
      return
    }

    this.registrationGraph.registerNode({
      ref: { kind: 'ui-property', key },
      owner: registration?.owner,
      handlers: {
        isPresent: () =>
          this.deps.uiContext.registry.getAllPropertyKeys().includes(key)
      },
      resources: [
        {
          key: `ui-property:${key}`,

          dispose: () => this.deps.uiContext.registry.unregister(key)
        }
      ]
    })
  }

  private assertPropertyTypeUnused(type: string): void {
    const propertyIds = this.deps.props.getPropertyIdsByType(type)

    if (propertyIds.length === 0) {
      return
    }

    throw new RegistrationRelationError({
      ok: false,
      code: 'REGISTRATION_IN_USE',
      operation: 'unregister-registration',
      message: `Property registration "${type}" is in use by: ${propertyIds.join(', ')}`,
      registration: { kind: 'property', key: type }
    })
  }

  private assertComponentTypeUnused(type: string): void {
    const activeIds = this.deps.sceneTree.getElementIdsByType(type)

    if (activeIds.length === 0) {
      return
    }

    throw new RegistrationRelationError({
      ok: false,
      code: 'REGISTRATION_IN_USE',
      operation: 'unregister-registration',
      message: `Component registration "${type}" is in use by: ${activeIds.join(', ')}`,
      registration: { kind: 'component', key: type }
    })
  }

  load(data: unknown): void {
    if (data == null) {
      return
    }

    this.applyLoadedData(data)
  }

  /** Validate against the current composition without applying a document. */
  preflightLoad(data: unknown): readonly Readonly<LoadValidationDiagnostic>[] {
    if (data == null) {
      return Object.freeze([])
    }

    const { diagnostics } = this.prepareLoadedData(data)

    return Object.freeze(diagnostics.map((item) => Object.freeze({ ...item })))
  }

  async save(): Promise<CoreRawData> {
    // Capture the document in the calling turn, including during pagehide.
    const sceneTreeData = this.sceneTreeSaveData()
    const systemContextData = this.deps.systemContext.saveManagedProperties()

    let data: CoreRawData = {
      version: this.version,
      sceneTree: sceneTreeData,
      props: this.deps.props.save()
    }

    if (Object.keys(systemContextData).length > 0) {
      data.systemContext = systemContextData
    }

    // Only a hook can mutate or retain the input independently of the caller.
    if (!this.saveHooks.length) {
      return cloneSerializationSnapshot(data)
    }

    data = cloneSerializationSnapshot(data)
    for (const hook of this.saveHooks) {
      data = hook(data)
    }

    return cloneSerializationSnapshot(data)
  }

  private normalizeLoadData(
    rawData: unknown,
    diagnostics: LoadValidationDiagnostic[],
    pathPrefix = 'core'
  ): CoreRawData {
    if (!isRecord(rawData)) {
      diagnostics.push({
        scope: 'core',
        path: pathPrefix,
        message:
          'Expected object payload for core load; fallback to safe defaults'
      })

      return {
        version: DATA_VERSION,
        sceneTree: EMPTY_SCENE_TREE_DATA,
        props: {}
      }
    }

    const version =
      typeof rawData.version === 'string' ? rawData.version : DATA_VERSION

    if (typeof rawData.version !== 'string') {
      diagnostics.push({
        scope: 'core',
        path: `${pathPrefix}.version`,
        message: 'Invalid version type; fallback to default version'
      })
    }

    const sceneTree = isRecord(rawData.sceneTree)
      ? (rawData.sceneTree as unknown as SceneTreeRawData)
      : EMPTY_SCENE_TREE_DATA

    if (!isRecord(rawData.sceneTree)) {
      diagnostics.push({
        scope: 'core',
        path: `${pathPrefix}.sceneTree`,
        message: 'Invalid sceneTree payload type; fallback to empty scene data'
      })
    }

    const props = (
      isRecord(rawData.props) ? rawData.props : {}
    ) as CoreRawData['props']

    if (!isRecord(rawData.props)) {
      diagnostics.push({
        scope: 'core',
        path: `${pathPrefix}.props`,
        message: 'Invalid props payload type; fallback to empty props map'
      })
    }

    const normalized: CoreRawData = {
      version,
      sceneTree,
      props
    }

    if ('systemContext' in rawData) {
      normalized.systemContext = rawData.systemContext as Record<
        string,
        unknown
      >
    }

    return normalized
  }

  private runLoadHooks(data: unknown): unknown {
    let nextData = data
    const loadHooks = [...this.loadHooks]

    for (const [hookIndex, hook] of loadHooks.entries()) {
      const result: unknown = hook(nextData)

      if (
        isRecord(result) &&
        'then' in result &&
        typeof result.then === 'function'
      ) {
        void Promise.resolve(result).catch(() => undefined)
        throw new LoadHookExecutionError(
          LOAD_HOOK_EXECUTION_ERROR_CODES.ASYNC_UNSUPPORTED,
          hookIndex
        )
      }

      if (!isRecord(result) || typeof result.version !== 'string') {
        throw new LoadHookExecutionError(
          LOAD_HOOK_EXECUTION_ERROR_CODES.INVALID_RESULT,
          hookIndex
        )
      }

      nextData = result
    }

    return nextData
  }

  private prepareLoadedData(rawData: unknown) {
    const diagnostics: LoadValidationDiagnostic[] = []

    const migrated = this.runLoadHooks(rawData)
    const normalizedAfterHooks = this.normalizeLoadData(
      migrated,
      diagnostics,
      this.loadHooks.length > 0 ? 'core.hooks' : 'core.input'
    )

    const propsValidation = this.deps.props.validateLoadData(
      normalizedAfterHooks.props
    )

    diagnostics.push(
      ...propsValidation.diagnostics.map((item) => ({
        scope: 'props-manager' as const,
        path: item.path,
        message: item.message
      }))
    )

    const sceneValidation = this.deps.sceneTree.validateLoadData(
      normalizedAfterHooks.sceneTree
    )

    diagnostics.push(
      ...sceneValidation.diagnostics.map((item) => ({
        scope: 'scene-tree' as const,
        path: item.path,
        message: item.message
      }))
    )
    const systemValidation = this.deps.systemContext.validateManagedProperties(
      normalizedAfterHooks.systemContext
    )

    diagnostics.push(
      ...systemValidation.diagnostics.map((item) => ({
        scope: 'system-context' as const,
        path: item.path,
        message: item.message
      }))
    )

    if (sceneValidation.valid === false) {
      throw new Error(
        '[Core] Scene Tree rejected invalid hierarchy before package apply: ' +
          sceneValidation.diagnostics
            .map(({ path, message }) => `${path}: ${message}`)
            .join('; ')
      )
    }

    this.deps.sceneTree.preflightLoadPropertyRelations(
      sceneValidation,
      propsValidation.data
    )

    return {
      normalizedAfterHooks,
      diagnostics,
      propsValidation,
      sceneValidation,
      systemValidation
    }
  }

  private applyLoadedData(rawData: unknown): void {
    const {
      normalizedAfterHooks,
      diagnostics,
      propsValidation,
      sceneValidation,
      systemValidation
    } = this.prepareLoadedData(rawData)

    this.deps.props.applyValidatedLoad(propsValidation)
    this.deps.sceneTree.applyValidatedLoad(sceneValidation)
    this.deps.systemContext.applyValidatedManagedProperties(systemValidation)

    this.version = normalizedAfterHooks.version
    fileLoadComplete(this.deps.sceneTree.projectionOwner)

    this.emitLoadDiagnostics(diagnostics, () =>
      this.composeLoadedData(
        normalizedAfterHooks.version,
        sceneValidation.data,
        propsValidation.data
      )
    )
  }

  private composeLoadedData(
    version: string,
    sceneTree: SceneTreeRawData,
    props: CoreRawData['props']
  ): CoreRawData {
    const data: CoreRawData = {
      version,
      sceneTree,
      props
    }

    const managedProperties = this.deps.systemContext.saveManagedProperties()

    if (Object.keys(managedProperties).length > 0) {
      data.systemContext = managedProperties
    }

    return data
  }

  private emitLoadDiagnostics(
    diagnostics: LoadValidationDiagnostic[],
    createData: () => CoreRawData
  ): void {
    const hooks = [...this.loadDiagnosticsHooks]

    if (diagnostics.length === 0 || hooks.length === 0) {
      return
    }

    let data: CoreRawData

    try {
      data = createData()
    } catch {
      return
    }

    for (const hook of hooks) {
      try {
        hook(cloneLoadObservation(diagnostics), cloneLoadObservation(data))
      } catch {
        continue
      }
    }
  }
}

export { Core }

let core = new Core({
  eventRegistry,
  featureSystem: sharedFeatures,
  uiContext: sharedUI,
  inputSystem,
  factory,
  dataChannelObservers:
    dataChannelObserver.getDefaultDataChannelObserverRegistry(),
  props,
  render,
  sceneTree,
  selection,
  systemContext
})

export { core as default }
