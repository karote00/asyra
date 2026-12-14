/** A command supplied by the host. Arguments remain opaque to the runner. */
export interface BatchAction<T = unknown> {
  readonly id: string
  readonly name: string
  readonly arguments: T
}

export interface BatchActionResult<T> {
  readonly actionId: string
  readonly actionName: string
  readonly result: T
}

export type BatchActionHandler<Input, Output> = (
  input: Input,
  signal?: AbortSignal
) => Output | Promise<Output>

/** Accept a Map or an existing host registry without copying its entries. */
export interface BatchActionRegistry<Input, Output> {
  get(name: string): BatchActionHandler<Input, Output> | undefined
}

/** Run already bound work in order. A rejection leaves earlier effects to the host. */
export async function executeBatchActions<T>(
  actions: readonly (() => T | Promise<T>)[],
  signal?: AbortSignal
): Promise<readonly T[]> {
  const results: T[] = []

  for (const execute of actions) {
    signal?.throwIfAborted()
    results.push(await execute())
  }

  return Object.freeze(results)
}

/** Resolve all names before the first effect. Pin handlers and inputs for this run. */
export async function batchActions<Input, Output>(
  actions: readonly BatchAction<Input>[],
  registry: BatchActionRegistry<Input, Output>,
  signal?: AbortSignal
): Promise<readonly BatchActionResult<Output>[]> {
  signal?.throwIfAborted()

  if (!actions.length) {
    throw new Error('A batch requires at least one action')
  }

  const ids = new Set<string>()
  const bound = []

  for (const { id, name, arguments: input } of actions) {
    signal?.throwIfAborted()

    if (!id.trim() || !name.trim() || ids.has(id)) {
      throw new Error('Batch actions require unique IDs and nonempty names')
    }

    ids.add(id)
    const execute = registry.get(name)

    if (typeof execute !== 'function') {
      throw new Error(`Unknown batch action: ${name}`)
    }

    bound.push(async () =>
      Object.freeze({
        actionId: id,
        actionName: name,
        result: await execute(input, signal)
      })
    )
  }

  return executeBatchActions(bound, signal)
}
