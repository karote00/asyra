import { t } from '../i18n/text'
const paths = {
  city: 'm3 8 9-5 9 5-9 5zm0 4 9 5 9-5M3 16l9 5 9-5',
  orbital:
    'm7 11 6-6 6 6-6 6zm-4-4 3-3 4 4-3 3zm11 10 3-3 4 4-3 3zM3 14a7 7 0 0 0 7 7m-7-3a3 3 0 0 0 3 3',
  floor: 'M3 3h18v18H3zM12 3v8m-9 2h6m6 0h6m-9 3v5',
  section: 'M2 18 9 6l5 8 3-5 5 9M2 21h20',
  response: 'M1 12h5l3-9 5 18 3-9h6',
  relay: 'M4 7a11 11 0 0 1 16 0M7 10a7 7 0 0 1 10 0m-7 3a3 3 0 0 1 4 0m-2 2v6',
  time: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0m9-5v6l4 2',
  house: 'M2 11 12 3l10 8m-17-1v11h5v-7h4v7h5V10',
  reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  zoom: 'M4 12h16M12 4v16',
  out: 'M4 12h16',
  play: 'M6 4v16l13-8z',
  pause: 'M7 5v14m10-14v14',
  close: 'm5 5 14 14M19 5 5 19',
  info: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0m9-1v6m0-10v.5',
  undo: 'M9 4 3 10l6 6m-6-6h12a6 6 0 0 1 6 6v3',
  redo: 'm15 4 6 6-6 6m6-6H9a6 6 0 0 0-6 6v3',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  north: 'M12 3 4 21l8-5 8 5z',
  route:
    'M3 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0m4 0h10a4 4 0 0 1 0 8H7a3 3 0 0 0 0 6h8m2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  check: 'M4 12l5 5L20 6'
}

export type Glyph = keyof typeof paths

export function Icon({ name, size = 17 }: { name: Glyph; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'pause' ? 3 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export function Tool({
  icon,
  label,
  run,
  disabled = false
}: {
  icon: Glyph
  label: string
  run: () => void
  disabled?: boolean
}) {
  return (
    <button
      className="tool"
      aria-label={t(label)}
      title={t(label)}
      onClick={run}
      disabled={disabled}
    >
      <Icon name={icon} />
    </button>
  )
}
