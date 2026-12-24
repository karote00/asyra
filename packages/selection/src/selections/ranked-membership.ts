import type { RankedChanges, SelectionDelta } from '@asyra/utils'
import { RankedSnapshot, type RankPage } from './ranked-snapshot.js'

const PAGE_SIZE = 128

function checkRank(rank: number) {
  if (!Number.isSafeInteger(rank) || rank < 0) {
    throw new RangeError('Expected a nonnegative integer rank')
  }
}

/** Source ranks are nonnegative. Initial (toggle) members precede them. */
export class RankedMembership {
  private readonly pages = new Map<number, RankPage>()

  private readonly initial = new Map<string, number>()

  private readonly counts = new Map<string, number>()

  // A hit on an initial member removes it from the result. Only these
  // hidden hits need a lookup outside the published rank pages.
  private readonly hidden = new Map<number, string>()

  private repeated = 0

  constructor(initial: readonly string[]) {
    for (const id of initial) {
      if (!this.initial.has(id)) {
        const rank = this.initial.size - initial.length

        this.initial.set(id, rank)
        this.write(rank, id)
      }
    }
  }

  private readonly selected = (id: string) =>
    this.initial.has(id) !== this.counts.has(id)

  private read(rank: number) {
    checkRank(rank)

    return (
      this.pages.get(Math.floor(rank / PAGE_SIZE))?.slots[rank % PAGE_SIZE] ??
      this.hidden.get(rank)
    )
  }

  private write(rank: number, id?: string) {
    const key = Math.floor(rank / PAGE_SIZE)
    const slot = rank - key * PAGE_SIZE
    let page = this.pages.get(key)

    if (!page) {
      page = { key, slots: [], size: 0, shared: false }
      this.pages.set(key, page)
    } else if (page.shared) {
      page = { key, slots: page.slots.slice(), size: page.size, shared: false }
      this.pages.set(key, page)
    }

    page.slots[slot] = id
    page.size += id === undefined ? -1 : 1
    if (!page.size) {
      this.pages.delete(key)
    }
  }

  apply(
    previous: ReadonlySet<string>,
    changes: RankedChanges,
    resolve: (id: string) => string | null
  ): (SelectionDelta & { current: Set<string> }) | undefined {
    if (!changes.reset && !changes.added.length && !changes.removed.length) {
      return
    }

    // Record prior membership before changing its live count. A previously
    // absent member needs only its first rank, for ordered additions.
    const touched = new Map<string, number | null>()

    const remember = (id: string, rank: number) => {
      const known = touched.get(id)

      if (known === undefined) {
        touched.set(id, previous.has(id) ? null : rank)
      } else if (known !== null && rank < known) {
        touched.set(id, rank)
      }
    }

    // A resolver may consult the published selection. Resolve only incoming
    // ranks, before touching any of the counts it can read.
    const targets = changes.added.map(({ id }) => resolve(id))

    for (const rank of changes.removed) {
      const id = this.read(rank)

      if (id === undefined) {
        continue
      }

      const count = this.counts.get(id)

      if (count === undefined) {
        throw new Error('Missing member for occupied rank')
      }

      const initial = this.initial.get(id)

      if (initial === undefined) {
        this.write(rank)
        if (count === 2) {
          this.repeated--
        }
      } else {
        this.hidden.delete(rank)
        if (count === 1) {
          this.write(initial, id)
        }
      }

      if (count > 1) {
        this.counts.set(id, count - 1)
      } else {
        remember(id, initial ?? rank)
        this.counts.delete(id)
      }
    }

    for (let i = 0; i < targets.length; i++) {
      const id = targets[i]

      if (id === null) {
        continue
      }

      const { rank } = changes.added[i]

      if (this.read(rank) !== undefined) {
        throw new Error('Rank is already occupied')
      }

      const count = this.counts.get(id) ?? 0
      const initial = this.initial.get(id)

      if (initial === undefined) {
        this.write(rank, id)
        if (count === 1) {
          this.repeated++
        }
      } else {
        this.hidden.set(rank, id)
        if (!count) {
          this.write(initial)
        }
      }

      if (!count || touched.has(id)) {
        remember(id, rank)
      }

      this.counts.set(id, count + 1)
    }

    const removed: string[] = []
    const added: string[] = []

    if (changes.reset) {
      for (const id of previous) {
        if (!this.selected(id)) {
          removed.push(id)
        }
      }

      this.initial.forEach((rank, id) => {
        if (!this.counts.has(id)) {
          remember(id, rank)
        }
      })
    }

    touched.forEach((rank, id) => {
      if (this.selected(id)) {
        if (rank !== null) {
          added.push(id)
        }
      } else if (rank === null && !changes.reset) {
        removed.push(id)
      }
    })

    if (!removed.length && !added.length) {
      return
    }

    const firstRank = (id: string) => {
      const rank = touched.get(id)

      if (typeof rank !== 'number') {
        throw new Error('Missing first rank for added member')
      }

      return rank
    }

    added.sort((a, b) => firstRank(a) - firstRank(b))
    const pages = [...this.pages.values()].sort((a, b) => a.key - b.key)

    for (const page of pages) {
      page.shared = true
    }

    const current = new RankedSnapshot(
      previous.size + added.length - removed.length,
      pages,
      this.repeated > 0,
      this.selected
    )

    return { previous, current, added, removed }
  }
}
