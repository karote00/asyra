'use client'
import {
  createElement,
  useCallback,
  useContext,
  useSyncExternalStore,
  type CSSProperties,
  type ReactElement
} from 'react'
import { scope } from './scope.js'
import { bimTag, type BimElement } from '../element.js'
import type { BimOptions, BimEditor } from '../index.js'

// Install object properties and listeners together on the first client render.
const subscribe = () => () => undefined

const client = () => true

const server = () => false

export interface BimProps extends BimOptions {
  style?: CSSProperties
  className?: string
  onMount?: (editor: BimEditor) => void
  onMountError?: (error: unknown) => void
}

/** The custom element owns startup and cleanup, including StrictMode and hydration. */
export function BimWorkspace({
  style,
  className,
  onMount,
  onMountError,
  ...options
}: BimProps): ReactElement | null {
  const hydrated = useSyncExternalStore(subscribe, client, server)
  const provider = useContext(scope.Context)
  const bind = useCallback(
    (host: BimElement | null) => {
      if (!host) {
        return
      }

      const release = provider?.bind(host)

      return () => release?.()
    },
    [provider]
  )

  if (!hydrated) {
    return null
  }

  return createElement(bimTag, {
    ref: bind,
    style,
    className,
    options,

    'onbim-ready': (event: CustomEvent<BimEditor>) => onMount?.(event.detail),

    'onbim-mount-error': onMountError
      ? (event: CustomEvent<unknown>) => {
          event.preventDefault()
          onMountError(event.detail)
        }
      : undefined
  })
}
