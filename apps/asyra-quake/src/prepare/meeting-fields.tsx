import { useState } from 'react'
import type { Answer } from './agreement'
import { say as s } from './language'
import { Action, Field } from './pieces'
import { Icon } from './icons'

const example = {
  place: s('River Park', '晴川公園'),
  entrance: s('Clock by the library gate', '圖書館側門旁的時鐘'),
  backup: s('River Library main door', '晴川圖書館正門')
}

export function AnswerFields({ solo }: { solo: boolean }) {
  const [place, setPlace] = useState('')
  const [entrance, setEntrance] = useState('')

  return (
    <>
      <Field
        name="place"
        label={s('Place', '集合地點')}
        placeholder={
          solo ? example.place : s('Park or square', '公園或廣場的名稱')
        }
        hint={s(
          'Use a familiar place with a fictional name. Skip the address.',
          '地名可以自己取，練習時不用寫地址。'
        )}
        value={place}
        onChange={(e) => setPlace(e.target.value)}
        required
      />
      <Field
        name="entrance"
        label={s('Entrance or landmark', '入口或地標')}
        placeholder={
          solo
            ? example.entrance
            : s('Which gate? What is beside it?', '哪一個門？旁邊有什麼？')
        }
        hint={s(
          'What could both of you see from that exact spot?',
          '站在這裡，兩人都看得見什麼？'
        )}
        value={entrance}
        onChange={(e) => setEntrance(e.target.value)}
        required
      />
      {solo && !place && !entrance && (
        <Action
          light
          onClick={() => {
            setPlace(example.place)
            setEntrance(example.entrance)
          }}
        >
          <Icon name="book" size={17} />
          {s('Try River Park', '用晴川公園試填')}
        </Action>
      )}
    </>
  )
}

export function BackupField({
  initial,
  suggest
}: {
  initial: string
  suggest: boolean
}) {
  const [backup, setBackup] = useState(initial)

  return (
    <div className="space-y-2">
      <Field
        label={s('Backup place', '備用地點')}
        name="backup"
        value={backup}
        onChange={(e) => setBackup(e.target.value)}
        placeholder={s(
          'For example, River Library main door',
          '例：晴川圖書館正門'
        )}
        hint={s(
          'If you cannot meet there, which other place and entrance will you use?',
          '原地點去不了，改在哪個地方的哪個門碰面？'
        )}
        required
      />
      {suggest && !backup && (
        <Action light onClick={() => setBackup(example.backup)}>
          <Icon name="book" size={17} />
          {s('Try the library', '用圖書館試填')}
        </Action>
      )}
    </div>
  )
}

export function AgreedEntrance({
  first,
  alternative
}: {
  first: Answer
  alternative?: Answer
}) {
  const [choice, select] = useState(first)

  return (
    <>
      {alternative && (
        <fieldset>
          <legend className="mb-2 text-sm text-faint">
            {s(
              'Pick an answer or edit the fields below.',
              '選一個答案，或直接修改下方欄位。'
            )}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[first, alternative].map((answer, i) => {
              const selected =
                choice.place === answer.place &&
                choice.entrance === answer.entrance

              return (
                <button
                  type="button"
                  key={i}
                  aria-pressed={selected}
                  onClick={() => select(answer)}
                  className="flex min-h-14 items-center gap-2 rounded-xl border border-edge p-3 text-left text-sm hover:border-tide aria-pressed:border-tide aria-pressed:bg-sea"
                >
                  <span
                    className={
                      'grid size-7 shrink-0 place-items-center rounded-full font-bold ' +
                      (i ? 'bg-sun text-ink' : 'bg-tide text-white')
                    }
                  >
                    {i ? 'B' : 'A'}
                  </span>
                  <span className="flex-1">
                    {answer.place}
                    <strong className="block text-base">
                      {answer.entrance}
                    </strong>
                  </span>
                  {selected && <Icon name="check" />}
                </button>
              )
            })}
          </div>
        </fieldset>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={s('Agreed place', '約定地點')}
          hint={s('Check the final place name.', '核對最後選定的地名。')}
          name="place"
          value={choice.place}
          onChange={(e) => select({ ...choice, place: e.target.value })}
          required
        />
        <Field
          label={s('Agreed entrance', '約定入口')}
          hint={s('Name one gate or landmark.', '寫清楚是哪個門、旁邊有什麼。')}
          name="entrance"
          value={choice.entrance}
          onChange={(e) => select({ ...choice, entrance: e.target.value })}
          required
        />
      </div>
    </>
  )
}
