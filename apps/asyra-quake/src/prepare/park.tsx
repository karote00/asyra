import { say as s } from './language'

export function Park() {
  return (
    <svg
      viewBox="0 0 560 346"
      role="img"
      aria-label={s(
        'Example park with two meeting entrances',
        '同一座公園的兩個集合入口示意'
      )}
      className="w-full max-w-2xl self-end"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#c2e8ed" />
          <stop offset="1" stopColor="#faffed" />
        </linearGradient>
        <g id="tree">
          <ellipse cy="1" rx="20" ry="6" fill="#286e56" opacity=".2" />
          <path d="M-3 0v-39h6V0" fill="#826e53" />
          <path
            d="M-18-27Q-23-53 0-69Q18-65 20-32C21-7-15-6-18-27"
            fill="currentColor"
          />
          <path
            d="M-15-24Q-20-48 0-69Q-7-43 5-14Q-9-12-15-24"
            fill="#fff"
            opacity=".19"
          />
        </g>
        <g id="gate">
          <path
            d="M-40 0v-46h79V0H29v-35h-58V0"
            fill="#fff4cd"
            stroke="#725438"
            strokeWidth="2"
          />
          <path d="M-50-39h100l-10-13h-80Z" fill="#b75538" />
          <path d="M-48-39h96" stroke="#733e32" strokeWidth="4" />
        </g>
        <g id="marker">
          <path
            d="M0 0Q-30-24-30-44a30 30 0 0 1 60 0Q30-24 0 0"
            stroke="white"
            strokeWidth="5"
            fill="currentColor"
          />
        </g>
      </defs>
      <path fill="url(#sky)" d="M0 0h560v346H0z" />
      <circle cx="448" cy="71" r="39" fill="#fff8ce" />
      <path
        d="M0 132 65 79 121 105 226 44 291 85 351 67 426 119 512 75 560 98V225H0"
        fill="#99cbb9"
      />
      <path d="M0 140Q62 85 171 139T359 111T560 136V232H0" fill="#81b69c" />
      {[0, 55, 160, 269, 321, 391, 510].map((x, i) => (
        <g
          key={x}
          transform={'translate(' + x + ' ' + (87 + (i % 3) * 20) + ')'}
        >
          <path d="M0 0h50v96H0" fill={i % 2 ? '#fff6de' : '#e5f4ef'} />
          <path d="M50 0h17v96H50" fill="#76aaa9" />
          {Array.from({ length: 4 }, (_, j) => (
            <path
              key={j}
              d={'M8 ' + (12 + j * 17) + 'h33'}
              stroke="#82aeb3"
              strokeWidth="8"
              strokeDasharray="8 5"
            />
          ))}
        </g>
      ))}
      <path d="M0 198Q330 160 560 176V346H0" fill="#a7d79c" />
      <path d="M0 255Q94 228 204 237T449 264T567 226V346H0" fill="#83c386" />
      <path
        d="M-24 355Q190 305 305 347M106 327Q160 235 278 230T484 313L577 350"
        stroke="#f8e7bc"
        strokeWidth="43"
        fill="none"
      />
      <g transform="translate(286 175)">
        <path fill="#f9f5dd" d="M-58 0H58V42H-58z" />
        <path
          stroke="#246478"
          strokeWidth="22"
          strokeDasharray="14 7"
          d="M-47 24h94"
        />
        <path d="M-71 5h142L0-36Z" fill="#23636c" />
        <path d="M-53 0H53L0-30Z" fill="#39898c" />
      </g>
      {[
        [8, 235],
        [36, 218],
        [74, 228],
        [194, 211],
        [218, 232],
        [366, 217],
        [395, 216],
        [528, 221],
        [552, 231],
        [44, 307],
        [8, 324],
        [229, 320],
        [277, 304],
        [318, 325],
        [522, 334]
      ].map(([x, y], i) => (
        <use
          key={i}
          href="#tree"
          x={x}
          y={y}
          color={['#287b64', '#419268', '#116657'][i % 3]}
        />
      ))}
      {[
        [139, 270],
        [452, 272]
      ].map(([x, y], i) => (
        <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
          <use href="#gate" />
          <use href="#marker" y="-65" color={i ? '#ffca63' : '#006b61'} />
          <text
            y="-100"
            fontWeight={800}
            fontSize={26}
            textAnchor="middle"
            fill={i ? '#16384a' : 'white'}
          >
            {i ? 'B' : 'A'}
          </text>
        </g>
      ))}
    </svg>
  )
}
