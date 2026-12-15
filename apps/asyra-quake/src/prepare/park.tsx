import { say as s } from './language'

function Landmarks() {
  return (
    <>
      <g transform="translate(207 216)">
        <ellipse cy="7" rx="70" ry="6" fill="#57765a" opacity=".25" />
        <path d="M-52 0V-43H52V0H39V-32H-39V0Z" fill="#99533c" />
        <path d="M-52 0V-43H47V0H39V-32H-44V0Z" fill="#da8053" />
        <path d="M-55-43h110v6H-55Z" fill="#f9ca85" />
        <path d="M-65-43q16-4 20-14h90q4 10 20 14Z" fill="#244e52" />
        <path d="M-49-55h98" stroke="#568985" strokeWidth="4" />
        <path d="M-60-41H60" stroke="#71392f" strokeWidth="3" />
        <path d="M-35-37v10m70-10v10" stroke="#9a4831" strokeWidth="2" />
        <path
          d="M-35-34v9m70-9v9"
          stroke="#f46843"
          strokeLinecap="round"
          strokeWidth="8"
        />
        <path d="M-56 0h20m72 0h20" stroke="#f7e3b9" strokeWidth="7" />
      </g>
      <g transform="translate(534 218)">
        <ellipse cy="3" rx="46" ry="6" fill="#57765a" opacity=".22" />
        <path d="M-8-50h16L12 0h-24Z" fill="#467976" />
        <path d="M-9-43h9V0h-12Z" fill="#faf1d8" />
        <path d="M-16 0h32" stroke="#345852" strokeWidth="5" />
        <circle
          cy="-48"
          r="20"
          stroke="#0d6461"
          fill="#fffbed"
          strokeWidth="5"
        />
        <path
          d="M-12-48h2m10-12v2m12 10h-2M0-36v-2M0-56v8l6 4"
          fill="none"
          stroke="#203f50"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
      {[
        [207, 154],
        [534, 143]
      ].map(([x, y], i) => (
        <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
          <path
            d="M0 0C-7-8-28-25-28-41a28 28 0 0 1 56 0C28-25 7-8 0 0"
            stroke="white"
            strokeWidth="4"
            fill={i ? '#ffbf4e' : '#006b61'}
          />
          <text
            y="-32"
            textAnchor="middle"
            fontSize="24"
            fontWeight="800"
            fill={i ? '#16384a' : 'white'}
          >
            {i ? 'B' : 'A'}
          </text>
        </g>
      ))}
    </>
  )
}

function Skyline() {
  return (
    <>
      <circle cx="585" cy="63" r="39" fill="#ffe49a" />
      <g fill="white" opacity=".91">
        <path d="M96 61q0-9 17-10 18-36 46-5 17-8 28 9 14-1 18 6Z" />
        <path d="M423 46q2-12 21-9 17-27 36 1 13-1 18 8Z" />
      </g>
      <path
        d="M306 45q6-3 10 3 3-8 11-7m-35 15q4-1 7 3 2-5 7-4"
        fill="none"
        stroke="#557b86"
        strokeLinecap="round"
        strokeWidth="2"
      />
      <path
        d="M0 165 103 95l42 7 98-41 46 17 26-4 70 33 83-51 64 30 37 6 54-31 67 20v106H0"
        fill="#badfd5"
      />
      <path
        d="M0 151Q115 64 202 120L333 81l69 24 40-3 63 25 101-43 84 22v82H0"
        fill="#93c7ba"
      />
      <g opacity=".89">
        {[
          [83, 127, 33],
          [108, 104, 39],
          [149, 116, 49],
          [251, 125, 44],
          [278, 104, 36],
          [314, 124, 38],
          [392, 111, 42],
          [432, 89, 32],
          [462, 119, 40],
          [557, 98, 35],
          [600, 112, 33],
          [641, 82, 45]
        ].map(([x, y, w], i) => (
          <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
            <rect x="7" y="-6" width="16" height="8" fill="#649c9c" />
            <rect width={w} height="60" fill={i % 3 ? '#fff9e3' : '#c9eae4'} />
            <rect x={w - 9} width="12" height="60" fill="#76a8ab" />
            <path
              d={
                'M5 7h' +
                (w - 17) +
                'M5 17h' +
                (w - 17) +
                'M5 27h' +
                (w - 17) +
                'M5 37h' +
                (w - 17)
              }
              stroke="#83adb0"
              strokeWidth="5"
              strokeDasharray="5 4"
            />
          </g>
        ))}
      </g>
      <path d="M-5 137H700v15H-5" fill="#669390" />
      <path d="M-5 137H700" stroke="#fff6da" strokeWidth="6" />
      <path
        d="M100 151h600"
        stroke="#b4cbb9"
        strokeWidth="6"
        strokeDasharray="11 34"
      />
      <g transform="translate(238 116)">
        <path d="M0 18V0h159q16 0 27 16v2Z" fill="#fffcf2" />
        <path d="M0 14h183" stroke="#e88545" strokeWidth="4" />
        <path
          d="M5 6h158"
          stroke="#315965"
          strokeWidth="6"
          strokeDasharray="11 4"
        />
        <path d="M57 1v16m60-16v16" stroke="#728e94" strokeWidth="3" />
      </g>
    </>
  )
}

function Grove() {
  return (
    <defs>
      <g id="canopy">
        <ellipse cy="1" rx="23" ry="5" fill="#285348" opacity=".23" />
        <path d="M0 1v-41" stroke="#765b3c" strokeWidth="5" />
        <path
          d="M-4-16Q-36-16-26-44q-6-13 8-20 14-27 33-7 19 6 13 27Q37-12-4-16"
          fill="currentColor"
        />
        <path
          d="M-4-16Q-36-16-26-44q-6-13 8-20 14-27 33-7-23 4-18 30l-7 3Z"
          fill="#e4f49f"
          opacity=".35"
        />
        <path
          d="M0-12v-28m-8 7 8 10 11-13"
          stroke="#174d49"
          strokeWidth="2"
          fill="none"
        />
      </g>
      <g id="walker">
        <path
          d="M0-12-3 0m4-12 6 11"
          fill="none"
          stroke="#233f4a"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path d="m-2-24-4 10m10-9 5 6" stroke="#a5673f" strokeWidth="3" />
        <path
          d="M0-25v11"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <circle cy="-31" r="5" fill="#d7854c" />
        <path d="M-5-30q-2-10 9-6l2 5Z" fill="#16384a" />
      </g>
    </defs>
  )
}

export function Park() {
  return (
    <svg
      viewBox="0 0 690 312"
      role="img"
      aria-label={s(
        'Two entrances to the same park, A at the gate and B at the clock',
        '同一座公園有兩個入口，A 是牌樓，B 是時鐘'
      )}
      className="block w-full"
    >
      <Grove />
      <Skyline />
      <path d="M0 162Q273 132 435 155T690 145V312H0" fill="#b9dc90" />
      <path d="M0 175q163-26 215 19t282 0L690 155v157H0Z" fill="#8ac284" />
      <path
        d="M329 171Q354 151 429 172T571 168Q513 194 420 183T329 171"
        fill="#77c8d0"
      />
      <path d="M380 173h32m38 5h29" stroke="#e3f5f3" strokeWidth="2" />
      <path
        d="M72 317Q127 244 185 207T340 174Q218 197 229 213Q77 262 367 278Q517 285 533 221L479 193Q599 224 572 250Q560 269 481 317Z"
        fill="#fce3af"
      />
      <path d="M0 294Q120 253 261 268T510 296L700 246v66H0" fill="#6caa74" />
      <path
        d="M138 312Q313 268 377 268T551 233Q469 302 349 312Z"
        fill="#f8d397"
      />
      {[
        [38, 210, 1.4],
        [94, 198, 0.96],
        [134, 207, 0.66],
        [269, 174, 0.7],
        [292, 181, 0.47],
        [468, 160, 0.47],
        [582, 187, 0.7],
        [627, 195, 1.23],
        [687, 192, 1.5]
      ].map(([x, y, k], i) => (
        <use
          key={x}
          href="#canopy"
          transform={'translate(' + x + ' ' + y + ') scale(' + k + ')'}
          color={['#327f64', '#5a9c57', '#20695a'][i % 3]}
        />
      ))}
      <Landmarks />
      <g
        transform="translate(339 220)"
        fill="none"
        stroke="#65472f"
        strokeWidth="4"
      >
        <path d="M0-14V5m54-19V5" />
        <path d="M-6-13h66M-6-5h66" stroke="#cd703b" strokeWidth="6" />
      </g>
      <use href="#walker" x="206" y="257" color="#e66036" />
      <use
        href="#walker"
        transform="translate(222 256) scale(.7)"
        color="#ffbc2a"
      />
      <use href="#walker" x="516" y="255" color="#17687a" />
      <path
        d="M0 254Q85 191 124 261Q169 255 181 286Q247 270 313 312H0M426 312Q456 279 535 293Q536 257 589 268Q603 205 690 225V312"
        fill="#28795f"
      />
      <use
        href="#canopy"
        transform="translate(671 297) scale(1.56)"
        color="#116151"
      />
      <path
        d="M0 308Q142 243 215 314M546 315Q620 251 691 287V312"
        fill="#154e4a"
      />
      <path
        d="M95 261q28-12 45 5m426 18q21-13 36-7m-321-47 41-3m65 17 39-4"
        stroke="#ffe395"
        strokeWidth="5"
        strokeDasharray="4 9"
        fill="none"
      />
    </svg>
  )
}
