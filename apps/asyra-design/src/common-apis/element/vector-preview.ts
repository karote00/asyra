import type { ComputedDataPatch, DataTypes } from '@asyra/utils'

// The gesture retains field names and record identities only. A later sample
// can update a different handle or remove a control inserted earlier.
export class VectorPreview {
  private readonly fields = new Set<string>()

  private readonly records = new Map<string, Set<string>>()

  include(patch: ComputedDataPatch) {
    for (const key in patch.values) {
      this.fields.add(key)
    }

    for (const key in patch.records) {
      const record = patch.records[key]
      let ids = this.records.get(key)

      if (!ids) {
        ids = new Set()
        this.records.set(key, ids)
      }

      for (const id in record.set) {
        ids.add(id)
      }

      for (const id of record.remove ?? []) {
        ids.add(id)
      }
    }
  }

  finalPatch(
    read: (keys: string[]) => Record<string, unknown> | undefined
  ): ComputedDataPatch | undefined {
    if (!this.fields.size && !this.records.size) {
      return
    }

    const current = read([...this.fields, ...this.records.keys()])

    if (!current) {
      throw new Error('Missing vector for preview settlement')
    }

    const patch: ComputedDataPatch = {}

    for (const key of this.fields) {
      patch.values ??= {}
      patch.values[key] = current[key] as DataTypes
    }

    for (const [key, ids] of this.records) {
      const values = current[key] as Record<string, DataTypes>

      patch.records ??= {}
      const record: NonNullable<ComputedDataPatch['records']>[string] = {}

      for (const id of ids) {
        if (Object.hasOwn(values, id)) {
          record.set ??= {}
          record.set[id] = values[id]
        } else {
          record.remove ??= []
          record.remove.push(id)
        }
      }

      patch.records[key] = record
    }

    return patch
  }
}
