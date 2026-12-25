import type { Rect } from '@asyra/utils'

export interface Edges {
  x: number
  y: number
  right: number
  bottom: number
}

export function readRegionBounds(bounds: Rect) {
  if (!bounds) {
    throw new Error('Region bounds must be finite with nonnegative dimensions')
  }

  const { x, y, width, height } = bounds
  const right = x + width
  const bottom = y + height

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(right) ||
    !Number.isFinite(bottom) ||
    width < 0 ||
    height < 0
  ) {
    throw new Error('Region bounds must be finite with nonnegative dimensions')
  }

  return { x, y, width, height, right, bottom }
}

interface Cell<T> {
  x: number
  y: number
  entries: Map<T, Edges>
  size: number
}

interface Level<T> {
  // Full scans must preserve insertion order across interleaved columns.
  cells: Set<Cell<T>>
  columns: Map<number, Map<number, Cell<T>>>
}

/** One cell per entry; large extents use a coarser level instead of duplicating IDs. */
export class RegionIndex<T> {
  private readonly levels = new Map<number, Level<T>>()

  private readonly locations = new Map<T, Cell<T>>()

  set(id: T, bounds: Rect): void {
    const box = readRegionBounds(bounds)
    const size =
      2 **
      Math.min(1023, Math.ceil(Math.log2(Math.max(box.width, box.height, 1))))
    const x = Math.floor((box.x + box.width / 2) / size)
    const y = Math.floor((box.y + box.height / 2) / size)
    const entry = { x: box.x, y: box.y, right: box.right, bottom: box.bottom }
    const previous = this.locations.get(id)

    if (previous) {
      if (previous.size === size && previous.x === x && previous.y === y) {
        previous.entries.set(id, entry)

        return
      }

      this.removeEntry(id, previous)
    }

    let level = this.levels.get(size)

    if (!level) {
      level = { cells: new Set(), columns: new Map() }
      this.levels.set(size, level)
    }

    let column = level.columns.get(x)

    if (!column) {
      column = new Map()
      level.columns.set(x, column)
    }

    let cell = column.get(y)

    if (!cell) {
      cell = { x, y, size, entries: new Map() }
      column.set(y, cell)
      level.cells.add(cell)
    }

    cell.entries.set(id, entry)
    this.locations.set(id, cell)
  }

  has(id: T): boolean {
    return this.locations.has(id)
  }

  delete(id: T): void {
    const cell = this.locations.get(id)

    if (cell) {
      this.removeEntry(id, cell)
      this.locations.delete(id)
    }
  }

  private removeEntry(id: T, cell: Cell<T>): void {
    cell.entries.delete(id)
    if (cell.entries.size) {
      return
    }

    const level = this.levels.get(cell.size)

    const column = level?.columns.get(cell.x)

    if (!level || column?.get(cell.y) !== cell || !level.cells.delete(cell)) {
      throw new Error('Region index location has no owning cell')
    }

    column.delete(cell.y)
    if (!column.size) {
      level.columns.delete(cell.x)
    }

    if (!level.cells.size) {
      this.levels.delete(cell.size)
    }
  }

  query(bounds: Rect) {
    return this.scan(readRegionBounds(bounds))
  }

  // The scene validates the range before preparing any pending geometry.
  scan(range: Edges, accept?: (id: T, box: Edges) => boolean) {
    const { x: left, y: top, right, bottom } = range
    const result = { values: [] as T[], visitedCells: 0, checkedEntries: 0 }

    const checkEntry = (entry: Edges, id: T) => {
      result.checkedEntries++
      if (
        entry.x <= right &&
        entry.right >= left &&
        entry.y <= bottom &&
        entry.bottom >= top &&
        (!accept || accept(id, entry))
      ) {
        result.values.push(id)
      }
    }

    const visit = (cell: Cell<T> | undefined) => {
      result.visitedCells++
      if (!cell) {
        return
      }

      cell.entries.forEach(checkEntry)
    }

    for (const [size, { cells, columns }] of this.levels) {
      // Full cell padding covers the largest entry in this level, including boundaries.
      const minX = Math.floor(left / size) - 1
      const maxX = Math.floor(right / size) + 1
      const minY = Math.floor(top / size) - 1
      const maxY = Math.floor(bottom / size) + 1
      const cellCount = (maxX - minX + 1) * (maxY - minY + 1)

      if (
        cellCount <= cells.size &&
        [minX, maxX, minY, maxY].every(Number.isSafeInteger)
      ) {
        for (let x = minX; x <= maxX; x++) {
          const column = columns.get(x)

          if (!column) {
            continue
          }

          for (let y = minY; y <= maxY; y++) {
            visit(column.get(y))
          }
        }
      } else {
        for (const cell of cells.values()) {
          if (
            cell.x >= minX &&
            cell.x <= maxX &&
            cell.y >= minY &&
            cell.y <= maxY
          ) {
            visit(cell)
          } else {
            result.visitedCells++
          }
        }
      }
    }

    return result
  }
}
