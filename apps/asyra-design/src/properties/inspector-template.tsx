import { inspectorRows, inspectorRowAttribute } from './inspector-registry'
import { NodeFieldInput } from './node-field-input'
import { InspectorTemplates } from './inspector-context'
import { useContext, useSyncExternalStore } from 'react'
import { updateSelectedElementProperties } from '../controllers/scene-tree'
import { useProperty } from '../hooks'
import { InspectorNumberInput } from './geometry-input'
import type {
  InspectorFields,
  InspectorNumberItem,
  InspectorRowId
} from './inspector-contract'

type Field = InspectorFields[InspectorRowId]
const labels = { x: 'X', y: 'Y', width: 'W', height: 'H' }

function NativeInput({ field }: { field: Field }) {
  const value = useProperty<number | string>(field)

  return (
    <InspectorNumberInput
      field={field}
      label={labels[field]}
      value={value}
      onCommit={(next) => updateSelectedElementProperties(field, next)}
    />
  )
}

function CustomInput({ item }: { item: InspectorNumberItem }) {
  const value = useSyncExternalStore(item.subscribe, item.getValue)

  return (
    <InspectorNumberInput
      field={item.id}
      label={item.label}
      value={value ?? ''}
      disabled={value === null}
      onCommit={item.setValue}
    />
  )
}

const subscribeStatic = () => () => undefined

export function InspectorTemplateRow({
  id,
  markedByHost = false
}: {
  id: InspectorRowId
  markedByHost?: boolean
}) {
  const source = useContext(InspectorTemplates)?.[id]
  const items = useSyncExternalStore(
    source?.subscribe ?? subscribeStatic,
    source?.getSnapshot ?? (() => inspectorRows[id].fields)
  )

  return (
    <div
      {...{
        [inspectorRowAttribute]: markedByHost ? undefined : inspectorRows[id].id
      }}
      className="grid grid-flow-col auto-cols-fr items-center gap-2 pl-4 pr-2 h-8 min-h-8"
    >
      {items.map((item) => {
        if (typeof item === 'string') {
          return <NativeInput key={item} field={item} />
        }

        return item.kind !== 'number' ? (
          <NodeFieldInput key={item.id} item={item} />
        ) : (
          <CustomInput key={item.id} item={item} />
        )
      })}
    </div>
  )
}
