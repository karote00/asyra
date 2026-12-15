import { useLayoutEffect, useRef } from 'react'
import { commands, useStatus, type DraftTarget } from './runtime'
import { say as s } from './language'
import { Icon } from './icons'

const messages = {
  session: s(
    'This tab only. Reloading clears it. Nothing uploaded.',
    '暫存中，重新整理會消失。未上傳。'
  ),
  device: s(
    'Saved. Autosave on this device. Nothing uploaded.',
    '已存好。本機自動儲存，未上傳。'
  ),
  protected: s(
    'This browser is protecting an earlier copy. Changes only in this tab.',
    '保護原始資料中，變更只在此分頁暫存。'
  ),
  failed: s(
    'Could not save these changes. Your previous copy is intact.',
    '儲存失敗，已保留上次版本。'
  ),
  eraseFailed: s(
    'Could not clear the device. Changes only in this tab.',
    '清除失敗，變更只在此分頁暫存。'
  )
}

export function DraftStatus({
  target,
  pending = false
}: {
  target: DraftTarget
  pending?: boolean
}) {
  const notice = useStatus('notice')

  if (notice?.draft !== target && !pending) {
    return null
  }

  const next =
    notice?.draft === target
      ? notice.next
      : s('Save before leaving this page.', '離開此頁前請儲存。')

  return (
    <p
      role="status"
      aria-label={s('Editing status', '編輯狀態')}
      className="min-w-40 flex-1 text-[0.8125rem] leading-snug text-faint print:hidden"
    >
      <strong className="block text-tide">
        {s('Draft only. Not saved or sent.', '草稿，尚未儲存或上傳。')}
      </strong>
      {next}
    </p>
  )
}

export function EditStatus() {
  const notice = useStatus('notice')
  const mode = useStatus('mode')
  const bar = useRef<HTMLDivElement>(null)
  const active = !!notice && !notice.draft

  useLayoutEffect(() => {
    const panel = bar.current

    if (!active || !panel) {
      return
    }

    function reveal() {
      const field = document.activeElement

      if (!panel || !field?.matches('main input, main select')) {
        return
      }

      const controls = field.getBoundingClientRect()
      const bounds = panel.getBoundingClientRect()

      if (
        controls.top >= 0 &&
        controls.bottom > bounds.top &&
        controls.top < bounds.bottom
      ) {
        field.scrollIntoView({ block: 'nearest' })
      }
    }

    const resize = new ResizeObserver(reveal)

    resize.observe(panel)
    document.addEventListener('focusin', reveal)
    reveal()

    return () => {
      resize.disconnect()
      document.removeEventListener('focusin', reveal)
    }
  }, [active])
  if (!notice || notice.draft) {
    return null
  }

  const canSave = mode === 'session' || mode === 'failed'
  const failed = mode !== 'session' && mode !== 'device'
  const label = messages[mode]

  return (
    <div
      ref={bar}
      className="sticky bottom-2 z-20 mx-auto mt-3 flex max-w-2xl items-center gap-1 rounded-2xl bg-ink py-2 pr-1 pl-3 text-white shadow-lg sm:gap-3 sm:pl-5 print:hidden"
    >
      <div
        role="status"
        aria-label={s('Editing status', '編輯狀態')}
        aria-atomic="true"
        className="flex-1"
      >
        <p className="flex items-start gap-2 text-[0.8125rem] font-semibold leading-snug sm:text-sm">
          <span className="mt-0.5 hidden sm:inline-flex">
            <Icon name={failed ? 'alert' : 'check'} size={16} />
          </span>
          {label}
        </p>
        {notice.next && (
          <p className="mt-1 text-[0.8125rem] leading-snug text-teal-100 sm:pl-6">
            {notice.next}
          </p>
        )}
      </div>
      {canSave && (
        <button
          type="button"
          className="min-h-11 max-w-24 rounded-xl bg-sea px-2 text-[0.8125rem] font-bold text-tide hover:bg-white sm:max-w-none sm:px-4"
          onClick={() => commands.keep()}
        >
          {mode === 'failed'
            ? s('Retry save', '重試儲存')
            : s('Keep on device', '保留在本機')}
        </button>
      )}
      <button
        type="button"
        className="grid size-11 place-items-center rounded-lg text-xl hover:bg-white/10"
        aria-label={s('Dismiss editing status', '關閉編輯狀態')}
        onClick={() => commands.dismiss()}
      >
        ×
      </button>
    </div>
  )
}
