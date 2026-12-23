/** Index only registration metadata. Invocation results and traces stay live. */
export function deliveryCatalog<T extends { registeredName: string }>(host: {
  readonly revision: number
  definitions(): readonly T[]
}) {
  let cached:
    | {
        revision: number
        definitions: readonly T[]
        byName: ReadonlyMap<string, T>
      }
    | undefined

  return () => {
    const revision = host.revision

    if (cached?.revision === revision) {
      return cached
    }

    const definitions = host.definitions()
    const byName = new Map(
      definitions.map((item) => [item.registeredName, item])
    )

    if (byName.size !== definitions.length) {
      throw new Error('Duplicate registration in delivery audit')
    }

    cached = { revision, definitions, byName }

    return cached
  }
}
