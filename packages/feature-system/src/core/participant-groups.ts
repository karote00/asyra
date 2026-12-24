import type { FeatureInteraction } from '../types/registry.js'

interface Participant extends FeatureInteraction {
  featureName: string
}

/** Sequence and identity are local to the registries sharing an input runtime. */
export class ParticipantOrder {
  private readonly sequence = new WeakMap<Participant, number>()

  private next = 0

  assign(participant: Participant, original?: Participant) {
    this.sequence.set(
      participant,
      original ? this.sequenceOf(original) : this.next++
    )
  }

  private sequenceOf(participant: Participant): number {
    const id = this.sequence.get(participant)

    if (id === undefined) {
      throw new Error('Unknown participant')
    }

    return id
  }

  readonly compare = (a: Participant, b: Participant) =>
    b.priority - a.priority || this.sequenceOf(a) - this.sequenceOf(b)

  sameRegistration(a: Participant, b: Participant) {
    return this.sequenceOf(a) === this.sequenceOf(b)
  }

  // Both sources already own sorted snapshots. Only walk as far as needed.
  *merge<A extends Participant, B extends Participant>(
    left: readonly A[],
    right: readonly B[]
  ): Generator<A | B> {
    let i = 0
    let j = 0

    while (i < left.length || j < right.length) {
      if (
        j === right.length ||
        (i < left.length && this.compare(left[i], right[j]) <= 0)
      ) {
        yield left[i++]
      } else {
        yield right[j++]
      }
    }
  }
}

export interface Candidates<T> {
  readonly entries: readonly T[]
  allows(participant: T): boolean
  hasEligible(): boolean
}

/** A dispatch retains its ordered array until completion. Only writes publish new arrays. */
export class ParticipantGroups<T extends Participant> {
  private readonly groups = new Map<string, T[]>()

  constructor(readonly order = new ParticipantOrder()) {}

  get(key: string) {
    return this.groups.get(key)
  }

  capture(
    key: string,
    enabled?: (participant: T) => boolean
  ): Candidates<T> | undefined {
    const entries = this.get(key)

    if (!entries) {
      return
    }

    // Keep the original ordered array. Later writes can remove eligibility,
    // but they cannot add another registration to this input.
    const allows = (participant: T) =>
      (!enabled || enabled(participant)) &&
      !!this.isRegistered(key, entries, participant)

    return {
      entries,
      allows,

      hasEligible: () => entries.some(allows)
    }
  }

  keys() {
    return this.groups.keys()
  }

  add(key: string, participant: T) {
    this.order.assign(participant)
    this.groups.set(
      key,
      [...(this.groups.get(key) ?? []), participant].sort(this.order.compare)
    )
  }

  update(name: string, interaction: FeatureInteraction) {
    for (const [key, group] of this.groups) {
      if (!group.some((entry) => entry.featureName === name)) {
        continue
      }

      let reorder = false
      const updated = group.map((entry) => {
        if (entry.featureName !== name) {
          return entry
        }

        const next = { ...entry, ...interaction }

        this.order.assign(next, entry)
        reorder ||= entry.priority !== next.priority

        return next
      })

      this.groups.set(key, reorder ? updated.sort(this.order.compare) : updated)
    }
  }

  // Reconfiguration keeps an existing participant eligible. Removal and
  // re-registration, even with the same name and handler, replace its identity.
  isRegistered(key: string, group: T[], participant: T) {
    const current = this.groups.get(key)

    return (
      current === group ||
      current?.some((entry) => this.order.sameRegistration(entry, participant))
    )
  }

  remove(key: string, name: string, firstOnly = false): boolean {
    const group = this.groups.get(key)

    if (!group) {
      return false
    }

    const index = group.findIndex((entry) => entry.featureName === name)

    if (index < 0) {
      return false
    }

    const rest = firstOnly
      ? group.filter((_, i) => i !== index)
      : group.filter((entry) => entry.featureName !== name)

    if (rest.length) {
      this.groups.set(key, rest)
    } else {
      this.groups.delete(key)
    }

    return true
  }

  unregisterFeature(name: string): string[] {
    return [...this.groups.keys()].filter((key) => this.remove(key, name))
  }
}
