import { say as s } from './language'
import { Icon } from './icons'
import type { Checks } from './checks'

const rooms = [
  {
    name: s('Bedroom', '臥室'),
    scene: (
      <>
        <rect x="12" y="18" width="16" height="30" rx="4" fill="#315765" />
        <rect x="21" y="25" width="20" height="13" rx="5" fill="white" />
        <path d="M26 33h50q7 0 7 6v7H26Z" fill="#79bdad" />
        <path d="M44 33h24v17H44Z" fill="#f2ad48" />
        <path d="M46 33h15v17H46Z" fill="#ffdb79" />
        <path d="M13 47h70m-65 0v6m61-6v6" stroke="#315765" strokeWidth="4" />
        <path d="M72 29V13" stroke="#315765" strokeWidth="2" />
        <path d="M62 18 66 7h12l4 11Z" fill="#ee9058" />
      </>
    )
  },
  {
    name: s('Living room', '客廳'),
    scene: (
      <>
        <rect
          x="21"
          y="9"
          width="26"
          height="16"
          fill="#fffaf1"
          stroke="#a48766"
          strokeWidth="2"
        />
        <path d="M23 22 31 15l5 4 3-3 6 6" fill="#73b69e" />
        <rect x="20" y="28" width="57" height="17" rx="6" fill="#3b827f" />
        <path d="M22 44h52M25 44v9m46-9v9" stroke="#315765" strokeWidth="4" />
        <rect
          x="26"
          y="32"
          width="15"
          height="13"
          rx="3"
          fill="#ffd46a"
          transform="rotate(14 34 39)"
        />
        <path
          d="M20 37v8h56v-8"
          fill="none"
          stroke="#67b5a4"
          strokeWidth="11"
          strokeLinecap="round"
        />
        <path d="M69 29V13" stroke="#38575e" strokeWidth="2" />
        <path d="M59 17 63 7h12l4 10Z" fill="#f09551" />
      </>
    )
  },
  {
    name: s('Kitchen', '廚房'),
    scene: (
      <>
        <rect x="14" y="8" width="39" height="16" rx="2" fill="#6ab3a6" />
        <rect x="59" y="8" width="22" height="46" rx="3" fill="#416978" />
        <path d="M33 8v16m26-1h22M64 28v10" stroke="#ecf7f2" strokeWidth="2" />
        <rect x="14" y="34" width="41" height="20" fill="#e69452" />
        <path
          d="M13 34h43M23 40h10m-10 6h10"
          stroke="#405a5c"
          strokeWidth="3"
        />
        <path
          d="M42 30v-3q0-6 6-2v8"
          stroke="#315765"
          strokeWidth="2"
          fill="none"
        />
        <path d="M17 28h15l-2 5H19Z" fill="#ffbb43" />
      </>
    )
  }
]

export function RoomPicker({
  records,
  selected,
  choose
}: {
  records: Checks['rooms']
  selected: number
  choose: (index: number) => void
}) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {rooms.map(({ scene, name }, i) => (
        <button
          type="button"
          key={name}
          aria-pressed={selected === i}
          onClick={() => choose(i)}
          className="relative grid justify-items-center gap-1 rounded-xl border border-edge bg-paper py-2 text-sm font-semibold text-faint hover:border-tide aria-pressed:border-tide aria-pressed:bg-sea aria-pressed:text-tide"
        >
          <svg className="w-16 sm:w-24" aria-hidden="true" viewBox="0 0 96 60">
            <ellipse
              cx="48"
              cy="53"
              rx="40"
              ry="3"
              fill="#1d5961"
              opacity=".12"
            />
            {scene}
          </svg>
          {name}
          {records[i].checked && (
            <span className="absolute top-1 right-1 rounded-full bg-tide p-0.5 text-white">
              <Icon name="check" size={14} />
              <span className="sr-only">{s('Checked', '已檢視')}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
