import { DraftStatus } from './edit-status'
import { useState } from 'react'
import { agree, match, type Answer } from './agreement'
import { say as s, today } from './language'
import { commands, change, usePart } from './runtime'
import { Action, Field, formValues, row, heading } from './pieces'
import { Icon } from './icons'
import { AnswerFields, AgreedEntrance, BackupField } from './meeting-fields'
import { AgreementPanel } from './meeting-panel'

export function Household() {
  return (
    <div className="mx-auto max-w-4xl">
      <Compare />
    </div>
  )
}

function Compare() {
  const m = usePart('meeting')
  const [phase, set] = useState('start')
  const [a, first] = useState<Answer>({ place: '', entrance: '' })
  const [b, second] = useState<Answer>()
  const [issue, warn] = useState('')

  function restart() {
    commands.dismiss()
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
                onClick={() => {
                  commands.dismiss()
                  set('first')
                }}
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
                onClick={() => {
                  commands.dismiss()
                  set('solo')
                }}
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
                      'Try an editable example or choose your own place.',
                      '可以用範例試填，確認前都能改。'
                    )}
                  </span>
                </span>
                <Icon name="right" />
              </button>
            </div>
            {!m.place && (
              <a
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-tide hover:underline"
                href="#card"
              >
                <Icon name="card" size={18} />
                {s(
                  'Undecided? Take a blank card',
                  '還沒想好？先拿一張空白家庭卡'
                )}
              </a>
            )}
            {m.place && (
              <Action
                light
                onClick={() => {
                  commands.dismiss()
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
        onChange={() =>
          commands.draft(
            'meeting',
            s(
              'Choose Continue, then confirm the agreement.',
              '按「下一步」，最後確認約定才會記錄。'
            )
          )
        }
        className="mx-auto max-w-xl space-y-4 rounded-2xl bg-white p-5 ring-1 ring-edge sm:p-7"
        onSubmit={(event) => {
          const get = formValues(event)
          const answer = { place: get('place'), entrance: get('entrance') }

          if (!answer.place || !answer.entrance) {
            warn(s('Complete both fields', '請填妥兩個欄位'))

            return
          }

          warn('')
          commands.dismiss()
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
        <AnswerFields solo={phase === 'solo'} />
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
          <DraftStatus target="meeting" />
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
      onChange={() =>
        commands.draft(
          'meeting',
          s(
            'Confirm the agreement to update your card.',
            '按「確認約定」才會更新家庭卡。'
          )
        )
      }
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

        restart()
        change(
          'meeting',
          (now) => agree(now, input, today()),
          s(
            'Agreement updated. Preview your card before the visit.',
            '約定已更新，可以預覽家庭卡。'
          )
        )
      }}
    >
      <h1 className={heading}>{labels[result]}</h1>
      <AgreedEntrance
        first={a}
        alternative={result === 'same' ? undefined : b}
      />
      <BackupField initial={m.backup} suggest={result === 'solo' && !m.place} />
      <Field
        label={s('Contact method (optional)', '備用聯絡方式（選填）')}
        name="contact"
        placeholder={s(
          'Ask a relative to relay a message',
          '請外縣市親友代為轉告'
        )}
        hint={s(
          'Agree on a method. Leave out phone numbers.',
          '只寫聯絡方法，不填電話。還沒約好可留白。'
        )}
        defaultValue={m.contact}
      />
      <div className="grid gap-3 min-[390px]:grid-cols-2">
        <Field
          label={s('Who checks', '負責確認')}
          name="owner"
          hint={s('Who will check both places?', '誰負責去看這兩個地方？')}
          defaultValue={m.owner || s('Me', '自己')}
          required
        />
        <Field
          label={s('Review date', '複查日期')}
          name="due"
          hint={s('Choose a day to visit both.', '選一天走訪兩處入口。')}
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
        <DraftStatus target="meeting" />
      </div>
    </form>
  )
}
