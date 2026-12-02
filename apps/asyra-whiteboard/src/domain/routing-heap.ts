/** A stable min-heap local to one directional route search. */
export class RouteHeap<T> {
  private values: T[] = []

  constructor(private compare: (a: T, b: T) => number) {}

  get size() {
    return this.values.length
  }

  push(value: T) {
    let index = this.values.length

    this.values.push(value)
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      const previous = this.values[parent]

      if (previous === undefined || this.compare(previous, value) <= 0) {
        break
      }

      this.values[index] = previous
      index = parent
    }

    this.values[index] = value
  }

  pop(): T | undefined {
    const first = this.values[0]
    const last = this.values.pop()

    if (this.values.length && last !== undefined) {
      let index = 0

      while (index * 2 + 1 < this.values.length) {
        let child = index * 2 + 1
        const left = this.values[child]
        const right = this.values[child + 1]

        if (
          left !== undefined &&
          right !== undefined &&
          this.compare(right, left) < 0
        ) {
          child++
        }

        const next = this.values[child]

        if (next === undefined || this.compare(last, next) <= 0) {
          break
        }

        this.values[index] = next
        index = child
      }

      this.values[index] = last
    }

    return first
  }
}
