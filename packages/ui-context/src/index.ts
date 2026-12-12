import uiContext, { UIContext } from './ui-context.js'

export { UIContext }
export type {
  ComputedProjection,
  ComputedProjectionSource
} from './computed-projection.js'
export { propertyRegistry } from './property-registry.js'
export type {
  PropertyValue,
  PropertyRegistration,
  TriggerConfig,
  PropertyComputeContext
} from './property-registry.js'
export default uiContext
