export const sectionId = 'etching:section'
export const ComponentTypes = {
  ETCHING: 'etching-section',
  ETCHING_RESULT: 'etching-result',
  BODY: 'sim-body',
  CANDIDATE: 'sim-candidate',
  EXPERIMENT: 'sim-experiment',
  RUN_REFERENCE: 'sim-run-reference'
} as const
export const PropertyTypes = {
  ETCHING: 'etching-section-properties',
  ETCHING_RESULT: 'etching-result-properties',
  BODY: 'sim-body-properties',
  CANDIDATE: 'sim-candidate-properties',
  EXPERIMENT: 'sim-experiment-properties',
  RUN_REFERENCE: 'sim-run-reference-properties'
} as const
export const PropertyNames = {
  ETCHING: 'section',
  ETCHING_RESULT: 'etchingResult',
  BODY: 'body',
  CANDIDATE: 'candidate',
  EXPERIMENT: 'experiment',
  RUN_REFERENCE: 'runReference'
} as const
export const PropertyFields = {
  ETCHING: 'sectionInput',
  ETCHING_RESULT: 'etchingEvidence',
  BODY: 'bodyParameters',
  CANDIDATE: 'candidateParameters',
  EXPERIMENT: 'experimentDefinition',
  RUN_REFERENCE: 'runReference'
} as const
