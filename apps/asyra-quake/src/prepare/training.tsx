import { useState } from 'react'
import { say as s, today, official } from './language'
import { replace } from './checks'
import { commands, usePart, change } from './runtime'
import {
  Ref,
  Field,
  SectionName,
  segments,
  segment,
  surface,
  row,
  quiet
} from './pieces'

const equipment = [
  {
    name: s('Go bag', '避難包'),
    found: s('Where is the bag kept?', '避難包放在哪裡？'),
    access: s('Can everyone reach the bag?', '家人都拿得到這個包嗎？'),
    lesson: s('Packing checklist', '避難包物品清單'),
    practice: s('Packing workshop', '打包練習'),
    provider: s('Community center', '例：社區活動中心')
  },
  {
    name: 'AED',
    found: s(
      'Which floor and landmark identify the AED?',
      'AED 在哪一層？旁邊有什麼地標？'
    ),
    access: s(
      'Can you reach it after the building closes?',
      '閉館後還能走到放置處嗎？'
    ),
    lesson: s('AED learning material', 'AED 教材'),
    practice: s('Instructor-led AED session', 'AED 操作實習'),
    provider: s('First aid course organizer', '例：急救課程主辦單位')
  },
  {
    name: s('Extinguisher', '滅火器'),
    found: s(
      'Which part of the hallway has the extinguisher?',
      '滅火器在走廊的哪個位置？'
    ),
    access: s('Is there anything in the way?', '前方有沒有堆放物品？'),
    lesson: s('Fire safety material', '消防安全教材'),
    practice: s('Fire drill with an instructor', '消防演練'),
    provider: s('Fire drill organizer', '例：消防演練主辦單位')
  },
  {
    name: s('Light', '照明設備'),
    found: s(
      'Where is the light you would look for in a blackout?',
      '停電時要找的手電筒放在哪裡？'
    ),
    access: s('Can you reach it from the bed?', '從床邊容易拿到嗎？'),
    lesson: s('Emergency lighting guide', '備用照明說明'),
    practice: s('Blackout drill', '停電演練'),
    provider: s('Community drill organizer', '例：社區演練主辦單位')
  }
]
const marks = [
  ['found', s('Located', '找到位置')],
  ['access', s('Access checked', '已確認可取得')],
  ['lesson', s('Lesson read', '已閱讀教材')],
  ['practice', s('Supervised practice', '已參加實作課')]
] as const

export function Training() {
  const [index, pick] = useState(0)
  const item = usePart('checks').kit[index]
  const selected = equipment[index]
  const done = marks.filter(([key]) => item[key]).length
  const next = marks.find(([key]) => !item[key])?.[0]

  const edit = (patch: Partial<typeof item>) =>
    change(
      'checks',
      (c) => ({
        ...c,
        kit: replace(c.kit, index, { ...c.kit[index], ...patch })
      }),
      s(
        selected.name + ' record updated. Check only what you have done.',
        selected.name + '紀錄已更新，只勾選做過的項目。'
      )
    )

  return (
    <section className={surface + ' space-y-4 lg:row-span-2'}>
      <SectionName icon="bag">
        {s('Equipment practice', '設備與訓練')}
      </SectionName>
      <div className={segments + ' grid grid-cols-2 sm:flex'}>
        {equipment.map(({ name }, i) => (
          <button
            className={segment}
            aria-controls="equipment-checks"
            aria-pressed={index === i}
            key={name}
            onClick={() => {
              commands.dismiss()
              pick(i)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <fieldset id="equipment-checks" className="min-w-0 space-y-3">
        <legend className="w-full">
          <span
            className="flex items-center justify-between gap-2 rounded-xl bg-sea px-3.5 py-3 text-tide"
            role="status"
          >
            <strong>
              {s(selected.name + ' checks', selected.name + '檢查')}
            </strong>
            <span aria-hidden="true" className="text-sm tabular-nums">
              {done} / {marks.length}
            </span>
          </span>
        </legend>
        <p className={quiet}>
          {!item.found &&
            s(
              'Find the ' +
                selected.name +
                ' first. Tick only completed items.',
              '先找出 ' + selected.name + ' 的位置，做過的項目再勾選。'
            )}
          {next === 'access' &&
            s(
              'Check whether you can reach it when needed.',
              '確認需要時能不能拿到。'
            )}
          {next === 'lesson' &&
            s(
              'Read the material before checking it off.',
              '看過這項設備的教材再勾選。'
            )}
          {next === 'practice' &&
            s('Check only after attending the class.', '參加過實作課再勾選。')}
          {!next &&
            s(
              'Check the course details below if you have a certificate.',
              '有課程證明可以補上主辦單位和期限。'
            )}
        </p>
        <div className="divide-y divide-edge">
          {marks.map(([key, text]) => (
            <div
              key={key}
              className="relative flex min-h-14 items-center gap-3 py-2"
            >
              <input
                className="relative z-10"
                id={'check-' + key}
                aria-describedby={'prompt-' + key}
                type="checkbox"
                checked={!!item[key]}
                onChange={(e) =>
                  edit({ [key]: e.target.checked ? today() : '' })
                }
              />
              <div className="flex-1">
                <label
                  className="cursor-pointer text-[0.9375rem] font-semibold after:absolute after:inset-0"
                  htmlFor={'check-' + key}
                >
                  {text}
                </label>
                <p id={'prompt-' + key} className={quiet}>
                  {selected[key]}
                </p>
              </div>
              {item[key] && (
                <span className={quiet + ' tabular-nums'}>{item[key]}</span>
              )}
            </div>
          ))}
        </div>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <Field
            label={s('Training provider (optional)', '訓練單位（選填）')}
            hint={s(
              'Use the organizer on your certificate.',
              '看證明上的主辦單位。'
            )}
            placeholder={selected.provider}
            value={item.issuer}
            onChange={(e) => edit({ issuer: e.target.value })}
          />
          <Field
            label={s('Credential expiry (optional)', '證明有效期限（選填）')}
            type="date"
            hint={s('No expiry listed? Leave blank.', '沒寫到期日就留白。')}
            value={item.expiry}
            onChange={(e) => edit({ expiry: e.target.value })}
          />
        </div>
      </fieldset>
      <p className={quiet}>
        {item.expiry && item.expiry < today()
          ? s('Expired - review needed', '已逾期，請複查')
          : s('Self-reported, unverified.', '個人紀錄，未經查驗。')}
      </p>
      <div className={row}>
        <Ref href={official.family}>
          {s('NFA disaster resources', '消防署全民防災 e 點通')}
        </Ref>
        <Ref href={official.class}>{s('Book an exercise', '預約防災體驗')}</Ref>
      </div>
    </section>
  )
}
