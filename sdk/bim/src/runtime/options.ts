import type { BimOptions } from '../types/editor.js'

export function resolveOptions(target: HTMLElement, options: BimOptions) {
  if (
    !target?.isConnected ||
    target.ownerDocument !== globalThis.document ||
    !(target instanceof globalThis.HTMLElement) ||
    target instanceof globalThis.HTMLCanvasElement
  ) {
    throw new TypeError(
      'Attach an HTML container in the current document before mounting BIM'
    )
  }

  const {
    label = 'BIM editor',
    storageKey,
    theme,
    document,
    factory,
    signal,
    ...initial
  } = options

  if (typeof label !== 'string' || !label.trim()) {
    throw new TypeError('A label is required')
  }

  if (
    storageKey !== undefined &&
    (typeof storageKey !== 'string' || !storageKey.trim())
  ) {
    throw new TypeError('Use a nonempty storage key')
  }

  if (document !== undefined && typeof document !== 'string') {
    throw new TypeError('Expected a serialized model')
  }

  signal?.throwIfAborted()

  return { label, storageKey, theme, document, factory, signal, initial }
}
