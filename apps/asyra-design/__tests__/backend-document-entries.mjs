// Only these public, environment-independent document modules may enter a service.
export const backendDocumentEntries = [
  'app-protocol-types',
  'document-canonical-reducer',
  'document-persistence-error',
  'document-persistence-observation',
  'document-publication',
  'initial-document',
  'protocol',
  'wire-values'
].map((name) => '@asyra/collaboration/document/' + name)
