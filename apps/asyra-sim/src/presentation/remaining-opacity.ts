export function remainingOpacity(time: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (time - start) / (end - start)))

  return 1 - t * t * (3 - 2 * t)
}
