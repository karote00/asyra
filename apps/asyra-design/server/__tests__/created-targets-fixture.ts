import { isRecord } from '@asyra/utils'

// Use only when the assertion consumes roots, fields or a workflow outcome.
// Keep the recording immutable and retain the authored children, surface
// boundaries, motifs, step references and target selectors in their original order.
export function sampleDrawing<T>(
  source: T,
  patternKeys: readonly string[] = []
): T {
  const sample = structuredClone(source)

  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit)

      return
    }

    if (!isRecord(node)) {
      return
    }

    if (node.type === 'surface-grid') {
      const { rows, columns } = node

      // Preserve singleton axes, interior cells and the longer grid direction.
      if (typeof rows === 'number' && typeof columns === 'number') {
        node.rows = Math.min(rows, rows > columns ? 4 : 3)
        node.columns = Math.min(columns, columns > rows ? 4 : 3)
      }
    }

    // Axis counts can determine which generated keys exist. Only opt in
    // patterns whose individual repetitions are outside the target contract.
    if (
      node.type === 'pattern' &&
      typeof node.key === 'string' &&
      patternKeys.includes(node.key) &&
      Array.isArray(node.axes)
    ) {
      for (const axis of node.axes) {
        if (isRecord(axis) && typeof axis.count === 'number') {
          axis.count = Math.min(axis.count, 3)
        }
      }
    }

    for (const key of [
      'operations',
      'arguments',
      'draft',
      'children',
      'members'
    ]) {
      if (Object.hasOwn(node, key)) {
        visit(node[key])
      }
    }
  }

  visit(sample)

  return sample
}
