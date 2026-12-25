import type { FeatureInteraction, FeatureSystem } from '@asyra/feature-system'

export const createFeatureSystemAPIs = (features: FeatureSystem) => ({
  getFeatureInteraction: (name: string) =>
    features.getFeatureRegistry().getInteraction(name),

  updateFeatureInteraction: (
    name: string,
    patch: Partial<FeatureInteraction>
  ) => features.getFeatureRegistry().updateInteraction(name, patch),

  getSessionManager: features.getSessionManager,
  invokeFeatureTask: features.invokeFeatureTask,
  cancelFeatureTask: features.cancelFeatureTask
})
