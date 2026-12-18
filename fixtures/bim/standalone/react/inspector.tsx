import { useBimEditor, useBimValue } from '@asyra/bim/react'
import { Icon } from './icons'
import { finishes, parts } from './pavilion'

function Coordinate({ axis, index }: { axis: 'x' | 'y' | 'z'; index: number }) {
  const editor = useBimEditor()
  const value = useBimValue(axis)

  return (
    <label>
      {axis.toUpperCase()}
      <input
        key={String(value)}
        aria-label={axis.toUpperCase() + ' position'}
        type="number"
        step="any"
        disabled={typeof value !== 'number'}
        defaultValue={typeof value === 'number' ? +value.toFixed(4) : ''}
        placeholder={value === 'mixed' ? 'Mixed' : '–'}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
        onBlur={(event) => {
          const input = event.currentTarget

          if (input.value && input.value !== input.defaultValue) {
            editor?.editSelection(
              { property: 'position', axis: index },
              input.value
            )
          } else {
            input.value = input.defaultValue
          }
        }}
      />
      <span>m</span>
    </label>
  )
}

function Finish() {
  const editor = useBimEditor()
  const ids = useBimValue('selection')

  useBimValue('revision')
  const member =
    editor?.ready && ids?.length === 1 ? editor.getMember(ids[0]) : null

  return (
    <section>
      <h2>Finish</h2>
      <div className="chips">
        {Object.entries(finishes).map(([name, color]) => (
          <button
            key={name}
            aria-label={name}
            title={name}
            style={{ backgroundColor: color }}
            disabled={!ids?.length}
            aria-pressed={member?.fill.color.toLowerCase() === color}
            onClick={() =>
              editor?.editSelection({ property: 'fill', key: 'color' }, color)
            }
          />
        ))}
      </div>
    </section>
  )
}

function PartList() {
  const editor = useBimEditor()
  const ids = useBimValue('treeIds')
  const selection = useBimValue('selection')

  if (!editor?.ready || !ids) {
    return null
  }

  return (
    <section className="parts">
      <h2>Quick selection</h2>
      {parts.map((name) => {
        const id = ids.find((key) => editor.getElement(key)?.name === name)

        return id ? (
          <button
            key={id}
            aria-pressed={selection?.includes(id)}
            onClick={() => editor.select([id])}
          >
            <Icon name="part" />
            {name}
          </button>
        ) : null
      })}
    </section>
  )
}

export function Inspector() {
  const editor = useBimEditor()
  const ids = useBimValue('selection')
  const prompt = ids?.length ? 'Multiple parts' : 'Select a part'
  const title =
    editor?.ready && ids?.length === 1
      ? editor.getElement(ids[0])?.name
      : prompt

  return (
    <aside>
      <h1>{title}</h1>
      <section className="position">
        <h2>Position</h2>
        <div className="coords">
          <Coordinate axis="x" index={0} />
          <Coordinate axis="y" index={1} />
          <Coordinate axis="z" index={2} />
        </div>
      </section>
      <Finish />
      <PartList />
    </aside>
  )
}
