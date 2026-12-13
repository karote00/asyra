import { useState } from 'react'
import { say as s, today, official } from './language'
import { inspectRoom, replace, commonCrossing, type Checks } from './checks'
import { commands, usePart, change } from './runtime'
import {
  Ref,
  Action,
  Field,
  grid,
  SectionName,
  surface,
  row,
  quiet,
  link
} from './pieces'
import { RoomPicker } from './rooms'
import { Training } from './training'

function update(patch: Partial<Checks>, next: string) {
  change('checks', (c) => ({ ...c, ...patch }), next)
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
          <RoomPicker
            records={c.rooms}
            selected={part}
            choose={(i) => {
              commands.dismiss()
              pick(i)
            }}
          />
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
            hint={s(
              'Start with one item. Where is it in relation to the door or bed?',
              '先找一件家具，寫下它和門或床的相對位置。'
            )}
            value={room.layout}
            onChange={(e) =>
              update(
                {
                  rooms: replace(
                    c.rooms,
                    part,
                    inspectRoom(room, e.target.value)
                  )
                },
                s(
                  'Check the room in person before marking it.',
                  '請實地查看，再按「確認已檢視」。'
                )
              )
            }
          />
          <p className={quiet}>
            {s(
              'Check fastening and clearance in person. The list cannot establish how furniture will move.',
              '對照消防局的居家預防說明，看家具是否固定、通道是否通暢。改動後再檢查。'
            )}
          </p>
          <div className={row + ' justify-between'}>
            <Action
              disabled={!room.layout.trim() || !!room.checked}
              onClick={() =>
                update(
                  {
                    rooms: replace(c.rooms, part, { ...room, checked: today() })
                  },
                  s(
                    'Room checked. Choose another room when ready.',
                    '已檢視這間房，可以換下一間。'
                  )
                )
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
            hint={s(
              'Use a role and a meeting spot. Skip if this does not apply.',
              '寫稱呼和碰面地點。沒有接送需求可跳過。'
            )}
            placeholder={s('A parent at the school gate', '例：爸爸在校門口接')}
            value={c.pickup}
            onChange={(e) =>
              update(
                { pickup: e.target.value },
                s('Check who else can pick up.', '接著確認備用接送人。')
              )
            }
          />
          <Field
            label={s('Authorized backup', '備用接送人')}
            hint={s(
              'Name another adult cleared for pickup. Leave blank until confirmed.',
              '填另一位已獲同意的接送人，尚未確認先留白。'
            )}
            placeholder={s('An aunt', '例：阿姨')}
            value={c.backupPerson}
            onChange={(e) =>
              update(
                { backupPerson: e.target.value },
                s(
                  'Review both names with the school.',
                  '接送安排已更新，請再和學校核對。'
                )
              )
            }
          />
          {c.pickup.trim() &&
            (!c.backupPerson || c.backupPerson.trim() === c.pickup.trim()) && (
              <p>
                {s(
                  'Ask the school how to authorize a different person for pickup.',
                  '可以問學校「臨時換人接送，要先登記什麼？」'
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
            hint={s(
              'Pick a day for one activity. Look on Today for the reminder.',
              '選一天做其中一項。當天打開「今天」就會看到提醒。'
            )}
            value={c.next}
            onChange={(e) =>
              update(
                { next: e.target.value },
                e.target.value
                  ? s(
                      'Look on Today for the reminder.',
                      '當天在「今天」查看提醒。'
                    )
                  : s('Reminder removed.', '已取消提醒。')
              )
            }
          />
          <Field
            label={s('Barrier or help needed', '延後原因或需要的協助')}
            hint={s(
              'What would help you try again? Leave blank if none.',
              '有什麼協助就能繼續？不需要可留白。'
            )}
            placeholder={s(
              'Need someone to join the walk',
              '例：等家人有空一起走訪'
            )}
            value={c.defer}
            onChange={(e) =>
              update(
                { defer: e.target.value },
                s(
                  'Pick a new practice date when ready.',
                  '可以另外選一天再練習。'
                )
              )
            }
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
