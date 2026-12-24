import { Core } from './core.js'
export { default } from './core.js'
export {
  CoreRuntimeClosedError,
  CoreRuntimeResetError
} from './runtime-lifetime.js'
export type { CoreRuntimeState } from './runtime-lifetime.js'

export type {
  ComponentPropertyRelationMetadata,
  ComponentDefinition,
  UnregisterComponentOptions,
  UnregisterComponentResult,
  UnregisterComponentSkippedEntry
} from './define-component.js'

export type {
  PropertyChildRelationMetadata,
  PropertyComponentDefinition
} from './define-property-component.js'

export { defineDataChannelObserver } from './data-channel-observer.js'
export type { SelectionPreview } from './types/element-selection.js'
export type { DataChannelObserverRegistration } from './data-channel-observer.js'

export {
  VECTOR_TOKENS,
  VECTOR_HANDLE_MODES,
  VECTOR_ANCHOR_ID_PREFIX,
  VECTOR_ANCHOR_ID_TYPE,
  VECTOR_TOPOLOGY_NETWORK_ID_TYPE,
  VECTOR_TOPOLOGY_SEGMENT_ID_TYPE,
  VECTOR_TOPOLOGY_POINT_ID_TYPE,
  isVectorAnchorNode,
  isVectorControlNode,
  isVectorHandleMode,
  getVectorControlId,
  getVectorPointTargetPosition,
  sortVectorItemsById,
  getVectorNetworkAnchorHandleRefs
} from './types/vector.js'
export type {
  VectorAnchorPoint,
  VectorAnchorPointNode,
  VectorAnchorHandleRefs,
  VectorAnchorType,
  VectorPathStyle,
  VectorHandleMode,
  VectorPointNode,
  VectorControlPointNode,
  VectorPointTarget,
  VectorEndpointSide,
  VectorControlRole,
  VectorSegment,
  VectorNetwork,
  VectorTopology,
  VectorSelectionRef,
  VectorEditingContinuation,
  SelectedVectorPointState,
  SelectedVectorSegmentState,
  HoveredVectorSegmentInsertPointState
} from './types/vector.js'
export type {
  RegisterRenderLayerOptions,
  RegisterRenderLayer
} from './types/render.js'
export type {
  LoadDiagnosticsHook,
  LoadValidationDiagnostic,
  LoadValidationScope
} from './types/load-validation.js'
export {
  LOAD_HOOK_EXECUTION_ERROR_CODES,
  LoadHookExecutionError
} from './types/load-migration.js'
export type { LoadHookExecutionErrorCode } from './types/load-migration.js'
export type {
  ElementPropertyAPIs,
  ElementPropertyPatchUpdate,
  ElementPropertyRecordFields,
  ElementPropertyRecordPatch,
  ElementPropertyValuesUpdate
} from './types/element-properties.js'
export type {
  CanonicalChange,
  CanonicalChangeAPIs
} from './types/canonical-changes.js'
export type {
  ApplyRemoteCanonicalChangeSlicesInput,
  CoreCollaborationBridge,
  CoreCollaborationPreparation,
  CoreCollaborationSession
} from './types/app-runtime.js'
export type { PropertyComponentValuesUpdate } from './types/props.js'
type CoreBasicApiKeys =
  | 'setRenderer'
  | 'resizeRenderer'
  | 'destroyRenderer'
  | 'destroy'
  | 'setRenderEngineProvider'
  | 'resetRuntime'
  | 'getRuntimeState'
  | 'registerRuntimeCleanup'
  | 'hasRenderEngineProvider'
  | 'isCompositionOpen'
  | 'isStartupOpen'
  | 'setLoadSource'
  | 'setPersistence'
  | 'registerSaveHook'
  | 'registerLoadHook'
  | 'registerLoadDiagnosticsHook'
  | 'start'
  | 'load'
  | 'preflightLoad'
  | 'save'
  | 'registerCollaborationSession'
  | 'registerInputKeyCombinations'
  | 'getElementData'
  | 'getElementLifetimeToken'
  | 'readElementPropertyValues'
  | 'getElementComputedReader'
  | 'getElementMetadata'
  | 'getElementChildren'
  | 'getCurrentWorkspaceId'
  | 'getAllElementData'
  | 'getCanonicalElementCount'
  | 'getCanonicalOwnerSnapshot'
  | 'getPropertyOwnerElementIds'
  | 'projectLocalComputedDataForElements'
  | 'updateElementData'
  | 'getSelectedElementIds'
  | 'getSystemContextSnapshot'
  | 'getCanvas'
  | 'setCanvasCursor'
  | 'getCanvasBounds'
  | 'getViewportPosition'
  | 'getViewportScale'
  | 'getMousePosInWorkspace'
  | 'workspaceToCanvas'
  | 'projectSpatialPoint'
  | 'getSpatialRayAtClientPoint'
  | 'raycastSpatial'
  | 'convertSpatialPoint'
  | 'getSpatialBounds'
  | 'pickSpatialAtClientPoint'
  | 'getElementIdAtClientPos'
  | 'workspaceToElementLocal'
  | 'elementLocalToWorkspace'
  | 'elementSourceToWorkspace'
  | 'workspaceToElementSource'
  | 'getProjectedElementCount'
  | 'hasProjectedElement'
  | 'subscribeToAppliedChanges'
  | 'subscribeToFrameComplete'
  | 'getUndoHistoryDepth'
  | 'subscribeToSharedPublication'
  | 'subscribeToTransactionStatus'
  | 'observeSharedDataChannel'
  | 'configureSharedDeliverySequence'
  | 'applyRemoteCanonicalChangeSlices'
  | 'getPresetDependencies'

type CoreExtensionApiKeys =
  | 'setupInputSystem'
  | 'applyCanonicalChanges'
  | 'syncComputedToProperty'
  | 'updateElementProperties'
  | 'patchElementProperties'
  | 'updatePropertyComponents'
  | 'initRender'
  | 'renderIsReady'
  | 'registerRenderLayer'
  | 'unregisterRenderLayer'
  | 'setRenderLayerOrder'
  | 'createRenderGradientFillStyle'
  | 'createEvenOddFillStyle'
  | 'createMeshProjection'
  | 'registerRenderInteractionTargets'
  | 'updateRenderInteractionTarget'
  | 'unregisterRenderInteractionTarget'
  | 'clearRenderInteractionTargets'
  | 'registerRenderInteractionHandler'
  | 'unregisterRenderInteractionHandler'
  | 'sceneTreeInit'
  | 'sceneTreeLoadData'
  | 'sceneTreeSaveData'
  | 'createElement'
  | 'createElementInParent'
  | 'createElementsInParent'
  | 'createElementsInParentFromCanonicalData'
  | 'removeElementsFromCanonicalData'
  | 'getElementComputedData'
  | 'moveElements'
  | 'applyHierarchyMoves'
  | 'applyElementDataChanges'
  | 'removeSubtree'
  | 'removeSubtreeFromCanonicalData'
  | 'updateLocalComputedData'
  | 'patchLocalComputedData'
  | 'projectLocalComputedDataFromPropertyIds'
  | 'getAllElementsBounds'
  | 'isContainerType'
  | 'beginSelectionPreview'
  | 'selectByChannel'
  | 'selectElements'
  | 'selectVectorPoints'
  | 'selectVectorSegments'
  | 'setFeatureInteractionEnabled'
  | 'getFeatureInteraction'
  | 'updateFeatureInteraction'
  | 'runTransaction'
  | 'getSessionManager'
  | 'invokeFeatureTask'
  | 'cancelFeatureTask'
  | 'defineUIProperty'
  | 'registerUIProperty'
  | 'getUIProperty'
  | 'setUIProperty'
  | 'getUIPropertySubject'
  | 'onUIPropertyChange'
  | 'defineSystemProperty'
  | 'registerSystemProperty'
  | 'getSystemProperty'
  | 'setSystemProperty'
  | 'getSystemPropertyObservable'
  | 'hasSystemProperty'
  | 'unregisterSystemProperty'
  | 'registerEvent'
  | 'unregisterEvent'
  | 'subscribeEvent'
  | 'registerPropertySchema'
  | 'getPropertySchema'
  | 'getPropertyTypeDefinition'
  | 'redefinePropertyType'
  | 'definePropertyComponent'
  | 'registerPropertyComponent'
  | 'getPropertyComponent'
  | 'unregisterPropertyRegistration'
  | 'definePropertyChildRelation'
  | 'removePropertyChildRelation'
  | 'getPropertyChildRelations'
  | 'unregisterPropertyType'
  | 'defineComponent'
  | 'unregisterComponent'
  | 'defineComponentPropertyRelation'
  | 'removeComponentPropertyRelation'
  | 'getComponentPropertyRelations'
  | 'defineFeature'
  | 'getFeature'
  | 'unregisterFeature'
  | 'registerRenderStrategy'
  | 'unregisterRenderStrategy'
  | 'unregisterUIProperty'
  | 'getRegistration'
  | 'getRegistrations'
  | 'subscribeToRegistrationChanges'
  | 'getRegistrationRelations'
  | 'defineSelection'
  | 'registerSelection'
  | 'unregisterSelection'
  | 'getSelection'
  | 'registerDataChannelObserver'
  | 'unregisterDataChannelObserver'
  | 'registerSharedDataChannel'
  | 'unregisterSharedDataChannel'
  | 'hasSharedDataChannel'
  | 'createLocalSharedDataChannel'

type CorePresetInstallApiKeys =
  | 'setRenderEngineProvider'
  | 'hasRenderEngineProvider'
  | 'isCompositionOpen'
  | 'isStartupOpen'
  | 'registerEvent'
  | 'unregisterEvent'
  | 'registerRenderLayer'
  | 'unregisterRenderLayer'
  | 'createRenderGradientFillStyle'
  | 'registerDataChannelObserver'
  | 'unregisterDataChannelObserver'
  | 'registerSharedDataChannel'
  | 'unregisterSharedDataChannel'
  | 'hasSharedDataChannel'
  | 'createLocalSharedDataChannel'
  | 'registerPropertySchema'
  | 'getPropertyTypeDefinition'
  | 'redefinePropertyType'
  | 'definePropertyComponent'
  | 'unregisterPropertyRegistration'
  | 'definePropertyChildRelation'
  | 'removePropertyChildRelation'
  | 'getPropertyChildRelations'
  | 'unregisterPropertyType'
  | 'defineComponent'
  | 'unregisterComponent'
  | 'defineComponentPropertyRelation'
  | 'removeComponentPropertyRelation'
  | 'getComponentPropertyRelations'
  | 'defineFeature'
  | 'getFeature'
  | 'unregisterFeature'
  | 'registerRenderStrategy'
  | 'unregisterRenderStrategy'
  | 'unregisterUIProperty'
  | 'getRegistration'
  | 'getRegistrations'
  | 'getRegistrationRelations'
  | 'defineSelection'
  | 'unregisterSelection'
  | 'getSelection'
  | 'defineUIProperty'
  | 'defineSystemProperty'
  | 'hasSystemProperty'
  | 'unregisterSystemProperty'
  | 'getSystemPropertyObservable'
  | 'getPresetDependencies'

export type CoreBasicAPIs = Pick<Core, CoreBasicApiKeys>
export type CoreExtensionAPIs = Pick<Core, CoreExtensionApiKeys>
export type CoreConcreteAPIs = CoreBasicAPIs & CoreExtensionAPIs
export type CorePresetInstallAPIs = Pick<
  CoreConcreteAPIs,
  CorePresetInstallApiKeys
> &
  Partial<Pick<CoreConcreteAPIs, 'registerRuntimeCleanup'>>
export type CorePresetDependencies = ReturnType<
  CorePresetInstallAPIs['getPresetDependencies']
>

export { Core }

export type { HistoryGroupAPIs } from './types/history.js'

export type {
  ElementPropertyIntentAPIs,
  ElementPropertyTarget,
  ElementPropertyOverride,
  ElementPropertyOverrideReset,
  ElementPropertySharing
} from './types/property-intents.js'

export type { PropertyMutationReceipt } from './types/property-mutation-receipt.js'
