import type { FeatureSystem } from '@asyra/feature-system'

export const createFeatureSystemAPIs = (features: FeatureSystem) => ({
  initFeatureSystem: features.setCorePackages,
  getSessionManager: features.getSessionManager,
  invokeFeatureTask: features.invokeFeatureTask,
  cancelFeatureTask: features.cancelFeatureTask
})
