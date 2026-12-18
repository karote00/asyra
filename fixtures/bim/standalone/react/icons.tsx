const paths = {
  select: 'M5 3 20 13 13 14 9 21Z',
  pan: 'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
  orbit: 'M21 10a10 5 0 1 1-5-3M21 5v5h-5M15 12a3 9 0 1 1-6 0 3 9 0 1 1 6 0',
  undo: 'M4 10h10a6 6 0 0 1 0 12M9 5l-5 5 5 5',
  redo: 'M20 10H10a6 6 0 0 0 0 12M15 5l5 5-5 5',
  fit: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6M8 8h8v8H8Z',
  full: 'M2 4h20v16H2ZM7 4v16M17 4v16',
  moon: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',
  part: 'M3 8l9-5 9 5v9l-9 5-9-5ZM3 8l9 5 9-5M12 13v9',
  logo: 'm2 7 11-5 9 4-11 5ZM2 7v10l9 5V11m4 9V12l7-3v8Z',
  top: 'M3 3h18v18H3ZM3 9h18M9 9v12'
}

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
