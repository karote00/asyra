import type { MouseEventHandler } from 'react'

export function DialogCloseButton({
  compact,
  label,
  onClick
}: {
  compact?: boolean
  label: string
  onClick: MouseEventHandler<HTMLButtonElement>
}) {
  return (
    <button
      aria-label={label}
      className="dialog-close-button"
      data-compact={compact}
      onClick={onClick}
      type="button"
    >
      {compact ? (
        <svg aria-hidden="true" viewBox="0 0 16 16">
          <path
            fill="currentColor"
            d="M1.5 0 8 6.5 14.5 0 16 1.5 9.5 8 16 14.5 14.5 16 8 9.5 1.5 16 0 14.5 6.5 8 0 1.5Z"
          />
        </svg>
      ) : (
        <span aria-hidden="true" className="dialog-close-button__mark">
          ×
        </span>
      )}
    </button>
  )
}
