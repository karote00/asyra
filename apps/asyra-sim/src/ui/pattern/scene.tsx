import { usePatternScene } from './use-pattern-scene'

export function Scene(props: Parameters<typeof usePatternScene>[0]) {
  const { visible, hint, zoom, reset } = usePatternScene(props)

  if (!visible) {
    return null
  }

  return (
    <div
      className="ps-camera absolute bottom-3 inset-x-4 flex items-center justify-end gap-1.5 text-[12px] [&_span]:mr-auto [&_span]:text-[11px]
      max-[831px]:[&_span]:max-w-[46%] max-[831px]:[&_span]:text-[10px] max-[831px]:bottom-1.5 max-[831px]:inset-x-2.5
      max-[831px]:[&_button]:px-[9px] max-[831px]:[&_button]:py-1"
    >
      <span>{hint}</span>
      <button aria-label="Zoom out" onClick={() => zoom(1)}>
        −
      </button>
      <button aria-label="Zoom in" onClick={() => zoom(-1)}>
        +
      </button>
      <button onClick={reset}>Reset view</button>
    </div>
  )
}
