'use client'
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type HTMLAttributes,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import type {
  BindCommand,
  CustomEditor,
  Extension as Plugin,
  Placement
} from '../types/customization.js'
import type { CustomTool, CustomAction } from '../types/commands.js'

export interface Children {
  children?: ReactNode
}
type Control = Children & {
  id: string
  label?: string
  shortcut?: string
  icon?: string
}

function useLatest<T>(value: T) {
  const ref = useRef(value)

  useLayoutEffect(() => {
    ref.current = value
  })

  return ref
}

export function controls<E extends CustomEditor<E>>(
  useEditor: () => E,
  Boundary: ComponentType<Children>
) {
  const ButtonContext = createContext<BindCommand | null>(null)

  function Inline({ children, ...attributes }: HTMLAttributes<HTMLDivElement>) {
    const editor = useEditor()
    const id = useId()
    const [bind, setBind] = useState<BindCommand | null>(null)

    useLayoutEffect(
      () =>
        editor.installExtension({
          id: 'react-inline-' + id,

          bindControls(binding) {
            setBind(() => binding)

            return () => setBind(null)
          }
        }),
      [editor, id]
    )

    return createElement(
      'div',
      attributes,
      bind && createElement(ButtonContext.Provider, { value: bind }, children)
    )
  }

  function inline(role: 'toolbar' | 'group') {
    return function Host(props: HTMLAttributes<HTMLDivElement>) {
      return createElement(
        Boundary,
        null,
        createElement(Inline, { role, ...props })
      )
    }
  }

  function placement(place: Extract<Placement, 'popup' | 'contextMenu'>) {
    return function Slot({ children }: Children) {
      const editor = useEditor()
      const id = useId()
      const [slot, setSlot] = useState<{
        host: HTMLElement
        bindCommand: BindCommand
      }>()

      useLayoutEffect(
        () =>
          editor.installExtension({
            id: 'react-slot-' + id,
            slots: {
              [place]: (host: HTMLElement, _: E, bindCommand: BindCommand) => {
                setSlot({ host, bindCommand })

                return () => setSlot(undefined)
              }
            }
          }),
        [editor, id]
      )

      return slot
        ? createPortal(
            createElement(
              ButtonContext.Provider,
              { value: slot.bindCommand },
              children
            ),
            slot.host
          )
        : null
    }
  }

  function Shortcut({ command, keys }: { command: string; keys: string }) {
    const editor = useEditor()

    useLayoutEffect(
      () => editor.setShortcut(command, keys),
      [editor, command, keys]
    )

    return null
  }

  function Extension({ value, children }: Children & { value: Plugin<E> }) {
    const editor = useEditor()
    const [installed, setInstalled] = useState<Plugin<E>>()

    useLayoutEffect(() => {
      const release = editor.installExtension(value)

      setInstalled(value)

      return release
    }, [editor, value])

    return installed === value ? children : null
  }

  function Button({ id, children }: Control) {
    const bind = useContext(ButtonContext)
    const custom = children != null
    const ref = useCallback(
      (button: HTMLButtonElement | null) => {
        if (button && bind) {
          return bind(button, id, custom)
        }
      },
      [bind, id, custom]
    )

    return bind
      ? createElement('button', { type: 'button', ref }, children)
      : null
  }

  function Action(props: Control & { run?: CustomAction<E>['run'] }) {
    const { id, label, shortcut, icon, run } = props
    const editor = useEditor()
    const latest = useLatest(run)
    const custom = !!run

    useLayoutEffect(() => {
      if (!custom) {
        return shortcut ? editor.setShortcut(id, shortcut) : undefined
      }

      return editor.registerAction({
        id,
        label: label ?? id,
        shortcut,
        icon,

        run: (e) => latest.current?.(e)
      })
    }, [custom, id, label, shortcut, icon, editor])

    return createElement(Button, props)
  }

  function Tool(props: Control & Omit<CustomTool<E>, 'label'>) {
    const { id, label, shortcut, icon } = props
    const editor = useEditor()
    const latest = useLatest(props)
    const custom = !!(
      props.onActivate ||
      props.onPointerDown ||
      props.onPointerMove ||
      props.onPointerUp ||
      props.onCancel ||
      props.onDeactivate
    )

    useLayoutEffect(() => {
      if (!custom) {
        return shortcut ? editor.setShortcut(id, shortcut) : undefined
      }

      return editor.registerTool({
        id,
        label: label ?? id,
        shortcut,
        icon,

        onActivate: (e) => latest.current.onActivate?.(e),

        onPointerDown: (e) => latest.current.onPointerDown?.(e),

        onPointerMove: (e) => latest.current.onPointerMove?.(e),

        onPointerUp: (e) => latest.current.onPointerUp?.(e),

        onCancel: (e) => latest.current.onCancel?.(e),

        onDeactivate: (e) => latest.current.onDeactivate?.(e)
      })
    }, [editor, custom, id, label, shortcut, icon])

    return createElement(Button, props)
  }

  return {
    Toolbar: inline('toolbar'),
    Properties: inline('group'),
    ContextMenu: placement('contextMenu'),
    Popup: placement('popup'),
    Shortcut,
    Action,
    Tool,
    Extension
  }
}
