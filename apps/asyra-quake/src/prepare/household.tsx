import { useState } from 'react'
import { agree, match, type Answer } from './agreement'
import { say as s, today } from './language'
import { change, usePart } from './runtime'
import { Action, Field, formValues, row, heading } from './pieces'
import { Icon } from './icons'
import { AgreementPanel } from './meeting-panel'

export function Household() {
  return (
    <div className="mx-auto max-w-4xl">
      <Compare />
    </div>
  )
}

function AgreedEntrance({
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
          name="place"
          value={choice.place}
          onChange={(e) => select({ ...choice, place: e.target.value })}
          required
        />
        <Field
          label={s('Agreed entrance', '約定入口')}
          name="entrance"
          value={choice.entrance}
          onChange={(e) => select({ ...choice, entrance: e.target.value })}
          required
        />
      </div>
    </>
  )
}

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
      <div
        className={
          'grid items-start gap-5 ' +
          (m.place ? 'md:grid-cols-[1.35fr_1fr]' : 'mx-auto max-w-xl')
        }
      >
        {m.place && <AgreementPanel />}
        <section className="overflow-hidden rounded-2xl bg-white ring-1 ring-edge">
          <div className="space-y-4 p-5 sm:p-7">
            {m.place ? (
              <h2 className={heading}>{s('Update your plan', '調整約定')}</h2>
            ) : (
              <h1 className="text-2xl font-bold">
                {s('Who is practicing?', '這次幾個人練習？')}
              </h1>
            )}
            <div className="grid gap-3">
              <button
                type="button"
                aria-label={s('Two people', '兩人輪流')}
                onClick={() => set('first')}
                className="flex items-center gap-3 rounded-xl border border-tide bg-sea p-4 text-left hover:bg-teal-100"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tide text-white">
                  <Icon name="people" size={22} />
                </span>
                <span className="flex-1">
                  <strong className="block">
                    {s('Two people', '兩人輪流')}
                  </strong>
                  <span className="block text-sm text-faint">
                    {s(
                      'Share this device. Compare only after both finish.',
                      '同一台裝置輪流回答，答完再比對。'
                    )}
                  </span>
                </span>
                <Icon name="right" />
              </button>
              <button
                type="button"
                aria-label={s('Practice alone', '自己練習')}
                onClick={() => set('solo')}
                className="flex items-center gap-3 rounded-xl border border-edge p-4 text-left hover:border-tide"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff0d1] text-amber-900">
                  <Icon name="pin" size={22} />
                </span>
                <span className="flex-1">
                  <strong className="block">
                    {s('Practice alone', '自己練習')}
                  </strong>
                  <span className="block text-sm text-faint">
                    {s(
                      'Pick a specific entrance and a backup place.',
                      '選一個明確的入口和備用地點。'
                    )}
                  </span>
                </span>
                <Icon name="right" />
              </button>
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
        </section>
      </div>
    )
  }

  if (phase === 'handoff') {
    return (
      <div className="mx-auto max-w-xl space-y-4 rounded-2xl bg-white p-5 ring-1 ring-edge sm:p-7">
        <h1 className={heading}>
          {s('Pass the device', '請把裝置交給下一位')}
        </h1>
        <p className="flex items-center gap-2 text-sm text-tide">
          <Icon name="lock" />
          {s('The first answer is hidden.', '第一位的答案已隱藏。')}
        </p>
        <Action onClick={() => set('second')}>
          {s('I am ready', '換我回答')}
        </Action>
        <Action light className="ms-2" onClick={restart}>
          {s('Cancel', '取消')}
        </Action>
      </div>
    )
  }

  if (phase !== 'review') {
    return (
      <form
        key={phase}
        className="mx-auto max-w-xl space-y-4 rounded-2xl bg-white p-5 ring-1 ring-edge sm:p-7"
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
        <h1 className={heading}>
          {phase === 'second'
            ? s('Second answer', '第二位的答案')
            : s('Where would you meet?', '你會在哪裡碰面？')}
        </h1>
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
        {issue && (
          <p role="alert" className="text-sm text-red-800">
            {issue}
          </p>
        )}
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
      className="mx-auto max-w-xl space-y-4 rounded-2xl bg-white p-5 ring-1 ring-edge sm:p-7"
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
      <h1 className={heading}>{labels[result]}</h1>
      <AgreedEntrance
        first={a}
        alternative={result === 'same' ? undefined : b}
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
      {issue && (
        <p role="alert" className="text-sm text-red-800">
          {issue}
        </p>
      )}
      <div className={row}>
        <Action type="submit">{s('Confirm agreement', '確認約定')}</Action>
        <Action light onClick={restart}>
          {s('Cancel', '取消')}
        </Action>
      </div>
    </form>
  )
}
