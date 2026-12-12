export const patternId = 'pattern:study'
export const opticalId = 'optics:interference'
export const headIds = ['optics:head-a', 'optics:head-b'] as const
export const waferId = 'wafer:oxide-process'
export const sectionId = 'etching:section'
export const ComponentTypes = {
  PATTERN: 'pattern-study',
  PATTERN_RESULT: 'pattern-report',
  OPTICAL: 'optical-experiment',
  OPTICAL_HEAD: 'optical-head',
  OPTICAL_RESULT: 'optical-result',

  WAFER: 'wafer-substrate',
  WAFER_RESULT: 'wafer-process-result',
  ETCHING: 'etching-section',
  ETCHING_RESULT: 'etching-result',
  BODY: 'sim-body',
  CANDIDATE: 'sim-candidate',
  EXPERIMENT: 'sim-experiment',
  RUN_REFERENCE: 'sim-run-reference'
} as const
export const PropertyTypes = {
  PATTERN: 'pattern-study-properties',
  PATTERN_RESULT: 'pattern-report-properties',
  OPTICAL: 'illumination-properties',
  OPTICAL_HEAD: 'emitter-properties',
  OPTICAL_RESULT: 'exposure-properties',

  WAFER: 'wafer-recipe-properties',
  WAFER_RESULT: 'wafer-result-properties',
  ETCHING: 'etching-section-properties',
  ETCHING_RESULT: 'etching-result-properties',
  BODY: 'sim-body-properties',
  CANDIDATE: 'sim-candidate-properties',
  EXPERIMENT: 'sim-experiment-properties',
  RUN_REFERENCE: 'sim-run-reference-properties'
} as const
export const PropertyNames = {
  PATTERN: 'pattern-input',
  PATTERN_RESULT: 'pattern-evidence',
  OPTICAL: 'illumination',
  OPTICAL_HEAD: 'emitter',
  OPTICAL_RESULT: 'exposure',

  WAFER: 'waferRecipe',
  WAFER_RESULT: 'waferResult',
  ETCHING: 'section',
  ETCHING_RESULT: 'etchingResult',
  BODY: 'body',
  CANDIDATE: 'candidate',
  EXPERIMENT: 'experiment',
  RUN_REFERENCE: 'runReference'
} as const
export const PropertyFields = {
  PATTERN: 'patternInput',
  PATTERN_RESULT: 'patternEvidence',
  OPTICAL: 'illuminationSettings',
  OPTICAL_HEAD: 'emitterSettings',
  OPTICAL_RESULT: 'exposureEvidence',

  WAFER: 'processRecipe',
  WAFER_RESULT: 'processEvidence',
  ETCHING: 'sectionInput',
  ETCHING_RESULT: 'etchingEvidence',
  BODY: 'bodyParameters',
  CANDIDATE: 'candidateParameters',
  EXPERIMENT: 'experimentDefinition',
  RUN_REFERENCE: 'runReference'
} as const
