export function Streets() {
  return (
    <svg
      viewBox="0 0 420 270"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute inset-0 size-full"
    >
      <path
        d="M215-5Q212 59 260 99T302 286"
        stroke="#bad6b0"
        strokeWidth="72"
      />
      <path
        d="M215-5Q212 59 260 99T302 286"
        stroke="#8dcedb"
        strokeWidth="50"
      />
      <path
        d="M210 0q6 60 49 104t43 188"
        stroke="#c3eef1"
        strokeDasharray="18 14"
        strokeWidth="2"
      />
      <path
        fill="#afd59f"
        d="M36 6h125l-14 82-100 7zM342 127l81-21v104l-68 7Z"
      />
      <g stroke="#fff">
        <path
          d="m-14 109 439-22M17-16l59 313M170-5l-61 296M332-12l61 315M-8 190l256 29M77 288l40-277M-10 149l185-12M307 154l108-26M183-10l1 193"
          strokeWidth="8"
        />
        <path
          d="M0 111 420 83M-4 197l430 46M23 0l55 273M154 0l-42 281M319-4l60 280"
          strokeWidth="14"
        />
      </g>
      <path d="M-12 196l458 50M0 112 422 83" stroke="#f5db9b" strokeWidth="8" />
      <path
        d="m216 90 82-6m-79 22 80-6m-54 114 100 11m-102 6 96 9"
        stroke="#a89a78"
        strokeWidth="2.5"
      />
      {[
        [10, 130],
        [61, 133],
        [87, 110],
        [126, 235],
        [23, 233],
        [173, 237],
        [154, 158],
        [198, 171],
        [182, 49],
        [321, 124],
        [374, 21],
        [388, 49],
        [380, 98],
        [282, 13],
        [328, 258]
      ].map(([x, y]) => (
        <g
          key={x}
          transform={
            'translate(' + x + ' ' + y + ') rotate(' + (x < 200 ? 7 : -8) + ')'
          }
        >
          <rect width="26" height="16" rx="3" fill="#c0bcab" />
          <rect width="26" height="16" y="-4" rx="3" fill="#fffcf5" />
          <path d="M5 0h16M5 5h16" stroke="#eee9d7" strokeWidth="2" />
        </g>
      ))}
      {[
        [48, 32],
        [57, 80],
        [81, 75],
        [95, 19],
        [113, 83],
        [210, 134],
        [187, 185],
        [416, 199],
        [390, 182],
        [408, 157],
        [353, 141],
        [93, 221],
        [70, 244],
        [186, 12]
      ].map(([x, y]) => (
        <g key={x}>
          <circle cx={x} cy={y} r="7" fill="#6ba483" />
          <circle cx={x - 2} cy={y - 3} r="6" fill="#91c58b" />
        </g>
      ))}
    </svg>
  )
}
