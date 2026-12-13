import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { english, locale } from '../i18n/text'
import { say as s, official } from './language'
import { commands, usePart, useStatus } from './runtime'
import {
  Action,
  Ref,
  actions,
  link,
  quiet,
  row,
  surface,
  heading
} from './pieces'
import { Household } from './household'
import { Park } from './park'
import { Neighborhood } from './neighborhood'
import { Home, Reminders } from './home'
import { Building } from './building'
import { Assessment } from './assessment'
import { Community } from './community'
import { Card } from './card'
import './paper.css'

function Today() {
  const m = usePart('meeting')
  let question = s(
    'Same park. Same entrance?',
    '約在同一座公園，會在哪個門碰面？'
  )
  let action = s('Start the drill', '開始集合演練')
  let note = s(
    'Answer separately. Compare the landmarks and choose a backup together.',
    '分開寫下你心裡的入口，對照彼此的答案，一起選好備用地點。'
  )

  if (m.place) {
    question = m.place + ' / ' + m.entrance
    note = m.checked
      ? s(
          'Can you recall both places without looking?',
          '不看答案，還記得兩個地點嗎？'
        )
      : s(
          'Check the entrance and backup on your next walk.',
          '下次走訪，記得一起確認入口和備用地點。'
        )
    action = s('Review agreement', '檢視集合約定')
  }

  if (m.practiced) {
    note = s('Rehearsed without hints', '無提示複演完成') + ' - ' + m.practiced
  }

  return (
    <>
      <Reminders />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold">
          {s('Today’s practice', '今天練什麼')}
        </h1>
        <span className={quiet}>
          {s('Meeting arrangements practiced', '集合安排演練進度')}{' '}
          {Number(!!m.place) + Number(!!m.checked) + Number(!!m.practiced)} / 3
        </span>
      </div>
      <section className="grid overflow-hidden rounded-3xl bg-[#d9eff2] lg:grid-cols-[1fr_1.06fr]">
        <div className="self-center p-7 sm:px-10 sm:py-10">
          <div className="mb-5 flex items-center gap-2 font-semibold text-tide">
            <svg
              width="19"
              height="19"
              viewBox="0 0 20 20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="10" cy="10" r="9" />
              <path d="M10 4v6l4 3" />
            </svg>
            {s('5 min - Solo or together', '5 分鐘 - 一人或兩人')}
          </div>
          <h2 className="max-w-[14em] text-balance text-3xl font-bold leading-snug sm:text-4xl">
            {question}
          </h2>
          <p className="my-5 max-w-sm text-lg">{note}</p>
          <a
            href="#household"
            className={actions + ' bg-tide text-white hover:bg-teal-900'}
          >
            {action}
          </a>
        </div>
        <Park />
      </section>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className={surface}>
          <h2 className={heading}>
            {s('One step at a time', '接下來可以做的事')}
          </h2>
          {tasks.map(([hash, title, detail]) => (
            <a
              className="flex items-center justify-between gap-3 border-t border-edge py-4 hover:text-tide"
              key={hash}
              href={'#' + hash}
            >
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className={quiet}>{detail}</p>
              </div>
              <span aria-hidden="true" className="text-2xl text-tide">
                ›
              </span>
            </a>
          ))}
        </section>
        <aside className="space-y-3 px-3 py-5">
          <h2 className={heading}>
            {s('Bring it along', '出門前，帶一份約定')}
          </h2>
          <p>
            {s(
              'Download a pocket card before a walk. A meeting point does not establish shelter availability.',
              '走訪前，先把家庭卡下載到手機。集合地點和政府開設的收容處所要分開確認。'
            )}
          </p>
          <a className={link} href="#card">
            {s('Open family card', '開啟家庭卡')}
          </a>
          <div className="border-t border-edge pt-3">
            <Ref href={official.family}>
              {s('National Fire Agency resources', '消防署全民防災 e 點通')}
            </Ref>
          </div>
        </aside>
      </div>
    </>
  )
}

const tasks = [
  [
    'building',
    s('Find assessment records', '找出評估紀錄'),
    s(
      'Start with a request to the committee.',
      '向管委會詢問，整理想請教的問題。'
    )
  ],
  [
    'home',
    s('Check a room', '檢視居家環境'),
    s(
      'Check clearance, equipment and training.',
      '確認通道空間與設備，安排實作課程。'
    )
  ],
  [
    'neighborhood',
    s('Walk the neighborhood', '走一趟生活圈'),
    s(
      'Compare crossings, access and backup plans.',
      '實際走訪，確認兩條路線是否共用同一座橋。'
    )
  ],
  [
    'household',
    s('Check a landmark', '確認集合地標'),
    s(
      'Visit both choices and note any barrier.',
      '走訪兩個地點，記下沿途障礙。'
    )
  ],
  [
    'card',
    s('Practice offline', '練習斷網聯繫'),
    s('Keep a copy you can read offline.', '試著在沒有網路的情況下開啟卡片。')
  ]
]
const pages = [
  ['today', s('Today', '今天'), Today],
  ['household', s('Meet', '集合演練'), Household],
  ['neighborhood', s('Nearby', '生活圈'), Neighborhood],
  ['home', s('Home', '我的家'), Home],
  ['building', s('Building', '建物履歷'), Building],
  ['assessment', s('Model', '構架教室'), Assessment],
  ['community', s('Community', '社區共練'), Community],
  ['card', s('Family card', '家庭卡'), Card]
] as const

function Device() {
  const mode = useStatus('mode')
  const [confirming, confirm] = useState(false)
  const labels = {
    device: s('Saved on device', '已存本機'),
    session: s('Session only', '暫不儲存'),
    protected: s(
      'Original protected. Storage unavailable or invalid.',
      '無法讀取，已保護原始資料。'
    ),
    failed: s(
      'Save failed. Previous copy retained.',
      '儲存失敗，已保留先前版本。'
    ),
    eraseFailed: s(
      'Could not erase. Check device storage.',
      '清除失敗，請檢查瀏覽器權限。'
    )
  }

  return (
    <div className={row + ' print:hidden'}>
      <span role="status" className={quiet}>
        {labels[mode]}
      </span>
      {mode !== 'device' && mode !== 'protected' && mode !== 'eraseFailed' && (
        <button className={link} onClick={() => commands.keep()}>
          {s('Save on device', '存到本機')}
        </button>
      )}
      {!confirming ? (
        <button
          className="min-h-11 text-sm underline"
          onClick={() => confirm(true)}
        >
          {s('Clear', '清除')}
        </button>
      ) : (
        <>
          <Action
            onClick={() => {
              if (commands.erase()) {
                location.hash = 'today'
              }

              confirm(false)
            }}
          >
            {s('Erase all exercise data', '確認清除所有練習')}
          </Action>
          <Action light onClick={() => confirm(false)}>
            {s('Cancel', '取消')}
          </Action>
        </>
      )}
    </div>
  )
}

function App() {
  const [hash, open] = useState(location.hash)
  const generation = useStatus('generation')
  const [id, , Page] = pages.find(([key]) => '#' + key === hash) ?? pages[0]

  useEffect(() => {
    const navigate = () => {
      open(location.hash)
      window.scrollTo(0, 0)
      document.querySelector('main')?.focus()
    }

    window.addEventListener('hashchange', navigate)

    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const simulator = english ? './?lang=en' : './'

  return (
    <>
      <header className="border-b border-edge bg-white print:hidden">
        <div className="mx-auto max-w-6xl px-4 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-x-3 py-3">
            <a href="#today" className={row + ' text-xl font-bold'}>
              <svg
                width="38"
                height="38"
                aria-hidden="true"
                viewBox="0 0 40 40"
              >
                <rect width="40" height="40" rx="12" fill="#006b61" />
                <path
                  d="m7 19 13-11 13 11M12 18v12h16V18"
                  stroke="white"
                  strokeWidth="3"
                  fill="none"
                />
                <path
                  d="m16 22 3 3 6-7"
                  stroke="#ffca63"
                  strokeWidth="3"
                  fill="none"
                />
              </svg>
              {s('Family workbook', '安家練習簿')}
              <span className="hidden text-sm font-medium text-faint sm:inline">
                Asyra Quake
              </span>
            </a>
            <Device />
          </div>
          <nav
            aria-label={s('Workbook', '練習簿')}
            className="grid grid-cols-4 items-stretch gap-x-1 text-center text-sm sm:flex sm:flex-wrap sm:gap-x-5 sm:text-base"
          >
            {pages.map(([key, title]) => (
              <a
                key={key}
                href={'#' + key}
                aria-current={key === id ? 'page' : undefined}
                className="border-b-3 border-transparent py-2.5 sm:py-3 font-semibold text-faint hover:text-tide aria-[current=page]:border-tide aria-[current=page]:text-tide"
              >
                {title}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main
        tabIndex={-1}
        className={
          'mx-auto max-w-6xl px-4 py-5 focus:outline-none sm:px-8 sm:py-7 print:p-0' +
          (id === 'card' || id === 'building' ? '' : ' print:hidden')
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm print:hidden">
          <strong className="rounded-md bg-amber-100 px-2 py-1 text-amber-950">
            {s('Practice only', '防災練習')}
          </strong>
          {s(
            'Use fictional details. Local only. No live alerts or directions.',
            '請用虛構資料，僅供本機練習。無即時警報或避難導航。'
          )}
          <a className="ml-auto underline" href={simulator}>
            {s('District exercise', '街區模擬')}
          </a>
        </div>
        <Page key={id + generation} />
      </main>
    </>
  )
}

document.documentElement.lang = locale
document.title = s('Family workbook', '安家練習簿') + ' - Asyra Quake'
const root = document.getElementById('root')

if (!root) {
  throw Error('Missing workbook host')
}

createRoot(root).render(<App />)
