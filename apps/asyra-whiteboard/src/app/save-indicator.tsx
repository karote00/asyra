import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'
import { Dialog } from './dialog'
import { IconButton, type IconName } from './icons'

export function SaveIndicator({
  session
}: {
  session: Pick<
    ReturnType<typeof createSession>,
    'saveStatus' | 'storageLocation' | 'retrySaving'
  >
}) {
  const state = useSyncExternalStore(
    session.saveStatus.subscribe,
    session.saveStatus.get
  )
  const [active, setActive] = useState(false)
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLDivElement>(null)
  const pending = state.phase === 'saving' || state.phase === 'opening'
  const failure = 'error' in state ? state.error : undefined

  useEffect(() => {
    setActive(false)
    if (!pending) {
      return
    }

    const timer = window.setTimeout(() => setActive(true), 500)

    return () => window.clearTimeout(timer)
  }, [pending])

  let label = 'Saving changes…'
  let detail = 'Your latest changes are waiting for storage to confirm.'
  let icon: IconName = 'storage'

  if (state.phase === 'opening') {
    label = 'Opening storage…'
  }

  if (pending && active) {
    icon = 'loading'
  }

  if (state.phase === 'saved') {
    icon = 'check'
    label = 'Saved on this device'
    detail = 'Changes are saved in this browser on this device.'
    if (session.storageLocation === 'host') {
      label = 'Saved to connected storage'
      detail = 'The connected app has confirmed your changes were saved.'
    }
  }

  if (state.phase === 'temporary') {
    icon = 'info'
    label = 'Temporary board'
    detail =
      'Changes are not saved automatically. Export a copy before leaving.'
  }

  if (failure !== undefined) {
    icon = 'warning'
    label = 'Save failed'
    detail = failure || 'Storage could not save your changes. Try again.'
  }

  return (
    <div ref={anchor} className="relative h-8 w-14 shrink-0">
      <IconButton
        icon={icon}
        label="Save status"
        tooltipLabel={label}
        tooltipSide="bottom"
        size="status"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-save-state={state.phase}
        data-save-activity={pending && active}
        onClick={() => setOpen(true)}
        className={`[&>svg]:size-4 ${icon === 'loading' ? '[&>svg]:animate-spin motion-reduce:[&>svg]:animate-none' : ''} ${failure !== undefined ? '[&>svg]:-translate-y-1.5 [&>svg]:text-amber-700' : '[&>svg]:text-slate-500'}`}
      />
      {failure !== undefined && (
        <span
          role="alert"
          className="pointer-events-none absolute inset-x-0 bottom-0 text-center whitespace-nowrap text-[10px] font-medium leading-3 text-amber-800"
        >
          Save failed
        </span>
      )}
      {open && (
        <Dialog
          label="Save details"
          anchor={anchor}
          onClose={() => setOpen(false)}
        >
          <div className="p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] font-semibold">{label}</p>
              <IconButton
                label="Close save details"
                icon="close"
                size="compact"
                onClick={() => setOpen(false)}
              />
            </div>
            <p className="mt-1 break-words text-xs leading-5 text-slate-600">
              {detail}
            </p>
            {failure !== undefined && (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  void session.retrySaving()?.catch(() => undefined)
                }
                className="mt-3 inline-flex h-8 items-center rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {pending ? 'Retrying…' : 'Retry saving'}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </div>
  )
}
