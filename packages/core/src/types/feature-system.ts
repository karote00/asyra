import type { CorePackages, FeatureSystem } from '@asyra/feature-system'

export interface FeatureSystemAPIs extends Pick<
  FeatureSystem,
  'getSessionManager' | 'invokeFeatureTask' | 'cancelFeatureTask'
> {
  initFeatureSystem: (packages: CorePackages) => void
}
