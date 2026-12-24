import { UIItems } from '../workspace/ui-parts'
import {
  type CSSProperties,
  type HTMLAttributes,
  useSyncExternalStore,
  type MouseEvent,
  type PointerEvent,
  useCallback
} from 'react'
import { EntityTypes, type ElementRawData } from '@asyra/utils'
import { ICON_SIZE } from '../constants'
import { useElementData } from '../providers'
import { setHoveredElementId } from '../controllers/hovered-element'
import {
  toggleElementLock,
  toggleElementVisible
} from '../controllers/element-row-actions'
import { ElementIcon } from './ElementIcon'
import { ElementRowActions } from './ElementRowActions'
import { GroupDisclosure } from './GroupDisclosure'

import { useRowState, type RowState } from './row-state'

interface ElementData {
  rows: RowState
  elementId: string
  depth: number
  canExpand: boolean
  isExpanded: boolean
  dropState: 'before' | 'inside' | 'after' | 'invalid' | null
  onToggleGroup: (groupId: string) => void
  onSelect: (event: MouseEvent<HTMLDivElement>, elementId: string) => void
  onPointerDown: (
    event: PointerEvent<HTMLDivElement>,
    elementId: string
  ) => void
}

type ContentRowStyle = CSSProperties & {
  '--content-row-indent': string
}

// A selection elsewhere in the hierarchy only changes the row decoration.
// Keep its identity, disclosures and actions on their own existing inputs.
function LayerRow({
  rows,
  elementId,
  depth,
  dropState,
  isSelected,
  isHovered,
  ...attributes
}: Pick<ElementData, 'rows' | 'elementId' | 'depth' | 'dropState'> &
  ReturnType<typeof useRowState> &
  HTMLAttributes<HTMLDivElement>) {
  const relation = useSyncExternalStore(rows.subscribeSelection, () =>
    rows.relation(elementId)
  )
  let background = relation ? 'rgba(13,153,255,0.065)' : undefined

  if (isHovered) {
    background = 'rgba(255,255,255,0.04)'
  }

  if (isSelected) {
    background = 'rgba(13,153,255,0.15)'
  }

  let boxShadow: string | undefined

  if (relation === 'ancestor') {
    boxShadow = 'inset 3px 0 #4db3ff'
  }

  if (relation === 'descendant') {
    boxShadow = 'inset 2px 0 rgba(77,179,255,0.45)'
  }

  if (dropState === 'before') {
    boxShadow = 'inset 0 2px 0 #4db3ff'
  }

  if (dropState === 'after') {
    boxShadow = 'inset 0 -2px 0 #4db3ff'
  }

  if (dropState === 'inside') {
    boxShadow = 'inset 0 0 0 2px #4db3ff'
  }

  if (dropState === 'invalid') {
    boxShadow = 'inset 0 0 0 2px #f28b82'
  }

  const contentRowStyle: ContentRowStyle = {
    '--content-row-indent': `${depth * ICON_SIZE}px`,
    height: '32px',
    background,
    boxShadow
  }

  return (
    <div
      className="layer-item flex items-center justify-between cursor-default pr-1 pl-[var(--content-row-indent)]"
      style={contentRowStyle}
      data-selection-relation={relation}
      {...attributes}
    />
  )
}

const Element = ({
  elementId,
  rows,
  depth,
  canExpand,
  isExpanded,
  dropState,
  onToggleGroup,
  onSelect,
  onPointerDown
}: ElementData) => {
  const { isSelected, isHovered } = useRowState(rows, elementId)
  const elementData = useElementData(elementId)

  if (!elementData) {
    return null
  }

  const { id, name, type, lock, visible } = elementData as ElementRawData
  const handleElementClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      e.stopPropagation()
      onSelect(e, id)
    },
    [id, onSelect]
  )
  const handleElementMouseEnter = useCallback(() => {
    setHoveredElementId(id)
  }, [id])
  const handleElementMouseLeave = useCallback(() => {
    setHoveredElementId(null)
  }, [])
  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      onPointerDown(event, id)
    },
    [id, onPointerDown]
  )
  const handleToggleLock = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation()
      toggleElementLock(id)
    },
    [id]
  )
  const handleToggleVisible = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation()
      toggleElementVisible(id)
    },
    [id]
  )

  return (
    <LayerRow
      rows={rows}
      elementId={id}
      depth={depth}
      dropState={dropState}
      isSelected={isSelected}
      isHovered={isHovered}
      onClick={handleElementClick}
      onPointerDown={handlePointerDown}
      onMouseEnter={handleElementMouseEnter}
      onMouseLeave={handleElementMouseLeave}
      data-testid={`element-item-${id}`}
      data-layer-element="true"
      data-layer-element-id={id}
      data-layer-is-group={type === EntityTypes.GROUP}
      data-layer-drag-eligible={!lock}
      data-layer-drop-state={dropState ?? undefined}
      data-selected={isSelected}
      data-layer-depth={depth}
    >
      <UIItems
        id="layerRows"
        parts={{
          layerIdentity: (
            <div className="flex items-center min-w-0">
              <UIItems
                id="layerIdentity"
                parts={{
                  layerDisclosure: canExpand ? (
                    <GroupDisclosure
                      groupId={id}
                      isExpanded={isExpanded}
                      onToggle={onToggleGroup}
                    />
                  ) : (
                    <span
                      className="h-4 w-4 flex-shrink-0"
                      aria-hidden="true"
                    />
                  ),
                  layerIcon: (
                    <div
                      className={`flex items-center flex-shrink-0 ${isSelected ? 'text-[#4db3ff]' : 'text-[#999]'}`}
                    >
                      <ElementIcon elementId={id} type={type} />
                    </div>
                  ),
                  layerName: (
                    <span
                      className={`px-1 text-[11px] truncate ${isSelected ? 'text-[#e5e5e5] font-medium' : 'text-[#ccc]'}`}
                    >
                      {name}
                    </span>
                  )
                }}
              />
            </div>
          ),
          layerActions: (
            <ElementRowActions
              elementId={id}
              isHovered={isHovered}
              isSelected={isSelected}
              lock={lock}
              visible={visible}
              onToggleLock={handleToggleLock}
              onToggleVisible={handleToggleVisible}
            />
          )
        }}
      />
    </LayerRow>
  )
}

export default Element
