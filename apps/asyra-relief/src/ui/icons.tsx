import { useLanguage } from '../i18n/locale'
const glyphs = {
  split: 'M3 4h18v16H3zM12 4v16',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  arrow: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  back: 'm14 6-6 6 6 6',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  layers: 'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  fit: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  locate:
    'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M12 11v2',
  alert: 'M12 4 2 20h20L12 4M12 10v4m0 3v.2',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v6m0-10v.5',
  log: 'M5 4h14v17H5zM9 2v4m6-4v4M9 11h6m-6 5h4',
  helicopter:
    'M1 8l3 5h6c1-3 3-4 5-4h1q4 0 6 6l-2 2h-8l-5-4M15 5v4M7 5h15M12 20h9M15 17v3M2 11h4',
  drone:
    'M7 7l10 10M7 17 17 7M9 5a4 4 0 1 0-4 4m10-4a4 4 0 1 1 4 4M5 15a4 4 0 1 0 4 4m6 0a4 4 0 1 0 4-4',
  angle: 'm4 16 8-12 8 12M4 20h16',
  speed: 'M3 17a10 10 0 1 1 18 0M12 14l5-6M3 17l3-1m12 0 3 1',
  play: 'm7 4 13 8-13 8z',
  pause: 'M7 5h3v14H7zm7 0h3v14h-3z',
  rewind: 'M4 4v16M20 5 8 12l12 7z',
  forward: 'M20 4v16M4 5l12 7-12 7z',
  radio:
    'M9 7a6 6 0 0 0 0 10M15 7a6 6 0 0 1 0 10M6 3a11 11 0 0 0 0 18M18 3a11 11 0 0 1 0 18M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  wave: 'M2 7q3-4 6 0t6 0 7 0M2 12q3-4 6 0t6 0 7 0M2 17q3-4 6 0t6 0 7 0',
  fire: 'M12 2q1 6-4 10l-2-4q-6 13 6 14c8 0 12-11 0-20M12 22q-4-3 1-8 5 7-1 8',
  chart: 'M2 12h5l3-8 4 16 3-8h5',
  camera: 'M3 6h12v12H3zM15 10l6-4v12l-6-4z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  undo: 'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3',
  redo: 'm16 4 5 5-5 5M21 9H10a6 6 0 0 0 0 12h3',
  check: 'm4 12 5 5L20 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  hold: 'M5 3h14v18l-7-5-7 5z',
  expand: 'M14 4h6v6M4 14v6h6M20 4l-7 7M4 20l7-7'
}

export type Glyph = keyof typeof glyphs

export function Icon({ name, size = 17 }: { name: Glyph; size?: number }) {
  const filled = ['play', 'pause'].includes(name)

  return (
    <svg
      width={size}
      height={size}
      className="shrink-0"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyphs[name]} />
    </svg>
  )
}

export function Tool({
  name,
  label,
  action,
  active = false,
  disabled = false
}: {
  name: Glyph
  label: string
  action: () => void
  active?: boolean
  disabled?: boolean
}) {
  const { t } = useLanguage()

  return (
    <button
      type="button"
      aria-label={t(label)}
      title={t(label)}
      disabled={disabled}
      data-active={active}
      onClick={action}
      className="inline-grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-white/10 hover:text-white data-[active=true]:bg-mint/15 data-[active=true]:text-mint disabled:opacity-30"
    >
      <Icon name={name} />
    </button>
  )
}
