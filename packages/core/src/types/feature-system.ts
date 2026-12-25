import type { FeatureRegistry, FeatureSystem } from '@asyra/feature-system'

export interface FeatureSystemAPIs extends Pick<
  FeatureSystem,
  'getSessionManager' | 'invokeFeatureTask' | 'cancelFeatureTask'
> {
  getFeatureInteraction: FeatureRegistry['getInteraction']
  updateFeatureInteraction: FeatureRegistry['updateInteraction']
}
