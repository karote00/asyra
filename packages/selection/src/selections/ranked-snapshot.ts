/// <reference lib="esnext.collection" />
export interface RankPage {
  key: number
  slots: (string | undefined)[]
  size: number
  shared: boolean
}

/**
 * Published pages never change. Only the current snapshot can use the live
 * lookup. An older snapshot builds its own index only if queried by ID.
 */
export class RankedSnapshot implements Set<string> {
  readonly [Symbol.toStringTag] = 'Set'

  private materialized?: Set<string>

  constructor(
    private readonly length: number,
    private pages: readonly RankPage[],
    private readonly repeated: boolean,
    private lookup?: (id: string) => boolean
  ) {}

  retire() {
    this.lookup = undefined
  }

  get size() {
    return this.materialized?.size ?? this.length
  }

  has(id: string): boolean {
    return this.lookup ? this.lookup(id) : this.native().has(id)
  }

  private *ordered(pages: readonly RankPage[]): Generator<string, undefined> {
    const seen = this.repeated ? new Set<string>() : undefined

    for (const page of pages) {
      for (const id of page.slots) {
        if (id !== undefined && !seen?.has(id)) {
          seen?.add(id)
          yield id
        }
      }
    }
  }

  values(): SetIterator<string> {
    return this.materialized?.values() ?? this.ordered(this.pages)
  }

  [Symbol.iterator]() {
    return this.values()
  }

  keys() {
    return this.values()
  }

  native(): Set<string> {
    if (!this.materialized) {
      const result = new Set<string>()

      for (const page of this.pages) {
        for (const id of page.slots) {
          if (id !== undefined) {
            result.add(id)
          }
        }
      }

      this.materialized = result
      this.lookup = undefined
      this.pages = []
    }

    return this.materialized
  }

  entries() {
    return this.native().entries()
  }

  forEach(
    callback: (value: string, key: string, set: Set<string>) => void,
    thisArg?: unknown
  ) {
    this.native().forEach((id) => callback.call(thisArg, id, id, this))
  }

  union<U>(other: ReadonlySetLike<U>) {
    return this.native().union(other)
  }

  intersection<U>(other: ReadonlySetLike<U>) {
    return this.native().intersection(other)
  }

  difference<U>(other: ReadonlySetLike<U>) {
    return this.native().difference(other)
  }

  symmetricDifference<U>(other: ReadonlySetLike<U>) {
    return this.native().symmetricDifference(other)
  }

  isSubsetOf(other: ReadonlySetLike<unknown>) {
    return this.native().isSubsetOf(other)
  }

  isSupersetOf(other: ReadonlySetLike<unknown>) {
    return this.native().isSupersetOf(other)
  }

  isDisjointFrom(other: ReadonlySetLike<unknown>) {
    return this.native().isDisjointFrom(other)
  }

  add(id: string) {
    this.native().add(id)

    return this
  }

  delete(id: string) {
    return this.native().delete(id)
  }

  clear() {
    this.lookup = undefined
    this.pages = []
    if (this.materialized) {
      this.materialized.clear()
    } else {
      this.materialized = new Set()
    }
  }
}
