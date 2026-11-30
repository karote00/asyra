import { Input, PropertyControl } from '@asyra/design-system'
import { useCallback, useSyncExternalStore } from 'react'
import { observeInspectionChanges } from '../common-apis/inspection-evidence'
import { elementApis } from '../common-apis/element'
import { selectionApis } from '../common-apis/selection'
import core from '../contexts'
import { useElementSelection } from '../providers'
import { featureEnabled } from '../workspace-features'
import type { InspectorNodeField } from './inspector-contract'
import { InspectorNumberInput } from './geometry-input'

export function NodeFieldInput({ item }: { item: InspectorNodeField }) {
  const selection = useElementSelection()
  const id = selection.size === 1 ? selection.values().next().value : undefined
  const matches = id && core.getElementMetadata(id)?.type === item.nodeId
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!id || !matches) {
        return () => undefined
      }

      return observeInspectionChanges((change) => {
        if (!change || change.elementIds.includes(id)) {
          notify()
        }
      }, 'effective')
    },
    [id, matches]
  )

  const read = () => {
    const value = matches
      ? core.getElementComputedData(id, [item.field])?.[item.field]
      : null

    return typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'string'
      ? value
      : null
  }

  const value = useSyncExternalStore(subscribe, read)

  const disabled = value === null || !featureEnabled(item.nodeId)
  const attributes = {
    'data-inspector-field': item.id,
    'aria-label': item.label,
    disabled
  }

  function commit(next: number | string | boolean) {
    const selected = selectionApis.getSelectedIds()

    if (disabled || !matches || selected.length !== 1 || selected[0] !== id) {
      return false
    }

    elementApis.updateElementProperties([id], { [item.field]: next })

    return true
  }

  if (item.kind === 'node-text') {
    return (
      <PropertyControl>
        <Input
          key={id}
          {...attributes}
          prefix={item.label}
          value={typeof value === 'string' ? value : ''}
          onChange={commit}
        />
      </PropertyControl>
    )
  }

  if (item.kind === 'node-boolean') {
    return (
      <label>
        <input
          {...attributes}
          type="checkbox"
          checked={value === true}
          onChange={(event) => commit(event.currentTarget.checked)}
        />
        {item.label}
      </label>
    )
  }

  return (
    <InspectorNumberInput
      field={item.id}
      label={item.label}
      disabled={disabled}
      value={typeof value === 'number' ? value : ''}
      onCommit={commit}
    />
  )
}
