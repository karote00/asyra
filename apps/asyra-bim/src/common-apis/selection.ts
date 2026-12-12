export interface SelectionIntent {
  toggle?: boolean
  range?: readonly string[]
}

/** Product semantics only; Core remains the selection owner. */
export function nextSelection(
  current: readonly string[],
  id: string | null,
  intent: SelectionIntent,
  anchor: string | null
): string[] {
  if (!id) {
    return intent.toggle || intent.range ? [...current] : []
  }

  if (intent.range) {
    const order = intent.range
    const start =
      anchor && current.includes(anchor) && order.includes(anchor)
        ? order.indexOf(anchor)
        : order.findIndex((value) => current.includes(value))
    const end = order.indexOf(id)

    if (end < 0) {
      return [...current]
    }

    const added =
      start < 0
        ? [id]
        : order.slice(Math.min(start, end), Math.max(start, end) + 1)

    return [...new Set([...current, ...added])]
  }

  if (intent.toggle) {
    return current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id]
  }

  return [id]
}
