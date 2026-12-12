import type { WorkspaceTools } from '../types/editor.js'

type Common = WorkspaceTools['common']

// Late binding keeps retained methods attached to the current editor session.
export function bindMethods<T extends object>(catalog: T, current: () => T): T {
  return Object.fromEntries(
    Object.keys(catalog).map((key) => [
      key,
      (...args: unknown[]) => {
        const owner = current()

        return Reflect.apply(
          owner[key as keyof T] as (...args: unknown[]) => unknown,
          owner,
          args
        )
      }
    ])
  ) as T
}

export function bindCommonGroup<K extends keyof Common>(
  key: K,
  current: () => Common
) {
  return [
    key,
    Object.freeze(bindMethods(current()[key], () => current()[key]))
  ] as const
}
