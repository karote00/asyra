import { displayTheme } from '../ui/theme.js'
import type { Presentation, Theme } from './types.js'

export function presentation(root: HTMLElement, theme?: Theme) {
  const scope = root.getRootNode()

  if (!(scope instanceof ShadowRoot) || !(scope.host instanceof HTMLElement)) {
    throw new Error('Mount the model inside a workspace host')
  }

  const themeRoot = scope.host

  const setTheme = (value: Theme) => {
    if (value !== 'dark' && value !== 'light') {
      throw new RangeError('Unknown theme')
    }

    displayTheme(value === 'dark', themeRoot)
  }

  if (theme || !themeRoot.dataset.theme) {
    setTheme(theme ?? 'light')
  }

  function control(id: string) {
    const target = root.querySelector<HTMLElement>('#' + id)

    if (!target) {
      throw new Error('Missing workspace control: ' + id)
    }

    return target
  }

  return {
    setTheme,

    toggleTheme: () =>
      setTheme(themeRoot.dataset.theme === 'dark' ? 'light' : 'dark'),

    hideStorage() {
      for (const id of ['save-indicator', 'saved', 'reopen', 'retry-save']) {
        control(id).hidden = true
      }
    },

    apply(options: Presentation, setPane: (pane: string) => void) {
      const workbench = control('workbench')
      const {
        hideUI = false,
        panels = true,
        toolbar = true,
        header = true,
        viewCube = true
      } = options

      workbench.toggleAttribute('data-hide-ui', hideUI)
      workbench.toggleAttribute('data-hide-panels', hideUI || !panels)
      workbench.toggleAttribute('data-hide-header', hideUI || !header)
      control('top-tools').hidden = hideUI || !toolbar
      control('view-cube').hidden = hideUI || !viewCube
      if (hideUI || !panels) {
        setPane('model')
      }
    }
  }
}
