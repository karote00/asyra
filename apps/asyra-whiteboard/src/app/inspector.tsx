import { INSPECTOR_SECTIONS, type InspectorSection } from './presentation'
import { useState, type ReactNode } from 'react'
import type { createSession } from '../init/session'
import type { BoardController } from '../controllers/board'
import { useProperty, useView, useNode } from './hooks'
import {
  InspectorField,
  InspectorChoice,
  FillVisibility
} from './inspector-field'
import {
  INSPECTOR_SELECTION,
  supportsInspectorField,
  type InspectorSelection,
  type InspectorField as FieldKey
} from '../init/inspector-properties'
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

function RouteReset({
  session,
  controller,
  id
}: {
  session: Session
  controller: BoardController
  id: string
}) {
  const node = useNode(session.projection, id)

  return node && (node.start || node.end) && node.waypoints.length > 0 ? (
    <IconButton
      label="Reset route"
      icon="reset"
      onClick={() => controller.style({ waypoints: [] })}
    />
  ) : null
}

function Fields({
  session,
  controller,
  ids,
  sections = INSPECTOR_SECTIONS
}: {
  session: Session
  controller: BoardController
  sections?: readonly InspectorSection[]
  ids: readonly string[]
}) {
  const kind = useProperty<InspectorSelection>(
    session.core,
    INSPECTOR_SELECTION
  )
  const first = ids[0]

  if (!first || !kind) {
    return null
  }

  const props = { core: session.core, controller }

  function field(
    name: FieldKey,
    label: string,
    type: 'color' | 'number' = 'number',
    factor = 1,
    suffix = ''
  ) {
    return (
      <InspectorField
        {...props}
        name={name}
        label={label}
        type={type}
        factor={factor}
        suffix={suffix}
      />
    )
  }

  function choice(
    name: 'borderStyle' | 'textAlign' | 'verticalAlign',
    label: string,
    values: readonly string[]
  ) {
    return (
      <InspectorChoice {...props} name={name} label={label} values={values} />
    )
  }

  function renderSection(section: InspectorSection) {
    if (kind === 'group' && section !== 'position') {
      return null
    }

    if (section === 'fill' && !supportsInspectorField(kind, 'fill')) {
      return null
    }

    switch (section) {
      case 'position':
        return (
          <Section key={section} title="Position">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {field('x', 'X')}
              {field('y', 'Y')}
              {field('width', 'Width')}
              {field('height', 'Height')}
              {field('rotation', 'Rotation', 'number', 180 / Math.PI, '°')}
              {kind !== 'group' && field('radius', 'Corner radius')}
            </div>
          </Section>
        )
      case 'fill':
        return (
          <Section key={section} title="Appearance">
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              {field('fill', 'Fill', 'color')}
              <FillVisibility {...props} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              {field('opacity', 'Opacity', 'number', 100, '%')}
              {field('fillOpacity', 'Fill opacity', 'number', 100, '%')}
            </div>
          </Section>
        )
      case 'stroke':
        return (
          <Section key={section} title="Stroke">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 grid grid-cols-[1fr_auto] items-end gap-2">
                {field('border', 'Border', 'color')}
                {ids.length === 1 && kind === 'arrow' && (
                  <RouteReset
                    session={session}
                    controller={controller}
                    id={first}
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
              {(kind === 'arrow' || !sections.includes('fill')) &&
                field('opacity', 'Opacity', 'number', 100, '%')}
            </div>
          </Section>
        )
      case 'text':
        return (
          <Section key={section} title="Text">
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
        )
    }
  }

  return (
    <>
      {sections.map(renderSection)}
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
          {kind === 'group' && ids.length === 1 && (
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
  controller,
  sections
}: {
  sections?: readonly InspectorSection[]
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
              sections={sections}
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
