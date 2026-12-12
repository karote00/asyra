import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Input } from '@asyra/design-system'

/** Shared control owns its text draft; callers supply only the consumed field. */
export function bindPropertyInput(
  host: HTMLElement,
  name: string,
  label: string,
  numeric: boolean,
  commit: (value: string) => boolean,
  initial: {
    value: string
    mixed: boolean
    disabled: boolean
    prefix?: string
    suffix?: string
  }
) {
  const root = createRoot(host)
  let displayed = ''
  let canceled = false

  const update = (value: string, mixed = false, disabled = false) => {
    const formatted =
      numeric && value !== '' && Number.isFinite(Number(value))
        ? String(Number(Number(value).toPrecision(12)))
        : value

    displayed = formatted
    root.render(
      createElement(Input, {
        name,
        prefix: initial.prefix,
        suffix: initial.suffix,
        'aria-label': label,
        value: formatted,
        placeholder: mixed ? 'Mixed' : '',
        disabled,
        type: numeric ? 'number' : 'text',
        step: numeric ? 'any' : undefined,
        containerClassName:
          'h-8 w-full rounded border border-line bg-raised text-ink [&>div>span]:text-muted',
        inputClassName: 'text-ink border-0 bg-transparent rounded-none',

        onKeyDownCapture: (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            canceled = true
            event.currentTarget.blur()
          }
        },

        onChange: (text) => {
          if (canceled) {
            canceled = false

            return false
          }

          return text === displayed || commit(text)
        }
      })
    )
  }

  flushSync(() => update(initial.value, initial.mixed, initial.disabled))
  const input = host.querySelector('input')

  if (!input) {
    throw new Error('Shared property input did not mount')
  }

  return {
    input,
    update,

    dispose: () => root.unmount()
  }
}
