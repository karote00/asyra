'use client'

import { composition } from './react-composition.js'
export type { NodeProps } from './react-composition.js'

import {
  Fragment,
  useState,
  type ReactNode,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type DetailedHTMLProps,
  type ReactElement,
  type HTMLAttributes
} from 'react'
import type {
  WorkspaceNode,
  DesignEditor,
  WorkspaceOptions,
  WorkspaceTool
} from './index.js'
import type { NodeCatalog } from './element-properties.js'
import { designTag, type DesignElement } from './element.js'

import { EditorScope, useScopedEditor } from './react-editor-scope.js'
export { DesignEditorProvider, useDesignEditor } from './react-editor-scope.js'

type HostProps = DetailedHTMLProps<HTMLAttributes<DesignElement>, DesignElement>

type BoardProps<
  Id extends string,
  GroupId extends string,
  OwnerId extends string,
  StandaloneId extends string,
  Catalog extends NodeCatalog
> = HostProps &
  Pick<
    WorkspaceOptions<
      NoInfer<Id>,
      NoInfer<GroupId>,
      NoInfer<OwnerId>,
      NoInfer<StandaloneId>,
      NoInfer<Catalog>
    >,
    | 'storageKey'
    | 'hideUI'
    | 'disabledFeatures'
    | 'moveUITo'
    | 'panels'
    | 'toolbar'
  > & {
    options?: WorkspaceOptions<Id, GroupId, OwnerId, StandaloneId, Catalog>
    /** Receive an active startup failure instead of reporting it as an unhandled browser error. */
    onMountError?: (reason: Error) => void
    onMount?: (
      editor: DesignEditor<
        NoInfer<Id | OwnerId | StandaloneId>,
        WorkspaceTool,
        NoInfer<GroupId | StandaloneId>,
        NoInfer<Id>,
        NoInfer<Catalog>
      >
    ) => void
  }

declare module 'react' {
  // React exposes intrinsic tag types through its JSX namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'asyra-design': HostProps & { options?: WorkspaceOptions<string> }
    }
  }
}

// A server cannot install object-valued custom element properties or listeners.
// Mount the host on the first client commit after hydration, as in a client-only root.
const subscribeToClient = () => () => undefined

const onClient = () => true

const onServer = () => false

function useBoard<
  const Id extends string = never,
  GroupId extends string = never,
  OwnerId extends string = never,
  StandaloneId extends string = never,
  const Catalog extends NodeCatalog = NodeCatalog
>(
  {
    onMount,
    onMountError,
    ref,
    options,
    storageKey = options?.storageKey,
    hideUI = options?.hideUI,
    disabledFeatures = options?.disabledFeatures,
    moveUITo = options?.moveUITo,
    panels = options?.panels,
    toolbar = options?.toolbar,
    ...props
  }: BoardProps<Id, GroupId, OwnerId, StandaloneId, Catalog>,
  definition?: symbol
): ReactElement | null {
  const client = useSyncExternalStore(subscribeToClient, onClient, onServer)
  const scope = useContext(EditorScope)
  const bind = useCallback(
    (board: DesignElement | null) => {
      if (!board || !scope) {
        return
      }

      const release = scope.bind(board, definition)

      if (typeof ref === 'function') {
        const cleanup = ref(board)

        return () => {
          release()
          if (cleanup) {
            cleanup()
          } else {
            ref(null)
          }
        }
      }

      if (ref) {
        ref.current = board
      }

      return () => {
        release()
        if (ref) {
          ref.current = null
        }
      }
    },
    [scope, ref, definition]
  )

  const settings = useMemo(
    () => ({
      ...options,
      storageKey,
      hideUI,
      disabledFeatures,
      moveUITo,
      panels,
      toolbar
    }),
    [options, storageKey, hideUI, disabledFeatures, moveUITo, panels, toolbar]
  )

  if (!client) {
    return null
  }

  return createElement(designTag, {
    ...props,
    ref: scope ? bind : ref,
    options: settings,
    'ondesign-mount-error':
      onMountError &&
      ((event: CustomEvent<Error>) => {
        event.preventDefault()
        onMountError(event.detail)
      }),
    'ondesign-ready':
      onMount &&
      ((
        event: CustomEvent<
          DesignEditor<
            Id | OwnerId | StandaloneId,
            WorkspaceTool,
            GroupId | StandaloneId,
            Id,
            Catalog
          >
        >
      ) => onMount(event.detail))
  })
}

/** Mount a workspace with optional per-instance configuration. */
export function AsyraDesign<
  const Id extends string = never,
  GroupId extends string = never,
  OwnerId extends string = never,
  StandaloneId extends string = never,
  const Catalog extends NodeCatalog = NodeCatalog
>(props: BoardProps<Id, GroupId, OwnerId, StandaloneId, Catalog>) {
  return useBoard(props)
}

/** Define a board and its typed hook once, then share them across React files. */
export function createDesignBoard<
  const Id extends string = never,
  GroupId extends string = never,
  OwnerId extends string = never,
  StandaloneId extends string = never,
  const Catalog extends NodeCatalog = NodeCatalog
>(options: WorkspaceOptions<Id, GroupId, OwnerId, StandaloneId, Catalog>) {
  const definition = Symbol('Design board definition')

  type Editor = DesignEditor<
    Id | OwnerId | StandaloneId,
    WorkspaceTool,
    GroupId | StandaloneId,
    Id,
    Catalog
  >

  function Board(
    props: Omit<
      BoardProps<Id, GroupId, OwnerId, StandaloneId, Catalog>,
      'options'
    > & {
      options?: Pick<
        WorkspaceOptions,
        'document' | 'collaboration' | 'storageKey' | 'factory'
      >
    }
  ) {
    const session = props.options
    const hasSession =
      props.storageKey !== undefined ||
      session?.factory !== undefined ||
      session?.document !== undefined ||
      session?.collaboration !== undefined ||
      session?.storageKey !== undefined
    const settings = hasSession
      ? {
          ...options,
          factory: session?.factory ?? options.factory,
          document: session?.document,
          collaboration: session?.collaboration,
          storageKey: props.storageKey ?? session?.storageKey
        }
      : options

    return useBoard({ ...props, options: settings }, definition)
  }

  function useDesignEditor(): Editor | null {
    return useScopedEditor(definition) as Editor | null
  }

  return { Board, useDesignEditor }
}

export { DesignUI, UI } from './react-components.js'

const adapter = composition<
  DesignEditor<string>,
  Omit<WorkspaceNode, 'name' | 'fields'>
>(
  (editor, notify) => editor.observe('elementSelection', notify),
  useScopedEditor
)
export const {
  Node,
  Toolbar,
  Tool,
  Properties,
  Action,
  Popup,
  ContextMenu,
  Shortcut,
  Extension,
  useEditor,
  useSelection
} = adapter

/** Initial schemas belong to this workspace key. Controls remain reactive. */
export function Design({
  children,
  options,
  onMount,
  ...host
}: BoardProps<string, string, string, string, NodeCatalog> & {
  children?: ReactNode
}) {
  const [settings] = useState(() => ({
    ...options,
    extensions: [
      ...(options?.extensions ?? []),
      ...adapter.schemas(children).map(({ id, ...node }) => ({ id, node }))
    ]
  }))
  const [editor, setEditor] = useState<DesignEditor<string> | null>(null)
  const board = useBoard<string, string, string, string, NodeCatalog>({
    ...host,
    options: settings,

    onMount(active) {
      onMount?.(active)
      setEditor(active)
    }
  })

  return createElement(
    Fragment,
    null,
    board,
    editor && createElement(adapter.Scope, { editor }, children)
  )
}
