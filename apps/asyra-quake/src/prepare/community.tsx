import { DraftStatus } from './edit-status'
import { useId, useState } from 'react'
import { say as s, today, official } from './language'
import { Icon } from './icons'
import { replace } from './checks'
import { commands, usePart, change } from './runtime'
import {
  vote,
  group,
  threshold,
  report,
  topics,
  invitation,
  type Program
} from './program'
import {
  Action,
  Ref,
  Field,
  Select,
  surface,
  grid,
  SectionName,
  quiet,
  row,
  formValues,
  download
} from './pieces'

function edit(patch: Partial<Program>) {
  const next = patch.responses
    ? s(
        'Follow up with residents on the date you chose.',
        '請在追蹤日期向住戶回報進度。'
      )
    : s(
        'Download the invitation to share it yourself.',
        '下載邀請草稿後自行分享。'
      )

  change('program', (v) => ({ ...v, ...patch }), next)
}

const ideas = [
  s('Can everyone name the same entrance?', '大家說的是同一個入口嗎？'),
  s('Which entrance can we reach without stairs?', '哪個入口不用走樓梯？'),
  s('Which item would we like to learn about?', '哪一項設備最想找人教？'),
  s('What would we ask a reviewer?', '最想請專業人員解釋報告裡的哪一段？')
]

function Topic({
  id,
  select
}: {
  id: number
  select: (value: number) => void
}) {
  const hint = useId()

  return (
    <div className="min-w-0">
      <label className="block text-sm font-semibold">
        {s('Topic', '主題')}
        <Select
          aria-describedby={hint}
          value={id}
          onChange={(e) => select(Number(e.target.value))}
        >
          {topics.map((title, i) => (
            <option value={i} key={title}>
              {title}
            </option>
          ))}
        </Select>
      </label>
      <p
        className="mt-1.5 text-[0.8125rem] leading-relaxed text-faint"
        id={hint}
      >
        {ideas[id]}
      </p>
    </div>
  )
}

function Register() {
  const p = usePart('program')
  const [slot, choose] = useState(0)
  const [topic, pick] = useState(0)
  const [permission, allow] = useState(false)
  const current = p.seats[slot]

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="file">
        {s('Training request', '新增課程需求')}
      </SectionName>
      <p id="slip-help" className={quiet}>
        {s(
          'Use one unused slip per household. Choose a topic, then decide whether to count it. The host can see individual slips here. Select a counted slip to withdraw.',
          '每戶選一張未使用的票，選好想學的主題再決定是否同意統計。主持人可在本機看單票，選「已登記」的票可撤回。'
        )}
      </p>
      <label className="block text-sm font-semibold">
        {s('Sample slip', '模擬票號')}
        <Select
          id="request-slip"
          aria-describedby="slip-help"
          value={slot}
          onChange={(e) => {
            commands.dismiss()
            choose(Number(e.target.value))
            allow(false)
            pick(0)
          }}
        >
          {p.seats.map((_, i) => (
            <option key={i} value={i}>
              #{i + 1}
              {p.seats[i].consent ? s(' - Counted', ' - 已登記') : ''}
            </option>
          ))}
        </Select>
      </label>
      {current.consent ? (
        <>
          <p>
            {topics[current.topic]} - {current.consent}
          </p>
          <Action
            light
            onClick={() =>
              change(
                'program',
                (v) => vote(v, slot, 0, ''),
                s(
                  'Consent withdrawn. Future counts will exclude this slip.',
                  '已撤回，往後的統計會排除這張票。'
                )
              )
            }
          >
            {s('Withdraw consent', '撤回同意')}
          </Action>
        </>
      ) : (
        <>
          <Topic
            id={topic}
            select={(i) => {
              commands.draft(
                'request',
                s(
                  'Check the topic, then decide whether to count this slip.',
                  '選好主題後，再決定是否同意統計。'
                )
              )
              pick(i)
              allow(false)
            }}
          />
          <label className="block">
            <input
              type="checkbox"
              checked={permission}
              onChange={(e) => {
                allow(e.target.checked)
                commands.draft(
                  'request',
                  e.target.checked
                    ? s(
                        'Choose Count request to add this slip.',
                        '按「加入統計」才會計入。'
                      )
                    : s(
                        'This slip will not count without consent.',
                        '未同意，這張票不會計入。'
                      )
                )
              }}
            />{' '}
            {s('Allow this slip in local totals', '同意此票用於本機課程統計')}
          </label>
          <div className={row}>
            <Action
              disabled={!permission}
              onClick={() => {
                change(
                  'program',
                  (v) => vote(v, slot, topic, today()),
                  s(
                    'Counted on this device. You can withdraw this slip.',
                    '已計入本機統計，選這張票可以撤回。'
                  )
                )
                allow(false)
              }}
            >
              {s('Count request', '加入統計')}
            </Action>
            <DraftStatus target="request" />
          </div>
        </>
      )}
    </section>
  )
}

function Summary() {
  const p = usePart('program')

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="people">{s('Course needs', '需求統計')}</SectionName>
      <p className={quiet}>
        {s(
          'After ' +
            threshold +
            ' votes on a topic, its count appears and the host can respond. Only topic counts are exported.',
          '同一主題滿 ' +
            threshold +
            ' 票才顯示票數，主持人就能填回覆。匯出只含達標的主題和票數。'
        )}
      </p>
      {topics.map((topic, i) => {
        const result = group(p, i)
        const response = p.responses[i]

        return (
          <div key={topic} className="border-t border-edge pt-4">
            <p className="flex justify-between gap-2 font-semibold">
              <span>{topic}</span>
              <span
                className={
                  result ? 'text-tide' : 'text-sm font-medium text-faint'
                }
              >
                {result
                  ? s('Requests - ', '需求數 - ') + result.count
                  : s('Hidden', '不公開')}
              </span>
            </p>
            {result && (
              <form
                key={response.date}
                className="my-4 space-y-3 rounded-lg bg-paper p-4"
                onChange={() =>
                  commands.draft(
                    `response-${i}`,
                    s(
                      'Choose Record response to keep this follow-up.',
                      '按「記錄回覆」才會更新。'
                    )
                  )
                }
                onSubmit={(event) => {
                  const get = formValues(event)
                  const what = get('what'),
                    when = get('when')

                  if (what && when) {
                    edit({
                      responses: replace(p.responses, i, {
                        what,
                        when,
                        date: today()
                      })
                    })
                  }
                }}
              >
                {response.date && (
                  <p role="status">
                    {s('Response recorded', '已記錄回覆')} - {response.date}
                  </p>
                )}
                <Field
                  label={s('Facilitator response', '主持人回覆')}
                  hint={s(
                    'Write the next action without names.',
                    '寫下一步要做的事，不填姓名。'
                  )}
                  placeholder={s(
                    'Ask about an evening class',
                    '例：本週詢問夜間班名額'
                  )}
                  name="what"
                  defaultValue={response.what}
                  required
                />
                <Field
                  type="date"
                  hint={s(
                    'When can you give an update?',
                    '哪一天再向住戶回報進度？'
                  )}
                  name="when"
                  label={s('Follow up on', '追蹤日期')}
                  defaultValue={response.when}
                  required
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Action type="submit">
                    {s('Record response', '記錄回覆')}
                  </Action>
                  <DraftStatus target={`response-${i}`} />
                </div>
              </form>
            )}
          </div>
        )
      })}
      <Action light onClick={() => download(report(p), 'training')}>
        {s('Export anonymous topics', '匯出匿名需求')}
      </Action>
      <p className={quiet}>
        {s(
          'Withdrawal affects future copies only. No files are transmitted.',
          '撤回只影響往後的統計副本，不傳送檔案。'
        )}
      </p>
    </section>
  )
}

export function Community() {
  const p = usePart('program')

  return (
    <>
      <h1 className="sr-only">{s('Community practice', '社區共練')}</h1>
      <div className={grid}>
        <div className="space-y-5">
          <section className={surface + ' space-y-3'}>
            <SectionName icon="calendar">
              {s('Host a practice session', '辦一場練習')}
            </SectionName>
            <p className={quiet}>
              {s(
                'Hosting? Choose one question and download a draft. You send it yourself.',
                '主辦人先選一個想和大家解決的問題。下載草稿後自行邀請，不會自動寄出。'
              )}
            </p>
            <button
              type="button"
              className="flex min-h-11 items-center gap-1 text-sm font-semibold text-tide hover:underline"
              onClick={() => {
                const slip = document.getElementById('request-slip')

                slip?.focus({ preventScroll: true })
                slip?.scrollIntoView({ block: 'center' })
              }}
            >
              {s(
                'Just want a class? Go to the request slip',
                '我是住戶，直接選想學的課'
              )}
              <Icon name="right" size={16} />
            </button>
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <Topic id={p.topic} select={(topic) => edit({ topic })} />
              <Field
                label={s('Proposed date', '預定日期')}
                type="date"
                hint={s(
                  'This date goes on the invitation. Leave blank if undecided.',
                  '會印在邀請草稿上，還沒決定可留白。'
                )}
                value={p.session}
                onChange={(e) => edit({ session: e.target.value })}
              />
            </div>
            <div className={row}>
              <Action
                light
                onClick={() => download(invitation(p), 'invitation')}
              >
                {s('Download invitation draft', '下載邀請草稿')}
              </Action>
              <Ref href={official.class}>
                {s('Training options', '防災體驗課程')}
              </Ref>
            </div>
          </section>
          <Register />
        </div>
        <Summary />
      </div>
    </>
  )
}
