import { useState } from 'react'
import { say as s, today, official } from './language'
import { inspectRoom, replace, commonCrossing, type Checks } from './checks'
import { usePart, change } from './runtime'
import {
  Ref,
  Action,
  Field,
  grid,
  SectionName,
  segments,
  segment,
  surface,
  row,
  quiet,
  link
} from './pieces'
import { RoomPicker } from './rooms'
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
    <section className={surface + ' space-y-4 lg:row-span-2'}>
      <SectionName icon="bag">
        {s('Equipment practice', '設備與訓練')}
      </SectionName>
      <div className={segments + ' grid grid-cols-2 sm:flex'}>
        {items.map((name, i) => (
          <button
            className={segment}
            aria-pressed={index === i}
            key={name}
            onClick={() => pick(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="divide-y divide-edge">
        {marks.map(([key, text]) => (
          <label
            className="flex min-h-12 items-center gap-3 text-[0.9375rem]"
            key={key}
          >
            <input
              type="checkbox"
              checked={!!item[key]}
              onChange={(e) => edit({ [key]: e.target.checked ? today() : '' })}
            />
            {text}
            <span className={quiet + ' ms-auto tabular-nums'}>{item[key]}</span>
          </label>
        ))}
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-2">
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
      </div>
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
      <h1 className="sr-only">{s('Home checks', '居家防災')}</h1>
      <div className={grid + ' lg:grid-rows-[auto_auto_1fr]'}>
        <section className={surface + ' space-y-4'}>
          <SectionName icon="house">{s('Room review', '檢查房間')}</SectionName>
          <RoomPicker records={c.rooms} selected={part} choose={pick} />
          <Field
            label={s(
              'Furniture near a bed, window or door',
              '床邊、窗邊或門口的家具'
            )}
            placeholder={
              [
                s('Example: a shelf by the door', '例如門邊有高櫃'),
                s('Example: a bookcase by the window', '例如窗邊有書櫃'),
                s('Example: a rack by the doorway', '例如門口有置物架')
              ][part]
            }
            value={room.layout}
            onChange={(e) =>
              update({
                rooms: replace(c.rooms, part, inspectRoom(room, e.target.value))
              })
            }
          />
          <p className={quiet}>
            {s(
              'Check fastening and clearance in person. The list cannot establish how furniture will move.',
              '實地確認固定狀況與通道。改動擺設後請再檢查。'
            )}
          </p>
          <div className={row + ' justify-between'}>
            <Action
              disabled={!room.layout.trim() || !!room.checked}
              onClick={() =>
                update({
                  rooms: replace(c.rooms, part, { ...room, checked: today() })
                })
              }
            >
              {room.checked
                ? s('Checked - ', '已檢視 - ') + room.checked
                : s('I checked this room', '確認已檢視')}
            </Action>
            <Ref href={official.rooms}>
              {s('Furniture checklist', '消防局居家預防')}
            </Ref>
          </div>
        </section>
        <Training />
        <section className={surface + ' space-y-4 lg:row-span-2'}>
          <SectionName icon="people">
            {s('School and work', '接送安排')}
          </SectionName>
          <Field
            label={s('Pickup plan', '平時由誰接送？')}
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

        <section className={surface + ' space-y-4'}>
          <SectionName icon="calendar">
            {s('A little each week', '每週練習')}
          </SectionName>
          <ol className="grid gap-y-1 rounded-lg bg-paper py-3 pl-8 text-sm list-decimal marker:font-bold marker:text-tide">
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
