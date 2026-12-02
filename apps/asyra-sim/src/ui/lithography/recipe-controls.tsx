import { formatMeasurement } from '../../presentation/format-measurement'
import { NumericInput } from '../shared/numeric-input'
import { useState } from 'react'
import { type OpticalRecipe } from '../../analysis/lithography/model'

function NumberField({
  label,
  value,
  min,
  max,
  onCommit
}: {
  label: string
  value: number
  min: number
  max: number
  onCommit: (v: number) => void
}) {
  const [text, setText] = useState<string | null>(null),
    [invalid, setInvalid] = useState(false)

  return (
    <label>
      {label}
      <NumericInput
        fractionDigits={2}
        required
        aria-invalid={invalid}
        type="number"
        step="any"
        min={min}
        max={max}
        value={text ?? value}
        onChange={(e) => {
          setText(e.target.value)
          setInvalid(!e.target.validity.valid)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          if (text === null) {
            return
          }

          if (!e.target.validity.valid) {
            setInvalid(true)

            return
          }

          setInvalid(false)
          onCommit(Number(text))
          setText(null)
        }}
      />
      {invalid && (
        <span role="alert">
          Enter a value from {formatMeasurement(min)} to{' '}
          {formatMeasurement(max)}.
        </span>
      )}
    </label>
  )
}

export function RecipeControls({
  recipe,
  edit,
  disabled
}: {
  recipe: OpticalRecipe
  edit: (v: OpticalRecipe) => void
  disabled: boolean
}) {
  const [i, setHead] = useState(0),
    h = recipe.heads[i]

  function head(key: keyof typeof h, v: number) {
    const next = structuredClone(recipe)

    next.heads[i][key] = v
    edit(next)
  }

  return (
    <fieldset
      disabled={disabled}
      className="m-0 min-w-0 space-y-3 border-0 p-0"
    >
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Exposure (s)"
          value={recipe.exposure}
          min={0}
          max={8}
          onCommit={(v) => edit({ ...recipe, exposure: v })}
        />
        <NumberField
          label="Development (s)"
          value={recipe.development}
          min={0}
          max={12}
          onCommit={(v) => edit({ ...recipe, development: v })}
        />
        <NumberField
          label="Relative phase (°)"
          value={recipe.phase}
          min={-180}
          max={180}
          onCommit={(v) => edit({ ...recipe, phase: v })}
        />
        <label>
          Light sources
          <select
            value={recipe.coherent ? 'coherent' : 'independent'}
            onChange={(e) =>
              edit({ ...recipe, coherent: e.target.value === 'coherent' })
            }
          >
            <option value="coherent">Coherent pair</option>
            <option value="independent">Independent pair</option>
          </select>
        </label>
      </div>
      <details>
        <summary>Projection heads and scan</summary>
        <div className="grid grid-cols-2 gap-2">
          <label>
            Projection head
            <select value={i} onChange={(e) => setHead(Number(e.target.value))}>
              <option value={0}>Head A</option>
              <option value={1}>Head B</option>
            </select>
          </label>
          <NumberField
            label="Irradiance (W/m²)"
            value={h.irradiance}
            min={0}
            max={12}
            onCommit={(v) => head('irradiance', v)}
          />
          <NumberField
            label="Head x (µm)"
            value={h.x}
            min={-4}
            max={4}
            onCommit={(v) => head('x', v)}
          />
          <NumberField
            label="Head height (µm)"
            value={h.height}
            min={3}
            max={12}
            onCommit={(v) => head('height', v)}
          />
          <NumberField
            label="Tilt (mrad)"
            value={h.angle * 1000}
            min={-100}
            max={100}
            onCommit={(v) => head('angle', v / 1000)}
          />
          <NumberField
            label="Scan speed (µm/s)"
            value={recipe.velocity}
            min={-1}
            max={1}
            onCommit={(v) => edit({ ...recipe, velocity: v })}
          />
          <NumberField
            label="Shutter open (%)"
            value={recipe.shutter * 100}
            min={0}
            max={100}
            onCommit={(v) => edit({ ...recipe, shutter: v / 100 })}
          />
          <label>
            Absorption
            <select
              value={recipe.feedback ? 'coupled' : 'frozen'}
              onChange={(e) =>
                edit({ ...recipe, feedback: e.target.value === 'coupled' })
              }
            >
              <option value="coupled">Coupled</option>
              <option value="frozen">Frozen</option>
            </select>
          </label>
        </div>
      </details>
    </fieldset>
  )
}
