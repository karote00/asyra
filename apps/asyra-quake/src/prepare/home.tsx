import { useState } from 'react'
import { say as s, today, official } from './language'
import { inspectRoom, replace, commonCrossing, type Checks } from './checks'
import { usePart, change } from './runtime'
import {
  Ref,
  Action,
  Field,
  Title,
  grid,
  heading,
  surface,
  row,
  quiet,
  link
} from './pieces'
const rooms = [
  s('Bedroom', '臥室'),
  s('Living room', '客廳'),
  s('Kitchen', '廚房')
]
const items = [
  s('Go bag', '避難包'),
  'AED',
  s('Extinguisher', '滅火器'),
  s('Light', '照明設備')
]
const marks = [
  ['found', s('Located', '找到位置')],
  ['access', s('Access checked', '已確認可取得')],
  ['lesson', s('Lesson read', '已閱讀教材')],
  ['practice', s('Supervised practice', '已參加實作課')]
] as const

function Training() {
  const [index, pick] = useState(0)
  const item = usePart('checks').kit[index]

  const edit = (patch: Partial<typeof item>) =>
    change('checks', (c) => ({
      ...c,
      kit: replace(c.kit, index, { ...c.kit[index], ...patch })
    }))

  return (
    <section className={surface + ' space-y-4'}>
      <h2 className={heading}>{s('Equipment practice', '設備與學習紀錄')}</h2>
      <div className={row}>
        {items.map((name, i) => (
          <button
            className="rounded-lg bg-paper px-3 py-2 aria-pressed:bg-tide aria-pressed:text-white"
            aria-pressed={index === i}
            key={name}
            onClick={() => pick(i)}
          >
            {name}
          </button>
        ))}
      </div>
      {marks.map(([key, text]) => (
        <label className="flex min-h-10 items-center gap-3" key={key}>
          <input
            type="checkbox"
            checked={!!item[key]}
            onChange={(e) => edit({ [key]: e.target.checked ? today() : '' })}
          />
          {text}
          <span className={quiet}>{item[key]}</span>
        </label>
      ))}
      <Field
        label={s('Training provider (optional)', '訓練單位（選填）')}
        value={item.issuer}
        onChange={(e) => edit({ issuer: e.target.value })}
      />
      <Field
        label={s('Credential expiry (optional)', '證明有效期限（選填）')}
        type="date"
        value={item.expiry}
        onChange={(e) => edit({ expiry: e.target.value })}
      />
      <p className={quiet}>
        {item.expiry && item.expiry < today()
          ? s('Expired - review needed', '已逾期，請複查')
          : s('Self-reported, unverified.', '個人紀錄，未經查驗。')}
      </p>
      <div className={row}>
        <Ref href={official.family}>
          {s('Official resources', '消防署教材')}
        </Ref>
        <Ref href={official.class}>{s('Book an exercise', '預約防災體驗')}</Ref>
      </div>
    </section>
  )
}

function update(patch: Partial<Checks>) {
  change('checks', (c) => ({ ...c, ...patch }))
}

export function Home() {
  const [part, pick] = useState(0)
  const c = usePart('checks')
  const room = c.rooms[part]

  return (
    <>
      <Title title={s('My home', '我的家')}>
        {s(
          'Check one room, then try a short exercise. A layout change reopens just that room.',
          '從一個房間開始。更改擺設時，僅重新確認受影響的房間。'
        )}
      </Title>
      <div className={grid}>
        <div className="space-y-5">
          <section className={surface + ' space-y-4'}>
            <h2 className={heading}>{s('Room review', '居家檢視')}</h2>
            <div className={row}>
              {rooms.map((name, i) => (
                <button
                  className="rounded-lg bg-paper px-4 py-2 aria-pressed:bg-tide aria-pressed:text-white"
                  aria-pressed={part === i}
                  onClick={() => pick(i)}
                  key={name}
                >
                  {name}
                </button>
              ))}
            </div>
            <Field
              label={s(
                'Furniture near a bed, window or door',
                '床邊、窗邊或門口的家具'
              )}
              value={room.layout}
              onChange={(e) =>
                update({
                  rooms: replace(
                    c.rooms,
                    part,
                    inspectRoom(room, e.target.value)
                  )
                })
              }
            />
            <p>
              {s(
                'Check fastening and clearance in person. The list cannot establish how furniture will move.',
                '請實際確認固定狀況與通道空間。清單無法推估家具會如何移動。'
              )}
            </p>
            <Action
              disabled={!room.layout.trim() || !!room.checked}
              onClick={() =>
                update({
                  rooms: replace(c.rooms, part, { ...room, checked: today() })
                })
              }
            >
              {room.checked || s('I checked this room', '已檢視此房間')}
            </Action>
            <div>
              <Ref href={official.rooms}>
                {s('Furniture checklist', '消防局居家預防')}
              </Ref>
            </div>
          </section>
          <section className={surface + ' space-y-4'}>
            <h2 className={heading}>
              {s('School and work', '上課與上班期間')}
            </h2>
            <Field
              label={s('Pickup plan', '接送安排')}
              value={c.pickup}
              onChange={(e) => update({ pickup: e.target.value })}
            />
            <Field
              label={s('Authorized backup', '備用接送人')}
              value={c.backupPerson}
              onChange={(e) => update({ backupPerson: e.target.value })}
            />
            {(!c.backupPerson || c.backupPerson.trim() === c.pickup.trim()) && (
              <p>
                {s(
                  'Check current procedures with the school and confirm a different backup.',
                  '請向學校確認現行程序及不同的備用接送人。'
                )}
              </p>
            )}
          </section>
        </div>
        <div className="space-y-5">
          <Training />
          <section className={surface + ' space-y-4'}>
            <h2 className={heading}>{s('A little each week', '每週練習')}</h2>
            <ol className="list-decimal pl-6">
              <li>{s('Inspect one room', '檢視一個房間')}</li>
              <li>{s('Visit both entrances', '實際走訪兩處入口')}</li>
              <li>
                {s('Locate an AED and choose a class', '確認 AED 位置並選課')}
              </li>
              <li>{s('Practice without a phone', '練習斷網聯繫')}</li>
            </ol>
            <Field
              label={s(
                'Remind me on Today (optional)',
                '在「今天」提醒我（選填）'
              )}
              type="date"
              value={c.next}
              onChange={(e) => update({ next: e.target.value })}
            />
            <Field
              label={s('Barrier or help needed', '延後原因或需要的協助')}
              value={c.defer}
              onChange={(e) => update({ defer: e.target.value })}
            />
          </section>
        </div>
      </div>
    </>
  )
}

export function Reminders() {
  const c = usePart('checks'),
    m = usePart('meeting')
  const prompts = [
    [
      m.stepFree && !c.assistance,
      'neighborhood',
      s(
        'Recheck entrances and arrange assistance.',
        '通行需求已改變，請重新確認入口和協助安排。'
      )
    ],
    [
      commonCrossing(c.paths).length > 0,
      'neighborhood',
      s('Both paths share a crossing.', '兩條路線有共用路段。')
    ],
    [
      c.next && c.next <= today(),
      'home',
      s('Practice reminder is due.', '今天有排定的居家練習。')
    ],
    [
      m.place && !m.contact,
      'household',
      s('Agree on a backup contact method.', '約定備用聯絡方式。')
    ],
    [
      m.due && m.due <= today() && !m.practiced,
      'household',
      s('Meeting drill due.', '集合演練待確認。')
    ]
  ] as const
  const prompt = prompts.find(([active]) => active)

  if (!prompt) {
    return null
  }

  return (
    <a
      className={link + ' mb-4 w-full rounded-xl bg-amber-100 px-4'}
      href={'#' + prompt[1]}
    >
      {prompt[2]}
    </a>
  )
}
