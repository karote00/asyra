import { useState, type ReactNode } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import { isFillVisible, validatePatch, type BoardValues } from '../domain/model'
import { useNodes, useView } from './hooks'
import { DraftField, ColorField } from './property-field'
import { IconButton } from './icons'
type Session = ReturnType<typeof createSession>

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="grid gap-3 border-b border-slate-100 px-4 py-3 last:border-0"
    >
      {children}
    </section>
  )
}

function Fields({
  session,
  controller,
  ids
}: {
  session: Session
  controller: BoardController
  ids: readonly string[]
}) {
  const nodes = useNodes(session.projection, ids)
  const node = nodes[0]

  if (!node) {
    return null
  }

  const visibleFills = nodes.filter(isFillVisible).length
  const allFillsVisible = visibleFills === nodes.length
  const mixedFillVisibility = visibleFills > 0 && !allFillsVisible

  function common(key: keyof BoardValues) {
    const first = nodes[0]?.[key]

    return nodes.every((item) => item[key] === first) ? first : undefined
  }

  function change(key: keyof BoardValues, value: unknown, label: string) {
    try {
      validatePatch({ [key]: value })
    } catch {
      throw new Error(`${label}: enter a valid value`)
    }

    if (!controller.style({ [key]: value })) {
      throw new Error(controller.get('status'))
    }
  }

  function field(
    key: keyof BoardValues,
    label: string,
    type = 'number',
    factor = 1,
    suffix = ''
  ) {
    const current = common(key)

    if (type === 'color') {
      return (
        <ColorField
          label={label}
          value={current === undefined ? undefined : String(current)}
          onCommit={(value) => change(key, value.trim(), label)}
        />
      )
    }

    return (
      <DraftField
        label={label}
        numeric
        suffix={suffix}
        value={
          current === undefined
            ? undefined
            : String(Math.round(Number(current) * factor * 100) / 100)
        }
        onCommit={(text) => {
          if (!text.trim() || !Number.isFinite(Number(text))) {
            throw new Error(`${label}: enter a number`)
          }

          change(key, Number(text) / factor, label)
        }}
      />
    )
  }

  function choice(
    key: 'borderStyle' | 'textAlign' | 'verticalAlign',
    label: string,
    values: readonly string[]
  ) {
    return (
      <label className="grid gap-1.5 text-[10px] text-slate-500">
        {label}
        <select
          aria-label={label}
          value={String(common(key) ?? '')}
          onChange={(e) => controller.style({ [key]: e.target.value })}
          className="h-8 min-w-0 rounded-md border-0 bg-slate-100/80 px-2 text-[12px] capitalize text-slate-800"
        >
          {common(key) === undefined && (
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

  return (
    <>
      <Section title="Position">
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {field('x', 'X')}
          {field('y', 'Y')}
          {field('width', 'Width')}
          {field('height', 'Height')}
          {field('rotation', 'Rotation', 'number', 180 / Math.PI, '°')}
          {node.kind !== 'group' && field('radius', 'Corner radius')}
        </div>
      </Section>
      {node.kind !== 'group' && (
        <>
          <Section title="Appearance">
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              {field('fill', 'Fill', 'color')}
              <IconButton
                label={allFillsVisible ? 'Hide fill' : 'Show fill'}
                icon={allFillsVisible ? 'eye' : 'eyeClosed'}
                tooltipLabel={
                  mixedFillVisibility
                    ? 'Show fill - mixed visibility'
                    : undefined
                }
                aria-pressed={mixedFillVisibility ? 'mixed' : allFillsVisible}
                onClick={() => controller.setFillVisibility(!allFillsVisible)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {field('opacity', 'Opacity', 'number', 100, '%')}
              {field('fillOpacity', 'Fill opacity', 'number', 100, '%')}
            </div>
          </Section>
          <Section title="Stroke">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 grid grid-cols-[1fr_auto] items-end gap-2">
                {field('border', 'Border', 'color')}
                {nodes.length === 1 &&
                  node.kind === 'arrow' &&
                  (node.start || node.end) &&
                  node.waypoints.length > 0 && (
                    <IconButton
                      label="Reset route"
                      icon="reset"
                      onClick={() => controller.style({ waypoints: [] })}
                    />
                  )}
              </div>
              {field('borderWidth', 'Border width')}
              {choice('borderStyle', 'Border style', [
                'solid',
                'dashed',
                'dotted',
                'none'
              ])}
            </div>
          </Section>
          <Section title="Text">
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              {field('fontSize', 'Font size')}
              <IconButton
                label="Edit text"
                shortcut="Enter"
                aria-keyshortcuts="Enter"
                icon="text"
                onClick={() => controller.edit()}
              />
            </div>
            {field('textColor', 'Text color', 'color')}
            <div className="grid grid-cols-2 gap-3">
              {choice('textAlign', 'Text alignment', [
                'left',
                'center',
                'right'
              ])}
              {choice('verticalAlign', 'Vertical alignment', [
                'top',
                'middle',
                'bottom'
              ])}
            </div>
          </Section>
        </>
      )}
      <div className="sticky bottom-0 z-10 flex items-center justify-between border-t border-slate-100 bg-white px-3 py-2">
        <div className="flex">
          <IconButton
            label="Bring to front"
            shortcut="⌘/Ctrl ⇧ ]"
            aria-keyshortcuts="Meta+Shift+] Control+Shift+]"
            icon="front"
            onClick={() => controller.order('front')}
          />
          <IconButton
            label="Send to back"
            shortcut="⌘/Ctrl ⇧ ["
            aria-keyshortcuts="Meta+Shift+[ Control+Shift+["
            icon="back"
            onClick={() => controller.order('back')}
          />
          {node.kind === 'group' && (
            <IconButton
              label="Ungroup"
              shortcut="⌘/Ctrl ⇧ G"
              aria-keyshortcuts="Meta+Shift+g Control+Shift+g"
              icon="ungroup"
              onClick={() => controller.ungroup()}
            />
          )}
        </div>
        <div className="flex">
          <IconButton
            label="Duplicate"
            shortcut="⌘/Ctrl D"
            aria-keyshortcuts="Meta+d Control+d"
            icon="duplicate"
            onClick={() => controller.duplicate()}
          />
          <IconButton
            label="Delete"
            shortcut="⌫ / Delete"
            aria-keyshortcuts="Backspace Delete"
            icon="delete"
            onClick={() => controller.remove()}
          />
        </div>
      </div>
    </>
  )
}

export function Inspector({
  session,
  controller
}: {
  session: Session
  controller: BoardController
}) {
  const selected = useView(controller, 'selected')
  const [expanded, setExpanded] = useState(false)

  return (
    <>
      <div
        data-viewport-inset="top"
        className="absolute right-3 top-3 z-30 rounded-xl border border-slate-200 bg-white p-1 shadow-sm md:hidden"
      >
        <IconButton
          tooltipAlign="end"
          label={expanded ? 'Close properties' : 'Object properties'}
          icon={expanded ? 'close' : 'sliders'}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        />
      </div>
      <aside
        data-viewport-inset="right"
        aria-label="Object properties"
        className={`absolute right-3 top-[128px] z-20 max-h-[calc(100dvh-260px)] w-60 overflow-y-auto rounded-xl border border-slate-200/80 bg-white shadow-lg shadow-slate-900/5 md:right-4 md:top-[84px] md:max-h-[calc(100dvh-178px)] ${expanded ? '' : 'max-md:hidden'}`}
      >
        {selected.length > 1 && !session.readOnly && (
          <div className="border-b border-slate-100 p-2">
            <div className="flex justify-between">
              {(
                ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const
              ).map((alignment) => (
                <IconButton
                  key={alignment}
                  icon={alignment}
                  label={`Align ${alignment}`}
                  onClick={() => controller.align(alignment)}
                />
              ))}
            </div>
            <IconButton
              label="Group selection"
              shortcut="⌘/Ctrl G"
              aria-keyshortcuts="Meta+g Control+g"
              icon="group"
              onClick={() => controller.group()}
            />
          </div>
        )}
        {selected.length ? (
          <fieldset disabled={session.readOnly}>
            <Fields
              session={session}
              controller={controller}
              key={selected.join(':')}
              ids={selected}
            />
          </fieldset>
        ) : (
          <div className="px-4 py-5">
            <p className="text-xs font-medium text-slate-600">
              Nothing selected
            </p>
            <p className="mt-2 text-[11px] leading-5 text-slate-400">
              Select an object to edit its appearance.
            </p>
          </div>
        )}
      </aside>
    </>
  )
}
