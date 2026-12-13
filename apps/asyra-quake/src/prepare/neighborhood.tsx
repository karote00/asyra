import { DraftStatus } from './edit-status'
import { useState, useRef } from 'react'
import { say as s, today, official } from './language'
import { accessChange, commonCrossing, replace, type Checks } from './checks'
import { commands, usePart, change } from './runtime'
import {
  Action,
  Field,
  Guide,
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
import { sites } from './visit-places'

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
    commands.dismiss()
    pick(i)
    const target = document.getElementById('visit-notes')

    const field = target?.querySelector('input')

    if (
      target &&
      field &&
      target.getBoundingClientRect().top >= 0 &&
      field.getBoundingClientRect().bottom > window.innerHeight
    ) {
      target.focus({ preventScroll: true })
      field.scrollIntoView({ block: 'nearest' })
    }
  }

  return (
    <>
      <section className={surface}>
        <SectionName icon="map">
          {s('Choose a place', '選擇走訪地點')}
        </SectionName>
        <p className={quiet + ' mt-1'}>
          {s(
            'Tap one place to start. This map is fictional.',
            '先點一個地點記錄。圖上位置和方向都是虛構的。'
          )}
        </p>
        <div className="relative mt-4 h-64 overflow-hidden rounded-xl bg-[#e8eadf] sm:h-auto sm:aspect-[1.65]">
          <Streets />
          {sites.map(({ label: site }, i) => (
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
              'A listing does not confirm opening. Check the latest local notice.',
              '列在名冊上不代表已開設，請查當地政府最新公告。'
            )}
          </p>
          <div className={row}>
            <Ref href={official.list}>
              {s('Taipei directory', '臺北市名冊')}
            </Ref>
            <Ref href={official.status}>
              {s('Opening data (XML)', '開設資料（XML）')}
            </Ref>
          </div>
        </aside>
        <div className="mt-3">
          <Guide
            title={s(
              'How can I find a nearby shelter?',
              '去哪裡查附近的收容處所？'
            )}
            steps={[
              s(
                'Start with your local directory. In Taipei, open the directory link above and look for the ODS spreadsheet near the bottom.',
                '先找所在縣市的名冊。以臺北市為例，點上方「臺北市名冊」，在頁面下方找到 ODS 試算表。'
              ),
              s(
                'Search the sheet for your district or a familiar school. If the file will not open, ask your district office for the nearest listed sites.',
                '在表格搜尋行政區或熟悉的校名。檔案打不開，可以問區公所「我們這一帶有哪些列冊的收容處所？」'
              ),
              s(
                'Tap Shelter here. Use a practice name and note which entrance to check. Leave the date blank until you visit.',
                '回來點圖上的「收容處所」。先用化名記一處，寫下想確認的入口，走訪後再補日期。'
              )
            ]}
          />
        </div>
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
  const site = sites[index]
  const fallback = [m.place, m.backup][index] || ''
  const [drafts, setDrafts] = useState<Partial<Record<number, Draft>>>({})
  const current = drafts[index]
  const draft = current?.changes
  // A new place revision invalidates the visit date, even for a hidden draft.
  const visited =
    current?.source === place ? current.changes.visited : undefined

  function edit(key: keyof Place, value: string) {
    const changes = { ...draft, visited, [key]: value }

    commands.draft(
      'visit',
      s(
        'Choose Save observation before leaving.',
        '離開前請按「儲存觀察紀錄」。'
      )
    )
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
            {site.label} - {s('Visit notes', '走訪紀錄')}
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

          commands.change(
            (b) => {
              const checks = {
                ...b.checks,
                places: replace(b.checks.places, index, next)
              }

              return { ...b, checks }
            },
            next.visited
              ? s(
                  'Visit recorded. Pick another place.',
                  '走訪已記錄，可以選下一處。'
                )
              : s('Add the date after your visit.', '親自走過後再補日期。')
          )
          setDrafts({ ...drafts, [index]: undefined })
        }}
      >
        <Field
          name="name"
          placeholder={site.sample}
          hint={site.hint}
          label={s('Place name', '地點名稱')}
          value={draft?.name ?? (place.name || fallback)}
          onChange={(e) => edit('name', e.target.value)}
          required
        />
        <Field
          name="entry"
          placeholder={site.entry}
          hint={s(
            'Which door? What do you see beside it? Note any steps.',
            '寫下哪個門、旁邊有什麼、有沒有階梯。'
          )}
          label={s('Entrance / access', '入口與通行條件')}
          value={draft?.entry ?? place.entry}
          onChange={(e) => edit('entry', e.target.value)}
        />
        <Field
          name="conditions"
          placeholder={site.question}
          hint={s(
            'If unsure, write a question for your next visit.',
            '不確定就寫成問題，下次走訪再確認。'
          )}
          label={s('Hours, slopes, restrictions', '時段、坡度或限制')}
          value={draft?.conditions ?? place.conditions}
          onChange={(e) => edit('conditions', e.target.value)}
        />
        <Field
          type="date"
          name="visited"
          hint={s(
            'Use the day you went in person. Leave blank until then.',
            '還沒親自走過就留白，只存地名也可以。'
          )}
          label={s('Last visit', '上次走訪')}
          max={today()}
          value={visited ?? place.visited}
          onChange={(e) => edit('visited', e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Action type="submit">{s('Save observation', '儲存觀察紀錄')}</Action>
          <DraftStatus target={'visit'} pending={!!draft} />
        </div>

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
          {sites.map(({ label: name }, i) => (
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
              '一條路寫一列，用逗號分開。相同路口要用同一個名字。'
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
              placeholder={
                i
                  ? s('Market, River Bridge', '市場、晴川橋')
                  : s('Park crossing, River Bridge', '公園路口、晴川橋')
              }
              hint={
                i
                  ? s(
                      'Try another route. Does it still cross that bridge?',
                      '換一條路走，還會經過同一座橋嗎？'
                    )
                  : s(
                      'List the bridges and junctions on your usual walk.',
                      '照平常走的順序寫出橋名和路口。'
                    )
              }
              value={c.paths[i]}
              onChange={(e) => {
                const value = e.target.value

                change(
                  'checks',
                  (v) => ({
                    ...v,
                    paths: replace(v.paths, i, value)
                  }),
                  s(
                    'Check shared crossings below.',
                    '看下方比對結果，再實際走一次。'
                  )
                )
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
              aria-describedby="access-effect"
              checked={m.stepFree}
              onChange={(event) => {
                const value = event.target.checked

                commands.change(
                  (b) => accessChange(b, value, today()),
                  s(
                    'Recheck the entrances and assistance.',
                    '請重新確認入口和協助安排。'
                  )
                )
              }}
            />
            {s('Step-free access needed', '需要無階梯通行')}
          </label>
          <p id="access-effect" className={quiet}>
            {s(
              'Ask the person first. Changing this clears visit dates and assistance for another check.',
              '先問當事人是否需要。變更勾選會清除走訪日期和協助安排，方便重新確認。'
            )}
          </p>
          <Field
            label={s('Assistance arrangement', '協助安排')}
            placeholder={s(
              'A relative will check the side entrance',
              '例：家人陪同確認側門斜坡'
            )}
            hint={s(
              'Who will help and how? Leave out names and diagnoses.',
              '寫誰能幫忙、要做什麼。不填姓名或病名。'
            )}
            value={c.assistance}
            onChange={(e) => {
              const assistance = e.target.value

              change(
                'checks',
                (v) => ({ ...v, assistance }),
                s(
                  'Confirm the plan with the person involved.',
                  '和當事人確認協助安排。'
                )
              )
            }}
          />
        </section>
      </div>
    </>
  )
}
