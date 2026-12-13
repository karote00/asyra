import { useState, useRef } from 'react'
import { say as s, today, official } from './language'
import { accessChange, commonCrossing, replace, type Checks } from './checks'
import { commands, usePart, change } from './runtime'
import {
  Action,
  Field,
  SectionName,
  Ref,
  row,
  grid,
  surface,
  formValues,
  quiet
} from './pieces'
import { Icon } from './icons'
import { Streets } from './streets'
const sites = [
  s('Meeting park', '集合公園'),
  s('Backup', '備用地點'),
  s('Shelter', '收容處所'),
  s('AED', 'AED'),
  s('Clinic', '診所'),
  s('Water', '供水站')
]
const positions = [
  [25, 18],
  [78, 66],
  [22, 66],
  [77, 18],
  [42, 42],
  [55, 88]
]

function Places() {
  const [index, pick] = useState(0)
  const { places } = usePart('checks')
  const markers = useRef<(HTMLButtonElement | null)[]>([])

  function choose(i: number) {
    pick(i)
    const target = document.getElementById('visit-notes')

    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <>
      <section className={surface}>
        <SectionName icon="map">
          {s('Choose a place', '選擇走訪地點')}
        </SectionName>
        <p className={quiet + ' mt-1'}>
          {s(
            'Schematic only. Positions are fictional.',
            '示意圖上的位置與方向皆為虛構。'
          )}
        </p>
        <div className="relative mt-4 h-64 overflow-hidden rounded-xl bg-[#e8eadf] sm:h-auto sm:aspect-[1.65]">
          <Streets />
          {sites.map((site, i) => (
            <button
              key={site}
              ref={(node) => {
                markers.current[i] = node
              }}
              aria-controls="visit-notes"
              aria-pressed={i === index}
              className="absolute flex min-h-11 -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-xl border border-edge bg-white px-2 text-sm font-bold text-ink shadow-sm hover:border-tide aria-pressed:border-tide aria-pressed:bg-tide aria-pressed:text-white aria-pressed:ring-2 aria-pressed:ring-white sm:px-3"
              style={{
                left: positions[i][0] + '%',
                top: positions[i][1] + '%'
              }}
              onClick={() => choose(i)}
            >
              <span className="hidden sm:inline-flex">
                <Icon name={places[i].visited ? 'check' : 'pin'} size={16} />
              </span>
              {site}
            </button>
          ))}
        </div>

        <aside className="mt-4 rounded-xl bg-amber-50 px-4 pt-3 text-sm text-amber-950">
          <h2 className="mb-1 flex items-center gap-2 font-bold">
            <Icon name="alert" size={17} />
            {s('Opening status unknown', '開設狀態未知')}
          </h2>
          <p>
            {s(
              'Check district notices. This workbook has no live feed.',
              '集合點不等於收容處所。是否開設請查政府公告。'
            )}
          </p>
          <div className={row}>
            <Ref href={official.list}>
              {s('Taipei directory', '臺北市名冊')}
            </Ref>
            <Ref href={official.status}>{s('Activation data', '開設資料')}</Ref>
          </div>
        </aside>
      </section>
      <VisitNotes
        index={index}
        choose={choose}
        back={() => markers.current[index]?.focus()}
      />
    </>
  )
}

type Place = Checks['places'][number]
interface Draft {
  source: Place
  changes: Partial<Place>
}

function VisitNotes({
  index,
  choose,
  back
}: {
  index: number
  choose: (index: number) => void
  back: () => void
}) {
  const { places } = usePart('checks')
  const m = usePart('meeting')
  const place = places[index]
  const fallback = [m.place, m.backup][index] || ''
  const [drafts, setDrafts] = useState<Partial<Record<number, Draft>>>({})
  const current = drafts[index]
  const draft = current?.changes
  // A new place revision invalidates the visit date, even for a hidden draft.
  const visited =
    current?.source === place ? current.changes.visited : undefined

  function edit(key: keyof Place, value: string) {
    const changes = { ...draft, visited, [key]: value }

    setDrafts({ ...drafts, [index]: { source: place, changes } })
  }

  return (
    <section
      id="visit-notes"
      tabIndex={-1}
      aria-labelledby="visit-label"
      className={surface + ' scroll-my-3 focus:outline-tide'}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-1">
        <div id="visit-label" aria-live="polite">
          <SectionName icon="pin">
            {sites[index]} - {s('Visit notes', '走訪紀錄')}
          </SectionName>
        </div>
        <button
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-tide"
          onClick={back}
        >
          <Icon name="map" size={16} />
          {s('Back to map', '回地圖')}
        </button>
      </div>
      <form
        key={index}
        className="space-y-3"
        onSubmit={(event) => {
          const get = formValues(event)
          const next = {
            name: get('name'),
            entry: get('entry'),
            conditions: get('conditions'),
            visited: get('visited')
          }

          commands.change((b) => {
            const checks = {
              ...b.checks,
              places: replace(b.checks.places, index, next)
            }

            return { ...b, checks }
          })
          setDrafts({ ...drafts, [index]: undefined })
        }}
      >
        <Field
          name="name"
          placeholder={s('Use a fictional name', '填寫虛構地名')}
          label={s('Place name', '地點名稱')}
          value={draft?.name ?? (place.name || fallback)}
          onChange={(e) => edit('name', e.target.value)}
          required
        />
        <Field
          name="entry"
          placeholder={s('Landmark or ramp', '地標或斜坡位置')}
          label={s('Entrance / access', '入口與通行條件')}
          value={draft?.entry ?? place.entry}
          onChange={(e) => edit('entry', e.target.value)}
        />
        <Field
          name="conditions"
          placeholder={s('Conditions to check', '還需查證的事項')}
          label={s('Hours, slopes, restrictions', '時段、坡度或限制')}
          value={draft?.conditions ?? place.conditions}
          onChange={(e) => edit('conditions', e.target.value)}
        />
        <Field
          type="date"
          name="visited"
          label={s('Last visit', '上次走訪')}
          max={today()}
          value={visited ?? place.visited}
          onChange={(e) => edit('visited', e.target.value)}
        />
        <Action type="submit">{s('Save observation', '儲存觀察紀錄')}</Action>
        {draft && (
          <p role="status" className={quiet}>
            {s(
              'Unsaved. Drafts are lost when leaving this page.',
              '草稿只在此頁保留，離開前請儲存。'
            )}
          </p>
        )}
        {!draft && place.name && (
          <p
            role="status"
            className="flex items-center gap-2 text-sm font-semibold text-tide"
          >
            <Icon name="check" size={16} />
            {place.name} - {place.visited || s('Visit pending', '待走訪')}
          </p>
        )}
      </form>
      <details className="mt-4">
        <summary>{s('All places', '所有地點清單')}</summary>
        <ul>
          {sites.map((name, i) => (
            <li key={name}>
              <button
                className="py-2 text-left underline"
                onClick={() => choose(i)}
              >
                {name} - {places[i].name || s('Unknown', '待確認')}{' '}
                {places[i].entry}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

export function Neighborhood() {
  const c = usePart('checks'),
    m = usePart('meeting')
  const shared = commonCrossing(c.paths)

  return (
    <>
      <h1 className="sr-only">{s('Walk the neighborhood', '生活圈走訪')}</h1>
      <div className={grid}>
        <Places />
        <section className={surface + ' space-y-4'}>
          <SectionName icon="map">
            {s('If the bridge closes', '兩條路都得過同一座橋嗎？')}
          </SectionName>
          <p className={quiet}>
            {s(
              'Enter crossings separated by commas. Compare them during a walk.',
              '用逗號分隔橋名或路口，看看兩條路線在哪裡重疊。'
            )}
          </p>
          {['a', 'b'].map((id, i) => (
            <Field
              key={id}
              label={
                i
                  ? s('Backup crossings', '備用路線經過')
                  : s('Primary crossings', '主要路線經過')
              }
              value={c.paths[i]}
              onChange={(e) => {
                const value = e.target.value

                change('checks', (v) => ({
                  ...v,
                  paths: replace(v.paths, i, value)
                }))
              }}
            />
          ))}
          <p role="status" className="rounded-xl bg-sea p-3">
            {shared.length
              ? s('Shared crossing - ', '共同經過 - ') + shared.join(', ')
              : s(
                  'Independence unconfirmed. Check both routes.',
                  '仍需走訪確認，清單無法證明兩條路線彼此獨立。'
                )}
          </p>
          <Ref href={official.visit}>
            {s('Walkthrough guidance', '消防局戶外勘查指引')}
          </Ref>
        </section>
        <section className={surface + ' space-y-4'}>
          <SectionName icon="people">
            {s('If the elevator stops', '電梯停用時，誰需要協助？')}
          </SectionName>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={m.stepFree}
              onChange={(event) => {
                const value = event.target.checked

                commands.change((b) => accessChange(b, value, today()))
              }}
            />
            {s('Step-free access needed', '需要無階梯通行')}
          </label>
          {m.stepFree && !c.assistance && (
            <p>
              {s(
                'Review entrances and assistance with the person involved.',
                '與當事人確認入口及協助安排。'
              )}
            </p>
          )}
          <Field
            label={s('Assistance arrangement', '協助安排')}
            value={c.assistance}
            onChange={(e) => {
              const assistance = e.target.value

              change('checks', (v) => ({ ...v, assistance }))
            }}
          />
        </section>
      </div>
    </>
  )
}
