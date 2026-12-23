import { useId, useLayoutEffect, useState } from 'react'
import {
  defaultGestures,
  gestureActions,
  gestureLabels,
  type GesturePreferences
} from '../config/gesture-commands'
import {
  applyGestures,
  readGestures,
  saveGestures
} from '../controllers/gesture-preferences'

export function GestureSettings() {
  const id = useId()
  const [preferences, setPreferences] = useState(readGestures)
  const [saved, setSaved] = useState(true)

  useLayoutEffect(() => {
    const stored = readGestures()

    if (stored !== defaultGestures) {
      applyGestures(stored)
    }
  }, [])

  const update = (next?: GesturePreferences) => {
    setSaved(saveGestures(next))
    setPreferences(next ?? defaultGestures)
  }

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label="Gesture settings"
        className="h-7 rounded-md border border-[#47484e] bg-[#33343a] px-2.5 text-[11px] font-medium text-[#dedee3] hover:bg-[#3d3e44]"
      >
        Gestures
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Canvas gestures"
        className="fixed inset-auto right-3 top-12 m-0 w-80 max-w-[calc(100vw-24px)] rounded-xl border border-[#47484e] bg-[#28282d] p-4 text-xs text-[#ededf0] shadow-xl"
        onKeyDown={(event) => event.stopPropagation()}
        onKeyUp={(event) => event.stopPropagation()}
      >
        <h2 className="mb-1 text-sm font-semibold">Canvas gestures</h2>
        <p className="mb-3 leading-5 text-[#b9bac4]">
          Tap to select. Drag to move. Use two fingers to pan and pinch to zoom.
        </p>
        {(['left', 'right', 'hold'] as const).map((id) => (
          <label
            className="flex items-center justify-between gap-2 py-1"
            key={id}
          >
            {gestureLabels[id]}
            <select
              className="h-8 w-28 rounded border border-[#55555d] bg-[#33343a] px-2"
              value={preferences[id]}
              onChange={(event) => {
                const value = event.currentTarget
                  .value as GesturePreferences[typeof id]

                update({ ...preferences, [id]: value })
              }}
            >
              {Object.entries(gestureActions).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {!saved && <p role="status">Changes apply to this session only.</p>}
        <div className="mt-3 flex items-center justify-between border-t border-[#47484e] pt-3">
          <button
            type="button"
            onClick={() => update()}
            className="text-[#c8c2ff] hover:underline"
          >
            Restore defaults
          </button>
          <button
            type="button"
            popoverTarget={id}
            popoverTargetAction="hide"
            className="rounded-md bg-[#6451db] px-3 py-1.5 font-medium text-white"
          >
            Done
          </button>
        </div>
      </div>
    </>
  )
}
