import { createBim, type BimOptions, type BimEditor } from '../index.js'

export const bimTag = 'asyra-bim'

export interface BimElement extends HTMLElement {
  options?: BimOptions
  readonly editor?: BimEditor
}

declare global {
  interface HTMLElementTagNameMap {
    'asyra-bim': BimElement
  }
}

function changed(a: BimOptions, b: BimOptions) {
  return (
    a.document !== b.document ||
    a.storageKey !== b.storageKey ||
    a.factory !== b.factory ||
    a.label !== b.label ||
    a.signal !== b.signal
  )
}

function updatePresentation(
  editor: BimEditor,
  previous: BimOptions,
  next: BimOptions
) {
  const { hideUI, panels, toolbar, header, viewCube } = next

  if (
    previous.hideUI !== hideUI ||
    previous.panels !== panels ||
    previous.toolbar !== toolbar ||
    previous.header !== header ||
    previous.viewCube !== viewCube
  ) {
    editor.setPresentation({ hideUI, panels, toolbar, header, viewCube })
  }

  if (previous.theme !== next.theme) {
    editor.setTheme(next.theme ?? 'light')
  }
}

if (globalThis.customElements && !globalThis.customElements.get(bimTag)) {
  class ModelHost extends globalThis.HTMLElement implements BimElement {
    #options: BimOptions = {}

    #editor?: BimEditor

    #startup?: AbortController

    #work = Promise.resolve()

    get editor() {
      return this.#editor
    }

    get options() {
      return this.#options
    }

    set options(next: BimOptions | undefined) {
      const previous = this.#options

      this.#options = next ?? {}
      if (!this.isConnected) {
        return
      }

      if (changed(previous, this.#options)) {
        this.#release()
        this.#connect()
      } else if (this.#editor) {
        updatePresentation(this.#editor, previous, this.#options)
      }
    }

    connectedCallback() {
      if (!this.style.display) {
        this.style.display = 'block'
      }

      this.#connect()
    }

    disconnectedCallback() {
      this.#release()
    }

    #release() {
      this.#startup?.abort()
      this.#startup = undefined
      const editor = this.#editor

      if (!editor) {
        return
      }

      this.#editor = undefined
      this.dispatchEvent(new CustomEvent('bim-release'))
      this.#work = this.#work
        .then(() => editor.destroy())
        .catch((error) => globalThis.reportError(error))
    }

    #connect() {
      const startup = new AbortController()

      this.#startup = startup
      this.#work = this.#work.then(async () => {
        if (!this.isConnected || startup.signal.aborted) {
          return
        }

        const options = this.#options
        const signal = options.signal
          ? AbortSignal.any([options.signal, startup.signal])
          : startup.signal

        try {
          const editor = await createBim(this, { ...options, signal })

          if (signal.aborted) {
            return editor.destroy()
          }

          if (this.#options !== options) {
            updatePresentation(editor, options, this.#options)
          }

          this.#editor = editor
          editor.signal.addEventListener(
            'abort',
            () => {
              if (this.#editor === editor) {
                this.#release()
              }
            },
            { once: true }
          )
          this.dispatchEvent(new CustomEvent('bim-ready', { detail: editor }))
        } catch (error) {
          if (
            !signal.aborted &&
            this.dispatchEvent(
              new CustomEvent('bim-mount-error', {
                detail: error,
                cancelable: true
              })
            )
          ) {
            globalThis.reportError(error)
          }
        }
      })
    }
  }
  globalThis.customElements.define(bimTag, ModelHost)
}
