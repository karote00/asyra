const glyphs = {
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  people:
    'M13 21v-2a5.5 5.5 0 0 0-11 0v2M11 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M15 4a3.5 3.5 0 0 1 0 7m1 3a5 5 0 0 1 5 5v2',
  card: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm10 6h4m-4 4h3m-6 2a3 3 0 1 0-6 0M10 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  house: 'M2 11 12 3l10 8M5 9v11h14V9M10 20v-6h4v6',
  check: 'm5 12 4 4 10-10',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  building: 'M2 21h20M4 21V4l11-2v19m0-13 5 1v12M8 8h3m-3 4h3m-3 4h3',
  save: 'M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h7V3m1 18v-7H8v7',
  trash: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7',
  right: 'm9 6 6 6-6 6',
  out: 'M5 19 19 5M7 5h12v12',
  pin: 'M12 22s8-8 8-13A8 8 0 0 0 4 9c0 5 8 13 8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  book: 'M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  model: 'm12 2 9 5v10l-9 5-9-5V7l9-5Zm0 20V12l9-5M3 7l9 5m-9 0 9 5 9-5',
  alert: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.2',
  file: 'M5 2h9l5 5v15H5zM14 2v6h5m-10 5h6m-6 4h4',
  calendar: 'M3 5h18v16H3V5Zm5-3v6m8-6v6M3 10h18m-14 5h2m5 0h2',
  bag: 'M9 6V3h6v3M3 11a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v10H3V11Zm6 2h6m-3-3v6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  print: 'M6 8V3h12v5M6 17H2V8h20v9h-4m0-3H6v7h12v-7Zm-1-3h1',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  play: 'M6 4v16l14-8Z',
  pause: 'M8 5v14m8-14v14'
}

export type Glyph = keyof typeof glyphs

export function Icon({ name, size = 19 }: { name: Glyph; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={glyphs[name]} />
    </svg>
  )
}

export function Emblem() {
  return (
    <svg
      aria-hidden="true"
      width="38"
      height="38"
      viewBox="0 0 40 40"
      fill="none"
    >
      <path d="M2 16 20 2l18 14v16q0 5-6 5H8q-6 0-6-5Z" fill="#006b61" />
      <path
        d="M20 33Q15 29 8 30V17q7-1 12 3 5-4 12-3v13q-7-1-12 3"
        fill="white"
      />
      <path d="M20 20v13" stroke="#006b61" strokeWidth="1.8" />
      <circle cx="20" cy="12" r="3.4" fill="#ffca63" />
    </svg>
  )
}
