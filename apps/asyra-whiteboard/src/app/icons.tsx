import type { ButtonHTMLAttributes, ReactNode } from 'react'
const paths = {
  sliders: 'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
  select: 'M5 3 19 12 12 14 9 21Z M12 14l5 6',
  hand: 'M8 12V6a2 2 0 0 1 4 0v5-7a2 2 0 0 1 4 0v7-5a2 2 0 0 1 4 0v9c0 4-2 6-6 6h-2c-2 0-3-1-4-3l-4-6a2 2 0 0 1 3-2l3 3',
  rectangle:
    'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
  ellipse: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  note: 'M4 4h16v10l-6 6H4Z M14 20v-6h6 M8 8h8 M8 11h5',
  text: 'M4 6V4h16v2 M12 4v16 M8 20h8',
  draw: 'm15 4 5 5 M5 14 16 3l5 5-11 11-6 1Z M3 22c5-5 10 4 18-2',
  arrow: 'M4 20 20 4 M9 4h11v11',
  frame: 'M7 2v20 M17 2v20 M2 7h20 M2 17h20',
  undo: 'M9 4 4 9l5 5 M4 9h10a6 6 0 0 1 0 12',
  redo: 'm15 4 5 5-5 5 M20 9H10a6 6 0 0 0 0 12',
  minus: 'M5 12h14',
  plus: 'M5 12h14 M12 5v14',
  reset: 'M4 10a8 8 0 1 1 1 8 M4 4v6h6',
  json: 'm8 5-5 7 5 7 M16 5l5 7-5 7 M14 3l-4 18',
  export: 'M12 3v12 M8 11l4 4 4-4 M4 15v5h16v-5',
  import: 'M12 16V4 M8 8l4-4 4 4 M4 15v5h16v-5',
  image: 'M3 4h18v16H3Z M3 16l6-6 5 5 3-3 4 4 M17 8h.01',
  share: 'M12 15V3 M8 7l4-4 4 4 M6 11H4v10h16V11h-2',
  duplicate: 'M8 8h13v13H8Z M16 8V3H3v13h5',
  delete: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  front: 'M3 3h13v13H3Z M16 8h5v13H8v-5',
  back: 'M8 8h13v13H8Z M8 16H3V3h13v5',
  group: 'M3 3h18v18H3Z M7 7h6v6H7Z M13 13h4v4h-4Z',
  ungroup:
    'M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M7 7h6v6H7Z M13 13h4v4h-4Z',
  none: 'M20 4 4 20 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  left: 'M4 3v18 M7 6h13v4H7Z M7 14h8v4H7Z',
  center: 'M12 3v18 M3 6h18v4H3Z M7 14h10v4H7Z',
  right: 'M20 3v18 M4 6h13v4H4Z M9 14h8v4H9Z',
  top: 'M3 4h18 M6 7h4v13H6Z M14 7h4v8h-4Z',
  middle: 'M3 12h18 M6 3h4v18H6Z M14 7h4v10h-4Z',
  bottom: 'M3 20h18 M6 4h4v13H6Z M14 9h4v8h-4Z',
  previous: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  close: 'm6 6 12 12 M6 18 18 6'
} as const

export type IconName = keyof typeof paths

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export function IconButton({
  icon,
  label,
  children,
  className = '',
  size = 'default',
  tooltipSide = 'top',
  tooltipAlign = 'center',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName
  label: string
  children?: ReactNode
  size?: 'default' | 'compact' | 'narrow'
  tooltipSide?: 'top' | 'bottom'
  tooltipAlign?: 'start' | 'center' | 'end'
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...props}
      className={`group relative inline-flex shrink-0 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 aria-pressed:bg-blue-50 aria-pressed:text-blue-600 disabled:hover:bg-transparent ${{ default: 'h-9 w-9', compact: 'h-8 w-8', narrow: 'h-8 w-6' }[size]} ${className}`}
    >
      <Icon name={icon} />
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 ${tooltipSide === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'} ${{ start: 'left-0', end: 'right-0', center: 'left-1/2 -translate-x-1/2' }[tooltipAlign]}`}
      >
        {label}
        {children}
      </span>
    </button>
  )
}
