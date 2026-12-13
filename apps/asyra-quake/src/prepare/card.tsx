import { useState } from 'react'
import { cardContent, cardText, obsolete } from './agreement'
import { say as s, today } from './language'
import { usePart, change } from './runtime'
import { Action, actions, download, quiet, surface } from './pieces'
import { Icon } from './icons'

function Preview({ card }: { card: ReturnType<typeof cardContent> }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-edge print:rounded-none print:ring-0">
      <div className="bg-[#134950] px-5 py-4 text-white sm:px-7 print:bg-white print:px-0 print:text-black">
        <h1 className="flex items-center gap-2 text-lg font-semibold sm:text-xl">
          <Icon name="card" size={24} />
          {card.title}
        </h1>
        <p className="mt-1 text-sm print:text-base">{card.warning}</p>
      </div>
      <pre className="px-5 py-4 font-sans text-base whitespace-pre-wrap sm:px-7 print:px-0 print:text-xl">
        <span className="block text-sm text-faint tabular-nums print:text-black">
          {card.edition}
        </span>
        {card.groups.map(({ name, rows }) => (
          <span className="mt-5 block" key={name}>
            <strong className="mb-1 block text-tide print:text-black">
              {name}
            </strong>
            {rows.map(([label, value]) => (
              <span
                className="grid min-h-11 break-inside-avoid grid-cols-[minmax(5rem,38%)_1fr] gap-2 border-b border-dashed border-slate-300 py-2.5"
                key={label}
              >
                <span className="text-faint print:text-black">{label}</span>
                <strong>{value}</strong>
              </span>
            ))}
          </span>
        ))}
      </pre>
      <p className="px-5 pb-5 text-sm leading-relaxed text-faint sm:px-7 print:px-0 print:text-base print:text-black">
        {card.notes.join(' ')}
      </p>
    </section>
  )
}

export function Card() {
  const m = usePart('meeting')
  const [details, include] = useState(false)
  const date = today()
  const saved = m.issued === m.revision

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-5 md:grid-cols-[1.35fr_1fr] print:block">
      <Preview card={cardContent(m, date, details)} />
      <section className={surface + ' space-y-4 print:hidden'}>
        <h2 className="text-xl font-bold">
          {m.place
            ? s('Keep a current copy', '留一份最新的約定')
            : s('Blank card', '空白家庭卡')}
        </h2>
        {!m.place && (
          <>
            <p>
              {s(
                'On paper, agree on one gate first. Then choose a different place as a backup. The drill can fill this card for you.',
                '印出來，先一起寫下同一個入口，再約好另一處備用地點。也可以用集合演練帶入答案。'
              )}
            </p>
            <a
              href="#household"
              className={actions + ' bg-sea text-tide hover:bg-teal-100'}
            >
              {s('Start the drill', '開始集合演練')}
              <Icon name="right" size={16} />
            </a>
          </>
        )}
        {obsolete(m) && (
          <p
            role="status"
            className="rounded-lg bg-amber-50 p-3 text-amber-950"
          >
            {s('Replace previous copies', '紀錄已更新，請更換舊卡。')}
          </p>
        )}
        {m.place && (
          <p className={quiet}>
            {s(
              'Check the gate and backup. Keep a printed or downloaded copy before marking it as kept.',
              '先核對入口和備用地點。下載或列印留存後再按「已留存此版本」。'
            )}
          </p>
        )}
        <label className="flex items-center gap-2 border-t border-edge pt-4">
          <input
            type="checkbox"
            aria-describedby="contact-help"
            checked={details}
            onChange={(e) => include(e.target.checked)}
          />
          {s('Include contact method', '附上備用聯絡方式')}
        </label>
        <p id="contact-help" className={quiet}>
          {s(
            'Tick to include a contact row in the preview, download and print. Copies cannot be recalled.',
            '勾選後，預覽、下載和列印都會多一欄聯絡方式。副本無法收回。'
          )}
        </p>
        <div className="grid gap-2">
          <Action
            onClick={() =>
              download(cardText(m, date, details), 'family-' + m.revision)
            }
          >
            <Icon name="download" />
            {s('Download offline copy', '下載離線文字檔')}
          </Action>
          <Action light onClick={() => window.print()}>
            <Icon name="print" />
            {s('Print large type', '列印大字版')}
          </Action>
        </div>
        {m.place && (
          <Action
            light
            disabled={saved}
            onClick={() =>
              change('meeting', (v) => ({ ...v, issued: v.revision }))
            }
          >
            {saved && <Icon name="check" />}
            {s('I kept this version', '已留存此版本')}
          </Action>
        )}
      </section>
    </div>
  )
}
