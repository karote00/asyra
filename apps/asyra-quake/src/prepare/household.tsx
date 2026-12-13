import { useState } from 'react'
import {
  agree,
  check,
  match,
  obsolete,
  practice,
  revisit,
  type Answer
} from './agreement'
import { say as s, today } from './language'
import { change, usePart } from './runtime'
import {
  Action,
  Field,
  Title,
  formValues,
  grid,
  row,
  heading,
  quiet,
  surface
} from './pieces'
import { Park } from './park'

function Compare() {
  const m = usePart('meeting')
  const [phase, set] = useState('start')
  const [a, first] = useState<Answer>({ place: '', entrance: '' })
  const [b, second] = useState<Answer>()
  const [issue, warn] = useState('')

  function restart() {
    first({ place: '', entrance: '' })
    second(undefined)
    set('start')
    warn('')
  }

  if (phase === 'start') {
    return (
      <div className="space-y-4">
        <h2 className={heading}>
          {s('Compare your answers', '分開回答，再對一對')}
        </h2>
        <p>
          {s(
            'Take turns on one device. The second person will not see the first answer. You can also practice alone.',
            '輪流使用這台裝置。第二位作答時看不到第一位的答案，也可以自己練習。'
          )}
        </p>
        <div className={row}>
          <Action onClick={() => set('first')}>
            {s('Two people', '兩人輪流')}
          </Action>
          <Action light onClick={() => set('solo')}>
            {s('Practice alone', '自己練習')}
          </Action>
        </div>
        {m.place && (
          <Action
            light
            onClick={() => {
              first(m)
              set('review')
            }}
          >
            {s('Revise agreement', '修改約定')}
          </Action>
        )}
      </div>
    )
  }

  if (phase === 'handoff') {
    return (
      <div className="space-y-4">
        <h2 className={heading}>
          {s('Pass the device', '請把裝置交給下一位')}
        </h2>
        <Action onClick={() => set('second')}>
          {s('I am ready', '換我回答')}
        </Action>
        <Action light onClick={restart}>
          {s('Cancel', '取消')}
        </Action>
      </div>
    )
  }

  if (phase !== 'review') {
    return (
      <form
        key={phase}
        className="space-y-4"
        onSubmit={(event) => {
          const get = formValues(event)
          const answer = { place: get('place'), entrance: get('entrance') }

          if (!answer.place || !answer.entrance) {
            warn(s('Complete both fields', '請填妥兩個欄位'))

            return
          }

          warn('')
          if (phase === 'second') {
            second(answer)
            set('review')

            return
          }

          first(answer)
          set(phase === 'solo' ? 'review' : 'handoff')
        }}
      >
        <h2 className={heading}>
          {phase === 'second'
            ? s('Second answer', '第二位的答案')
            : s('Where would you meet?', '你會在哪裡碰面？')}
        </h2>
        <Field
          name="place"
          label={s('Place', '集合地點')}
          placeholder={s('Example park', '例：晴川公園')}
          required
        />
        <Field
          name="entrance"
          label={s('Entrance or landmark', '入口或地標')}
          placeholder={s('By the library', '例：圖書館旁的門')}
          required
        />
        <p role="alert">{issue}</p>
        <div className={row}>
          <Action type="submit">{s('Continue', '下一步')}</Action>
          <Action light onClick={restart}>
            {s('Cancel', '取消')}
          </Action>
        </div>
      </form>
    )
  }

  const result = b ? match(a, b) : 'solo'
  const labels = {
    solo: s('Choose a backup', '再選一個備用地點'),
    place: s('Different places', '兩個人選了不同地點'),
    entrance: s('Same place, different entrances', '同一個地點，入口卻不同'),
    same: s('The answers match', '兩人答案一致'),
    missing: ''
  }

  return (
    <form
      key="review"
      className="space-y-4"
      onSubmit={(event) => {
        const get = formValues(event)
        const input = {
          place: get('place'),
          entrance: get('entrance'),
          backup: get('backup'),
          contact: get('contact'),
          owner: get('owner'),
          due: get('due')
        }

        if (
          !input.place ||
          !input.entrance ||
          !input.backup ||
          !input.owner ||
          match(input, { ...input, place: input.backup }) === 'same'
        ) {
          warn(
            s(
              'Use a different backup and fill all required fields.',
              '請填妥必填欄位，並選擇不同的備用地點。'
            )
          )

          return
        }

        change('meeting', (now) => agree(now, input, today()))
        restart()
      }}
    >
      <h2 className={heading}>{labels[result]}</h2>
      {b && (
        <p className="rounded-lg bg-amber-50 p-3">
          A {a.place} / {a.entrance}
          <br />B {b.place} / {b.entrance}
        </p>
      )}
      <Field
        label={s('Agreed place', '約定地點')}
        name="place"
        defaultValue={a.place}
        required
      />
      <Field
        label={s('Agreed entrance', '約定入口')}
        name="entrance"
        defaultValue={a.entrance}
        required
      />
      <Field
        label={s('Backup place', '備用地點')}
        name="backup"
        defaultValue={m.backup}
        required
      />
      <Field
        label={s('Contact method (optional)', '備用聯絡方式（選填）')}
        name="contact"
        defaultValue={m.contact}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={s('Who checks', '負責確認')}
          name="owner"
          defaultValue={m.owner || s('Me', '自己')}
          required
        />
        <Field
          label={s('Review date', '複查日期')}
          name="due"
          type="date"
          defaultValue={m.due || today()}
          required
        />
      </div>
      <p role="alert">{issue}</p>
      <div className={row}>
        <Action type="submit">{s('Confirm agreement', '確認約定')}</Action>
        <Action light onClick={restart}>
          {s('Cancel', '取消')}
        </Action>
      </div>
    </form>
  )
}

export function Household() {
  const m = usePart('meeting')

  return (
    <>
      <Title title={s('Meeting point drill', '集合點演練')}>
        {s(
          'Use fictional details. You can stop at any time.',
          '請使用虛構資料，可隨時停止練習。'
        )}
      </Title>
      <div className={grid}>
        <section className={surface}>
          <Compare />
        </section>
        <section className="overflow-hidden rounded-2xl bg-white">
          {!m.place && <Park />}
          <div className="space-y-4 p-6">
            <h2 className={heading}>{s('Our agreement', '我們的約定')}</h2>
            {!m.place ? (
              <p>
                {s(
                  'Choose a specific entrance together. A park name alone can mean two different places.',
                  '公園名稱一樣，碰面的入口可能不同。一起選出明確的地標。'
                )}
              </p>
            ) : (
              <>
                <p className="text-xl font-bold text-tide">
                  {m.place} / {m.entrance}
                </p>
                <p>
                  {s('Backup', '備用地點')} {m.backup}
                  <br />
                  {m.owner} - {m.due}
                </p>
                {m.barrier && (
                  <p>
                    {s('Earlier barrier', '先前障礙')} {m.barrier}
                  </p>
                )}
                <p className={quiet}>
                  {m.checked || s('Visit pending', '等待走訪')} /{' '}
                  {m.practiced || s('Repeat pending', '等待複演')}
                </p>
                {obsolete(m) && (
                  <p role="status" className="bg-amber-100 p-3">
                    {s('Replace the old card', '約定或紀錄有更新，請重印舊卡')}
                  </p>
                )}
                <div className={row}>
                  {!m.checked && (
                    <Action
                      onClick={() =>
                        change('meeting', (v) => check(v, today()))
                      }
                    >
                      {s('I checked both places', '已走訪兩個地點')}
                    </Action>
                  )}
                  {m.checked && !m.practiced && (
                    <Action
                      onClick={() =>
                        change('meeting', (v) => practice(v, today()))
                      }
                    >
                      {s('Recalled without hints', '無提示複演成功')}
                    </Action>
                  )}
                  <a href="#card" className="font-bold text-tide underline">
                    {s('Preview card', '預覽家庭卡')}
                  </a>
                </div>
                <form
                  className="space-y-3 border-t border-edge pt-4"
                  onSubmit={(event) => {
                    const barrier = formValues(event)('barrier')

                    if (!barrier) {
                      return
                    }

                    change('meeting', (v) => ({
                      ...revisit(v, 'barrier', today()),
                      barrier
                    }))
                    event.currentTarget.reset()
                  }}
                >
                  <Field
                    label={s('What blocked the visit?', '遇到什麼障礙？')}
                    name="barrier"
                    required
                  />
                  <Action type="submit" light>
                    {s('Record and reopen', '記錄並重新確認')}
                  </Action>
                </form>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
