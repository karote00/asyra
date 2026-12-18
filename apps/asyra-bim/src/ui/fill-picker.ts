import { ViewKeys } from '../init/view-keys.js'
import { fillFormats } from './fill-formats.js'
import { createElement, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ColorPicker } from '@asyra/design-system'
import '@asyra/design-system/index.css'
import type { SolidFill } from '../domain/fill.js'
import type { ModelRuntime } from '../init/runtime.js'

/** Shared UI; the registered modeling Feature owns live writes and history. */
export function bindFillPicker(
  host: HTMLElement,
  runtime: ModelRuntime,
  memberId: string,
  selectedIds: () => readonly string[] = () => [memberId]
) {
  host.tabIndex = -1
  host.dataset.editorInput = 'true'
  const root = createRoot(host)
  let retired = false
  let interacting = false

  const end = () => {
    if (!interacting) {
      return
    }

    interacting = false
    runtime.actions.endEdit()
  }

  const change = (next: { color: string; opacity: number }) => {
    if (retired) {
      return
    }

    runtime.actions.editFill(selectedIds(), next)
  }

  function Picker({ fill }: { fill: SolidFill }) {
    const [format, setFormat] = useState('hex')
    const [open, setOpen] = useState(false)

    useEffect(() => {
      if (!open) {
        return
      }

      const key = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || event.isComposing) {
          return
        }

        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        end()
      }

      const owner = host.getRootNode() as Document | ShadowRoot

      owner.addEventListener('keydown', key as EventListener, true)

      return () =>
        owner.removeEventListener('keydown', key as EventListener, true)
    }, [open])

    return createElement(ColorPicker, {
      disabled:
        runtime.apis.getUIProperty<boolean>(ViewKeys.inspectorLocked) ?? false,
      open,
      formatOptions: fillFormats.map((format) => format.id),
      formatDefinitions: fillFormats,
      color: fill.color,
      opacity: fill.opacity,
      colorFormat: format,
      onFormatChange: setFormat,
      'data-testid': 'member-fill',
      triggerClassName:
        'flex size-8 items-center justify-center overflow-hidden rounded-md border border-line',
      swatchStyle: { width: '100%', height: '100%' },

      onChange: (next) => {
        if (open) {
          change(next)
        }
      },

      onChangeStart: () => {
        if (retired || interacting) {
          return
        }

        runtime.actions.beginEdit()
        interacting = true
      },

      onChangeEnd: (next) => {
        try {
          if (open) {
            change(next)
          }
        } finally {
          end()
        }
      },

      onOpenChange: (open) => {
        setOpen(open)
        if (open) {
          host.focus()
        }

        if (!open) {
          end()
        }
      }
    })
  }

  return {
    update: (fill: SolidFill) => {
      if (!retired) {
        root.render(createElement(Picker, { fill }))
      }
    },

    dispose: () => {
      if (retired) {
        return
      }

      retired = true
      root.unmount()
      end()
    }
  }
}
