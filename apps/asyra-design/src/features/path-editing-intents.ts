import type {
  StructuralVectorChangedRecord,
  StructuralVectorOperation,
  StructuralVectorOperationPatchIntent
} from '../common-apis/element/vector-operation-intent'

export const createStructuralVectorOperationPatchIntent = ({
  elementId,
  operation,
  inputIds,
  changedRecords,
  undoable
}: {
  elementId: string
  operation: StructuralVectorOperation
  inputIds: readonly string[]
  changedRecords: readonly StructuralVectorChangedRecord[]
  undoable: boolean
}): StructuralVectorOperationPatchIntent | null => {
  if (!elementId || inputIds.length === 0 || changedRecords.length === 0) {
    return null
  }

  return {
    kind: 'operation-scoped-topology-patch-intent',
    routeId: 'structural-vector-operation',
    ownerStage: 'Interaction',
    operation,
    elementId,
    patch: {
      changedRecords: [...changedRecords],
      undoable
    },
    inputEvidence: {
      operation,
      inputIds: [...inputIds]
    },
    outputRevision: [
      'structural-vector-operation',
      operation,
      elementId,
      changedRecords.join('|'),
      undoable ? 'undoable' : 'transient'
    ].join(':')
  }
}
