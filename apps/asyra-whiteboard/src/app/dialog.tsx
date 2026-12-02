import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'

export function Dialog({
  label,
  onClose,
  anchor,
  placement = 'bottom',
  returnFocus,
  children
}: {
  label: string
  onClose(): void
  anchor?: RefObject<HTMLElement | null>
  placement?: 'top' | 'bottom'
  returnFocus?: RefObject<HTMLElement | null>
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number }>()

  useLayoutEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement

    if (!dialog) {
      return
    }

    dialog.showModal()

    const place = () => {
      const target = anchor?.current?.getBoundingClientRect()

      if (!target) {
        return
      }

      const box = dialog.getBoundingClientRect()

      setPosition({
        left: Math.max(
          12,
          Math.min(target.left, window.innerWidth - box.width - 12)
        ),
        top: Math.max(
          12,
          Math.min(
            placement === 'top'
              ? target.top - box.height - 8
              : target.bottom + 8,
            window.innerHeight - box.height - 12
          )
        )
      })
    }

    place()
    const observer = new ResizeObserver(place)

    observer.observe(dialog)
    window.addEventListener('resize', place)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      dialog.close()
      const target = returnFocus?.current ?? previous

      if (target instanceof HTMLElement && target.isConnected) {
        target.focus({ preventScroll: true })
      }
    }
  }, [anchor, placement, returnFocus])

  return (
    <dialog
      ref={ref}
      aria-label={label}
      aria-modal="true"
      style={anchor ? { ...position, margin: 0 } : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      className={`fixed max-h-[calc(100dvh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl shadow-slate-900/10 ${anchor ? 'w-80 backdrop:bg-transparent' : 'm-auto w-[420px] backdrop:bg-slate-900/20'}`}
    >
      {children}
    </dialog>
  )
}
