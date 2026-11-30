import type { BoardController } from '../controllers/board'
import { useView } from './hooks'
import { Dialog } from './dialog'
import { IconButton } from './icons'

export function TextDialog({ controller }: { controller: BoardController }) {
  const draft = useView(controller, 'draft')

  if (!draft) {
    return null
  }

  return (
    <Dialog label="Edit text" onClose={controller.cancel}>
      <div className="grid gap-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="text-draft" className="text-sm font-semibold">
            Edit text
          </label>
          <IconButton
            label="Close text editor"
            icon="close"
            size="compact"
            tooltipSide="bottom"
            tooltipAlign="end"
            onClick={controller.cancel}
          />
        </div>
        <textarea
          id="text-draft"
          autoFocus
          value={draft.text}
          onChange={(event) => controller.draft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return
            }

            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              controller.commitText()
            }
          }}
          className="h-40 max-h-[calc(100dvh-180px)] min-h-16 w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm leading-6 outline-none focus:border-blue-500 focus:ring-1 focus:ring-inset focus:ring-blue-500"
        />
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={controller.cancel}
            className="rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={controller.commitText}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            Apply
          </button>
        </div>
      </div>
    </Dialog>
  )
}
