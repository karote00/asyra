import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { english, locale } from '../i18n/text'
import { say as s } from './language'
import { commands, useStatus } from './runtime'
import { Action, row, actions } from './pieces'
import { Icon, Emblem } from './icons'
import { Today } from './today'
import { Household } from './household'
import { Neighborhood } from './neighborhood'
import { Home } from './home'
import { Building } from './building'
import { Assessment } from './assessment'
import { Community } from './community'
import { Card } from './card'
import './paper.css'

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
  const dialog = useRef<HTMLDialogElement>(null)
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

  let statusStyle = 'max-w-52 rounded-lg bg-amber-100 px-2 py-1 text-xs'

  if (mode === 'session') {
    statusStyle = 'sr-only'
  }

  if (mode === 'device') {
    statusStyle =
      'inline-flex items-center gap-1 text-xs font-semibold text-tide'
  }

  const canSave = mode === 'session' || mode === 'failed'

  return (
    <div className="flex flex-wrap items-center gap-1 sm:gap-2">
      <span role="status" className={statusStyle}>
        {mode === 'device' && <Icon name="check" size={16} />}
        {labels[mode]}
      </span>
      {canSave && (
        <button
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-tide hover:bg-sea sm:px-3"
          onClick={() => commands.keep()}
        >
          <Icon name="save" size={17} />
          {s('Save on device', '存到本機')}
        </button>
      )}
      <button
        className="grid size-10 place-items-center rounded-lg text-faint hover:bg-rose-50 hover:text-red-800"
        title={s('Clear', '清除')}
        aria-label={s('Clear', '清除')}
        onClick={() => dialog.current?.showModal()}
      >
        <Icon name="trash" size={17} />
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(25rem,92vw)] rounded-2xl p-6 text-ink shadow-xl backdrop:bg-slate-950/35"
        aria-labelledby="erase-heading"
      >
        <h2 className="text-xl font-bold" id="erase-heading">
          {s('Clear this workbook?', '清除練習簿？')}
        </h2>
        <p className="mt-2 mb-5 text-sm text-faint">
          {s(
            'This removes exercises saved in this browser, including other tabs. Downloaded copies remain.',
            '這會刪除這個瀏覽器中所有練習紀錄，也會同步清除其他分頁。已下載的檔案會保留。'
          )}
        </p>
        <div className={row + ' justify-end'}>
          <Action light onClick={() => dialog.current?.close()}>
            {s('Cancel', '取消')}
          </Action>
          <button
            className={actions + ' bg-rose-800 text-white hover:bg-rose-900'}
            onClick={() => {
              if (commands.erase()) {
                location.hash = 'today'
              }

              dialog.current?.close()
            }}
          >
            {s('Erase all exercise data', '確認清除所有練習')}
          </button>
        </div>
      </dialog>
    </div>
  )
}

const width = 'mx-auto max-w-[1200px] px-3 sm:px-6 lg:px-9'

function Header({ id }: { id: string }) {
  return (
    <header className="border-b border-edge bg-white print:hidden">
      <div
        className={
          width +
          ' flex flex-wrap items-center justify-between gap-x-1 py-1.5 min-[1120px]:min-h-[72px] min-[1120px]:flex-nowrap'
        }
      >
        <a
          href="#today"
          className="inline-flex items-center gap-2 text-base leading-snug font-bold tracking-tight min-[400px]:text-lg sm:text-xl"
        >
          <Emblem />
          <span>
            {s('Family workbook', '安家練習簿')}
            <span className="hidden text-xs font-medium tracking-normal text-faint sm:block">
              Asyra Quake
            </span>
          </span>
        </a>
        <nav
          aria-label={s('Workbook', '練習簿')}
          className="order-last mt-1 grid w-full grid-cols-4 text-center text-[0.875rem] font-semibold sm:grid-cols-8 min-[1120px]:order-none min-[1120px]:mt-0 min-[1120px]:flex min-[1120px]:w-auto min-[1120px]:text-[0.9375rem]"
        >
          {pages.map(([key, title]) => (
            <a
              key={key}
              aria-current={id === key ? 'page' : undefined}
              href={'#' + key}
              className="inline-flex min-h-10 items-center justify-center rounded-lg px-1 leading-tight text-faint hover:bg-paper hover:text-tide aria-[current=page]:bg-sea aria-[current=page]:text-tide min-[1120px]:px-3"
            >
              {title}
            </a>
          ))}
        </nav>
        <Device />
      </div>
    </header>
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
      document.querySelector('main')?.focus({ preventScroll: true })
    }

    window.addEventListener('hashchange', navigate)

    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const simulator = english ? './?lang=en' : './'

  return (
    <>
      <Header id={id} />
      <main
        tabIndex={-1}
        className={
          width +
          ' pb-10 focus:outline-none print:p-0' +
          (id === 'card' || id === 'building' ? '' : ' print:hidden')
        }
      >
        <div className="flex items-center justify-between gap-2 py-2.5 text-xs leading-snug text-faint sm:py-3 sm:text-[0.8125rem] print:hidden">
          <span className="flex items-center gap-2">
            <Icon name="alert" size={16} />
            {s(
              'Fictional data only. No live alerts or navigation.',
              '請用虛構資料，無即時警報或導航。'
            )}
          </span>
          <a
            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-1 font-semibold text-tide hover:underline"
            href={simulator}
          >
            <Icon name="map" size={16} />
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
