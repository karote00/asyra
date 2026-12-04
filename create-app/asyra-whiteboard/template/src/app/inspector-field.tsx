import type { Core } from '@asyra/core'
import { MIXED_STRING } from '@asyra/utils'
import type { BoardController } from '../controllers/board'
import { validatePatch } from '../domain/model'
import type { InspectorField as FieldKey } from '../init/inspector-properties'
import { useProperty } from './hooks'
import { IconButton } from './icons'
import { DraftField, ColorField } from './property-field'

interface Controls {
  core: Core
  controller: BoardController
}

export function InspectorField({
  core,
  controller,
  name,
  label,
  type,
  factor,
  suffix
}: Controls & {
  name: FieldKey
  label: string
  type: 'color' | 'number'
  factor: number
  suffix: string
}) {
  const current = useProperty<number | string>(core, name)
  const value = current === MIXED_STRING ? undefined : current

  function change(value: number | string) {
    try {
      validatePatch({ [name]: value })
    } catch {
      throw new Error(`${label}: enter a valid value`)
    }

    if (!controller.style({ [name]: value })) {
      throw new Error(controller.get('status'))
    }
  }

  if (type === 'color') {
    return (
      <ColorField
        label={label}
        value={value === undefined ? undefined : String(value)}
        onCommit={(text) => change(text.trim())}
      />
    )
  }

  return (
    <DraftField
      label={label}
      numeric
      suffix={suffix}
      value={
        value === undefined
          ? undefined
          : String(Math.round(Number(value) * factor * 100) / 100)
      }
      onCommit={(text) => {
        if (!text.trim() || !Number.isFinite(Number(text))) {
          throw new Error(`${label}: enter a number`)
        }

        change(Number(text) / factor)
      }}
    />
  )
}

export function InspectorChoice({
  core,
  controller,
  name,
  label,
  values
}: Controls & {
  name: 'borderStyle' | 'textAlign' | 'verticalAlign'
  label: string
  values: readonly string[]
}) {
  const current = useProperty<string>(core, name)
  const mixed = current === MIXED_STRING

  return (
    <label className="grid gap-1.5 text-[10px] text-slate-500">
      {label}
      <select
        aria-label={label}
        value={mixed ? '' : (current ?? '')}
        onChange={(e) => controller.style({ [name]: e.target.value })}
        className="h-8 min-w-0 rounded-md border-0 bg-slate-100/80 px-2 text-[12px] capitalize text-slate-800"
      >
        {mixed && (
          <option value="" disabled>
            Mixed
          </option>
        )}
        {values.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
    </label>
  )
}

export function FillVisibility({ core, controller }: Controls) {
  const visible = useProperty<boolean | typeof MIXED_STRING>(
    core,
    'fillVisible'
  )
  const mixed = visible === MIXED_STRING

  return (
    <IconButton
      label={visible === true ? 'Hide fill' : 'Show fill'}
      icon={visible === true ? 'eye' : 'eyeClosed'}
      tooltipLabel={mixed ? 'Show fill - mixed visibility' : undefined}
      aria-pressed={mixed ? 'mixed' : visible}
      onClick={() => controller.setFillVisibility(visible !== true)}
    />
  )
}
