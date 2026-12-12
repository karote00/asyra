export function openLab(
  root: string,
  failures?: number
): Promise<{
  directory: string
  port: number
  pid: number
  readonly requests: number
  dispose: () => Promise<void>
}>
