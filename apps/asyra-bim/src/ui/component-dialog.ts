import { createElement as h, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Input } from '@asyra/design-system'
import {
  componentDefinition,
  componentDefaults,
  type ComponentField
} from '../domain/components.js'
import type { ModelRuntime } from '../init/runtime.js'
import { icon } from './controls.js'

/** Uncommitted form text stays local; only confirmation invokes the Feature. */
export function bindComponentDialog(
  dialog: HTMLDialogElement,
  runtime: ModelRuntime
) {
  const root = createRoot(dialog)
  let retired = false,
    sequence = 0

  const close = () => dialog.close()

  function Form({ kind }: { kind: string }) {
    const definition = componentDefinition(kind)
    const draft = useRef(componentDefaults(kind))
    const [section, setSection] = useState(String(draft.current.section ?? ''))
    const [error, setError] = useState('')
    const fields: readonly ComponentField[] = definition.fields
    const visible = fields.filter(
      (f) => !f.sections || f.sections.includes(section)
    )

    const submit = async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (retired) {
        return
      }

      const data = new FormData(event.currentTarget)
      const values = Object.fromEntries(
        visible.map((field) => {
          const value = String(data.get(field.name) ?? '')

          const numeric = value.trim() ? Number(value) : NaN

          return [field.name, field.options ? value : numeric]
        })
      )

      try {
        await runtime.actions.createComponent({ kind, values })
        close()
        runtime.status(`${definition.label} created`)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
    }

    const action = (
      label: string,
      glyph: 'check' | 'close',
      onClick?: () => void
    ) =>
      h('button', {
        type: onClick ? 'button' : 'submit',
        onClick,
        'aria-label': label,
        title: label,
        className:
          'inline-flex size-9 items-center justify-center rounded-md border border-line hover:bg-hover focus-visible:outline-accent',
        dangerouslySetInnerHTML: { __html: icon(glyph) }
      })

    return h(
      'form',
      {
        onSubmit: submit,
        noValidate: true,
        className: 'flex min-h-0 flex-col gap-4'
      },
      h(
        'header',
        { className: 'flex items-center justify-between gap-4' },
        h(
          'h2',
          { id: 'component-title', className: 'text-sm font-semibold' },
          `Create ${definition.label.toLowerCase()}`
        ),
        action('Cancel component', 'close', close)
      ),
      h(
        'p',
        { className: 'text-xs text-muted' },
        'Dimensions in metres. Y is elevation.'
      ),
      h(
        'div',
        { className: 'grid grid-cols-6 gap-3' },
        ...visible.map((field) =>
          h(
            'label',
            {
              key: field.name,
              className: `flex min-w-0 flex-col gap-1.5 text-xs text-muted ${field.group ? 'col-span-2' : 'col-span-3'}`
            },
            field.label,
            field.options
              ? h(
                  'select',
                  {
                    name: field.name,
                    value: section,
                    className:
                      'h-9 w-full min-w-0 rounded-md border border-line bg-raised px-2 text-ink',

                    onChange: (event: { target: { value: string } }) => {
                      draft.current.section = event.target.value
                      setSection(event.target.value)
                    }
                  },
                  ...field.options.map((value) =>
                    h(
                      'option',
                      { key: value, value },
                      (
                        {
                          i: 'I-section',
                          tube: 'Circular tube',
                          rectangle: 'Rectangle'
                        } as Record<string, string>
                      )[value]
                    )
                  )
                )
              : h(Input, {
                  name: field.name,
                  type: 'number',
                  step: 'any',
                  value: draft.current[field.name],
                  'aria-label': field.label,
                  containerClassName:
                    'h-9 rounded-md border border-line bg-raised',
                  inputClassName: 'min-w-0 w-full px-2 text-ink',

                  onInput: (event: FormEvent<HTMLInputElement>) => {
                    draft.current[field.name] = event.currentTarget.value
                  },

                  onChange: (value: string) => {
                    draft.current[field.name] = value

                    return true
                  },

                  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.form?.requestSubmit()
                    }
                  }
                })
          )
        )
      ),
      error
        ? h('p', { role: 'alert', className: 'text-xs text-danger' }, error)
        : null,
      h(
        'footer',
        { className: 'flex justify-end border-t border-line pt-3' },
        action('Create component', 'check')
      )
    )
  }

  return {
    open(kind: string) {
      if (retired) {
        return
      }

      componentDefinition(kind)
      runtime.actions.setTool('select')
      flushSync(() => root.render(h(Form, { key: ++sequence, kind })))
      dialog.showModal()
    },

    dispose() {
      retired = true
      close()
      root.unmount()
    }
  }
}
