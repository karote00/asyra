import { say as s, official } from './language'
import { usePart } from './runtime'
import { obsolete } from './agreement'
import { actions, quiet, Ref } from './pieces'
import { Park } from './park'
import { Reminders } from './home'
import { Icon } from './icons'
import { Steps } from './meeting-panel'

function Entrance() {
  const m = usePart('meeting')
  let title = (
    <>
      {s('Same park.', '約在同一座公園，')}
      <br />
      {s('Same entrance?', '會在哪個門碰面？')}
    </>
  )
  let action = s('Start the drill', '開始集合演練')
  let note = s(
    'Try a sample on your own or compare answers with someone.',
    '一個人可用範例試填，兩個人可以分開答再比對。'
  )

  if (m.place) {
    title = (
      <>
        {m.place}
        <br />
        {m.entrance}
      </>
    )
    action = s('Check both places', '確認兩個地點')
    note = s(
      'Check the entrance and the backup on your walk.',
      '實地確認入口，也走一趟備用地點。'
    )
  }

  if (m.checked && !m.practiced) {
    title = <>{s('Remember both places?', '還記得入口和備用地點嗎？')}</>
    action = s('Practice recall', '不看卡再練一次')
    note = s(
      'Think of both answers before you look.',
      '先自己想，再核對上次的約定。'
    )
  }

  if (m.practiced) {
    action = s('Review agreement', '檢視集合約定')
    note =
      s('Rehearsed without hints', '已完成無提示複演') + ' - ' + m.practiced
  }

  return (
    <section className="overflow-hidden rounded-[22px] bg-white ring-1 ring-edge">
      <div className="relative isolate grid bg-[#e3f5f3] md:grid-cols-[45%_55%]">
        <div className="z-10 min-w-0 self-center px-5 pt-5 sm:px-8 sm:pt-7 md:pr-0 md:pb-8 lg:px-10 lg:py-9 lg:pr-0">
          <div className="flex items-center gap-4 text-sm font-semibold text-tide">
            {m.place ? (
              <>
                <Icon name="pin" />
                {s('Meeting point', '集合約定')}
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="clock" size={17} />
                  {s('5 min', '5 分鐘')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="people" size={18} />
                  {s('1–2 people', '1–2 人')}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-2 text-[clamp(1.4rem,3vw,2.3rem)] leading-[1.34] font-bold tracking-tight text-balance">
            {title}
          </h1>
          <p className="mt-2 mb-4 text-[0.9375rem] leading-relaxed sm:mb-5 sm:text-base">
            {note}
          </p>
          <a
            href="#household"
            className={
              actions + ' bg-tide text-white hover:bg-teal-900 sm:px-5'
            }
          >
            {action}
            <Icon name="right" size={16} />
          </a>
        </div>
        <div className="relative -mt-4 self-end md:mt-0 md:-ml-[16%]">
          <Park />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-b from-[#e3f5f3] to-transparent to-15% md:bg-linear-to-r md:to-22%"
          />
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-3 py-4 sm:px-8">
        <Steps />
      </div>
    </section>
  )
}

function Visits() {
  const { rooms, places } = usePart('checks')
  const { files } = usePart('dossier')
  const paths = [
    [
      'home',
      'house',
      s('Check a room', '檢查家中擺設'),
      s('Start at a bed, a window or a door.', '從床邊、窗邊或門口開始。'),
      rooms.filter((r) => r.checked).length,
      rooms.length,
      'bg-[#e1f4e9] text-tide'
    ],
    [
      'neighborhood',
      'map',
      s('Walk the neighborhood', '走訪周邊設施'),
      s('Note entrances and shared crossings.', '記下入口，比對兩條路線。'),
      places.filter((p) => p.visited).length,
      places.length,
      'bg-[#e4f1fd] text-[#286698]'
    ],
    [
      'building',
      'building',
      s('Find assessment records', '查詢耐震評估紀錄'),
      s(
        'Ask the committee for the missing files.',
        '用詢問範本向管委會索取資料。'
      ),
      files.filter((n) => n >= 2).length,
      files.length,
      'bg-[#fff0d1] text-[#895415]'
    ]
  ] as const

  return (
    <section className="divide-y divide-edge rounded-2xl bg-white px-4 ring-1 ring-edge sm:px-6">
      {paths.map(([id, icon, title, detail, count, total, tint]) => (
        <a
          key={id}
          href={'#' + id}
          className="group flex min-h-20 items-center gap-3 py-3 sm:gap-4 sm:py-4"
        >
          <span
            className={
              'grid size-10 shrink-0 place-items-center rounded-xl sm:size-12 ' +
              tint
            }
          >
            <Icon name={icon} size={24} />
          </span>
          <div className="flex-1">
            <h2 className="font-bold group-hover:text-tide sm:text-[1.0625rem]">
              {title}
            </h2>
            <p className={quiet}>{detail}</p>
          </div>
          {count > 0 && (
            <span className="text-sm font-semibold tabular-nums text-tide">
              {count} / {total}
            </span>
          )}
          <span className="text-faint group-hover:text-tide">
            <Icon name="right" />
          </span>
        </a>
      ))}
    </section>
  )
}

function Pocket() {
  const m = usePart('meeting')
  let title = s('Take a copy offline', '離線也能看約定')
  let action = s('Preview blank card', '預覽空白卡')

  if (m.place) {
    title = s('Revision ', '版本 ') + m.revision
    action = s('Open family card', '開啟家庭卡')
  }

  if (obsolete(m)) {
    title = s('New revision available', '約定已更新')
    action = s('Replace old card', '更換舊卡')
  }

  return (
    <aside className="relative isolate flex flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-[#134950] p-5 text-white sm:p-6">
      <svg
        aria-hidden="true"
        className="absolute right-0 bottom-0 -z-10 h-full opacity-20"
        viewBox="0 0 260 220"
        fill="none"
        stroke="#94d8bd"
      >
        {Array.from({ length: 15 }, (_, i) => (
          <path
            key={i}
            d="M286 1C155 1 248 171 131 142S-23 186-15 246"
            transform={'translate(' + i * 6 + ' ' + i * 6 + ')'}
          />
        ))}
      </svg>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Icon name="card" size={23} />
        {s('Family card', '家庭卡')}
      </h2>
      <div>
        <p className="text-xl font-semibold text-balance sm:text-2xl">
          {title}
        </p>
        <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-[#d1ede5]">
          {m.place
            ? s(
                'Keep the latest copy on paper or on your phone.',
                '下載到手機或印出，記得換掉舊版。'
              )
            : s(
                'Print a blank card now, or fill it in together after the drill.',
                '先印空白卡，或在演練後下載約定。'
              )}
        </p>
      </div>
      <a
        href="#card"
        className={actions + ' self-start bg-white text-ink hover:bg-sea'}
      >
        <Icon name={m.place ? 'card' : 'print'} size={17} />
        {action}
      </a>
    </aside>
  )
}

export function Today() {
  return (
    <>
      <Reminders />
      <Entrance />
      <div className="mt-5 grid gap-5 md:grid-cols-[1.6fr_1fr] lg:mt-6 lg:gap-6">
        <Visits />
        <Pocket />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 text-sm text-faint">
        <p>
          {s(
            'A family meeting point does not confirm an open shelter.',
            '家庭集合點與收容處所的開設狀態，請分別確認。'
          )}
        </p>
        <Ref href={official.family}>
          {s('National Fire Agency resources', '消防署全民防災 e 點通')}
        </Ref>
      </div>
    </>
  )
}
