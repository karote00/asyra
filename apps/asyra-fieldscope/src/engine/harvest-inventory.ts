import {
  basketLanding,
  type BasketItem,
  type BasketLanding
} from '../domain/harvest-basket'
import { initialSession, type Session } from '../domain/harvester-session'
import type { harvestCandidates } from './harvester-field'

export type Candidate = ReturnType<typeof harvestCandidates>[number]
interface Deposit {
  source: Candidate
  landing: BasketLanding
}

export function reserved(
  source: Candidate,
  landing: BasketLanding,
  items: readonly BasketItem[]
) {
  const checked = basketLanding(source.target, landing.release, items)

  return (
    !!checked &&
    checked.roll === landing.roll &&
    checked.item.center.every((value, i) => value === landing.item.center[i])
  )
}

/** A load stays active until it is settled. An abandoned load is never a deposit. */
export class HarvestInventory {
  readonly deposits: Deposit[] = []

  private active?: Deposit

  private cancelled = false

  private occupied: readonly BasketItem[]

  constructor(initial: readonly BasketItem[] = []) {
    this.occupied = initial
  }

  get items() {
    return this.occupied
  }

  get harvested() {
    return this.deposits.map((d) => d.source.selected)
  }

  get count() {
    return this.deposits.length
  }

  get current() {
    return this.active?.source
  }

  cancel() {
    this.cancelled = true
  }

  preview(source: Candidate, live: Session): Session | undefined {
    if (
      this.cancelled ||
      this.active ||
      live.fruit.holder !== null ||
      live.fruit.settling ||
      (live.fruit.cut && !live.fruit.placed) ||
      this.deposits.some((d) => d.source.selected.id === source.selected.id)
    ) {
      return
    }

    return {
      ...live,
      target: source.target,
      fruit: initialSession(source.target).fruit
    }
  }

  begin(source: Candidate, live: Session, landing: BasketLanding) {
    const start = this.preview(source, live)

    if (!start || !reserved(source, landing, this.items)) {
      return
    }

    this.active = { source, landing }

    return start
  }

  permits(live: Session, items = this.items) {
    const entry = this.active

    if (
      this.cancelled ||
      !entry ||
      !live.target ||
      !reserved(entry.source, entry.landing, items)
    ) {
      return false
    }

    return live.target.center.every(
      (value, i) => value === entry.source.target.center[i]
    )
  }

  atRelease(live: Session, next: Session) {
    const landing = this.active?.landing

    return (
      !!landing &&
      live.fruit.position.every(
        (v, i) => Math.abs(v - landing.release[i]) < 1e-9
      ) &&
      next.fruit.roll === landing.roll &&
      next.fruit.position.every((v, i) => v === landing.item.center[i])
    )
  }

  settle(live: Session) {
    const entry = this.active
    const { fruit } = live

    if (
      !entry ||
      !this.permits(live) ||
      !fruit.cut ||
      !fruit.placed ||
      fruit.settling ||
      fruit.holder !== null ||
      fruit.roll !== entry.landing.roll ||
      !fruit.position.every((v, i) => v === entry.landing.item.center[i])
    ) {
      return false
    }

    this.deposits.push(entry)
    this.occupied = [...this.items, entry.landing.item]
    this.active = undefined

    return true
  }
}
