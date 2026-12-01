import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject
} from 'react'
import type { createSession } from '../init/session'
import { Dialog } from './dialog'
import { IconButton, type IconName } from './icons'

export function SaveIndicator({
  session,
  returnFocus
}: {
  session: Pick<
    ReturnType<typeof createSession>,
    'saveStatus' | 'storageLocation' | 'retrySaving'
  >
  returnFocus?: RefObject<HTMLElement | null>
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

  const visible =
    open ||
    failure !== undefined ||
    state.phase === 'temporary' ||
    (pending && active)
  let label = 'Saving automatically…'
  let detail = 'Your latest changes are waiting for storage to confirm.'
  let icon: IconName = 'info'

  if (state.phase === 'opening') {
    label = 'Opening storage…'
  }

  if (pending && active) {
    icon = 'loading'
  }

  if (state.phase === 'saved') {
    label = 'Saved automatically on this device'
    detail = 'Changes are saved in this browser on this device.'
    if (session.storageLocation === 'host') {
      label = 'Saved automatically to connected storage'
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

  let actionLabel = 'Retry saving'

  if (pending) {
    actionLabel = 'Retrying…'
  }

  if (state.phase === 'saved') {
    actionLabel = 'Done'
  }

  return (
    <div
      ref={anchor}
      role="status"
      aria-label="Autosave"
      aria-live="off"
      data-save-state={state.phase}
      data-save-activity={pending && active}
      className={
        visible
          ? `relative h-8 shrink-0 ${failure !== undefined ? 'w-14' : 'w-8'}`
          : 'sr-only'
      }
    >
      <span className="sr-only">{label}</span>
      {visible && (
        <IconButton
          icon={icon}
          label="Save status"
          tooltipLabel={label}
          tooltipSide="bottom"
          size={failure !== undefined ? 'status' : 'compact'}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={`[&>svg]:size-4 ${icon === 'loading' ? '[&>svg]:animate-spin motion-reduce:[&>svg]:animate-none' : ''} ${failure !== undefined ? '[&>svg]:-translate-y-1.5 [&>svg]:text-amber-700' : '[&>svg]:text-slate-500'}`}
        />
      )}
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
          returnFocus={returnFocus}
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
            {(failure !== undefined || state.phase === 'saved') && (
              <button
                type="button"
                aria-disabled={pending}
                onClick={() => {
                  if (pending) {
                    return
                  }

                  if (state.phase === 'saved') {
                    setOpen(false)

                    return
                  }

                  void session.retrySaving()?.catch(() => undefined)
                }}
                className="mt-3 inline-flex h-8 items-center rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-700 aria-disabled:opacity-50"
              >
                {actionLabel}
              </button>
            )}
          </div>
        </Dialog>
      )}
    </div>
  )
}
