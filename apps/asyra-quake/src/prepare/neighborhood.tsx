import { useState } from 'react'
import { say as s, today, official } from './language'
import { accessChange, commonCrossing, replace } from './checks'
import { commands, usePart, change } from './runtime'
import {
  Action,
  Field,
  Title,
  Ref,
  row,
  grid,
  surface,
  formValues,
  quiet,
  heading
} from './pieces'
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
  [50, 42],
  [50, 88]
]

function Places() {
  const [index, pick] = useState(0)
  const { places } = usePart('checks')
  const m = usePart('meeting')
  const place = places[index]
  const fallback = [m.place, m.backup][index] || ''

  return (
    <section className={surface}>
      <h2 className={heading}>{s('Illustrated neighborhood', '街區示意圖')}</h2>
      <p className={quiet}>
        {s(
          'Practice layout only. Positions never represent actual addresses.',
          '練習用固定配置，標記不代表實際地址或所在方位。'
        )}
      </p>
      <div className="relative my-4 h-68 sm:h-auto sm:aspect-[1.45] overflow-hidden rounded-xl bg-[#dceddf]">
        <svg
          viewBox="0 0 400 270"
          aria-hidden="true"
          className="absolute inset-0 size-full"
          preserveAspectRatio="none"
        >
          <path
            d="M208 -20Q180 82 238 144T223 300"
            stroke="#9bd3df"
            strokeWidth="56"
            fill="none"
          />
          <path
            d="M0 113 400 173M170 0 116 270M255 0 342 288M16 0l56 290M0 201l400 40M47 9l340 71"
            stroke="white"
            strokeWidth="13"
          />
          <path d="m45 24 111 19-19 76-78-10Z" fill="#add598" />
          {[
            [56, 44],
            [65, 68],
            [265, 16],
            [31, 136],
            [123, 168],
            [324, 124],
            [305, 77],
            [345, 216],
            [169, 240]
          ].map(([x, y]) => (
            <g key={x}>
              <rect x={x} y={y} width={27} height={14} rx="3" fill="#95b9ac" />
              <rect
                x={x}
                y={y - 4}
                width="27"
                height="14"
                rx="3"
                fill="#fffce9"
              />
            </g>
          ))}
        </svg>
        {sites.map((site, i) => (
          <button
            key={site}
            aria-pressed={i === index}
            className="absolute min-h-10 whitespace-nowrap -translate-x-1/2 -translate-y-1/2 rounded-xl border border-tide bg-white px-2 text-sm font-bold text-tide aria-pressed:bg-tide aria-pressed:text-white"
            style={{ left: positions[i][0] + '%', top: positions[i][1] + '%' }}
            onClick={() => pick(i)}
          >
            {site}
          </button>
        ))}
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
        }}
      >
        <Field
          name="name"
          label={s('Place name', '地點名稱')}
          defaultValue={place.name || fallback}
          required
        />
        <Field
          name="entry"
          label={s('Entrance / access', '入口與通行條件')}
          defaultValue={place.entry}
        />
        <Field
          name="conditions"
          label={s('Hours, slopes, restrictions', '時段、坡度或限制')}
          defaultValue={place.conditions}
        />
        <Field
          type="date"
          key={String(m.stepFree)}
          name="visited"
          label={s('Last visit', '上次走訪')}
          max={today()}
          defaultValue={place.visited}
        />
        <Action type="submit">{s('Save observation', '儲存觀察紀錄')}</Action>
        {place.name && (
          <p role="status">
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
                onClick={() => pick(i)}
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
      <Title title={s('Walk the neighborhood', '走一趟生活圈')}>
        {s(
          'Our meeting point, a designated shelter and a confirmed opening are three separate facts.',
          '家人約定的集合點、政府列冊的收容處所、災時實際開設狀態，需要分別確認。'
        )}
      </Title>
      <div className={grid}>
        <Places />
        <div className="space-y-5">
          <aside className="rounded-2xl bg-amber-100 p-5">
            <h2 className={heading}>
              {s('Opening status unknown', '開設狀態未知')}
            </h2>
            <p>
              {s(
                'Check district notices. This workbook has no live feed.',
                '請向區公所查證，練習簿未連接即時公告。'
              )}
            </p>
            <div className={row}>
              <Ref href={official.list}>
                {s('Taipei directory', '臺北市名冊')}
              </Ref>
              <Ref href={official.status}>
                {s('Activation data', '開設資料')}
              </Ref>
            </div>
          </aside>
          <section className={surface + ' space-y-4'}>
            <h2 className={heading}>
              {s('If the bridge closes', '如果橋梁中斷')}
            </h2>
            <p className={quiet}>
              {s(
                'Enter crossings separated by commas. Compare them during a walk.',
                '用逗號分隔經過的橋、路口。練習時走訪確認。'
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
                ? s('Shared crossing - ', '共用路段 - ') + shared.join(', ')
                : s(
                    'Independence unconfirmed. Check both routes.',
                    '無法確認兩條路線獨立，請實地比較。'
                  )}
            </p>
            <Ref href={official.visit}>
              {s('Walkthrough guidance', '消防局戶外勘查指引')}
            </Ref>
          </section>
          <section className={surface + ' space-y-4'}>
            <h2 className={heading}>
              {s('If the elevator stops', '如果電梯停用')}
            </h2>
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
      </div>
    </>
  )
}
