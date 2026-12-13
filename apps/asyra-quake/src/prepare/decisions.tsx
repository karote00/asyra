import { DraftStatus } from './edit-status'
import { say as s, today } from './language'
import { milestones, writeDecision } from './dossier'
import { commands, usePart, change } from './runtime'
import {
  Action,
  Field,
  grid,
  quiet,
  SectionName,
  surface,
  formValues
} from './pieces'

const prompts = [
  [
    s('Ask for a copy of the report', '請管委會調閱評估報告'),
    s('Meeting 3, item 2', '第 3 次會議紀錄第 2 案')
  ],
  [
    s('Schedule a resident briefing', '安排住戶說明會'),
    s('Decision 4, page 2', '第 4 次會議決議第 2 頁')
  ],
  [
    s('Check the next work area', '確認下一階段施工範圍'),
    s('Work log, entry 7', '施工日誌第 7 筆')
  ],
  [
    s('Request missing attachments', '索取缺少的完工附件'),
    s('Handover list, page 3', '移交清冊第 3 頁')
  ],
  [
    s('Ask about items still under review', '詢問待查驗項目的進度'),
    s('Inspection notes, page 2', '查驗紀錄第 2 頁')
  ]
]

export function Decisions() {
  const d = usePart('dossier')
  const index = d.decisions.findIndex((item) => !item.date)

  return (
    <section className={surface + ' space-y-4'}>
      <SectionName icon="calendar">
        {s('Improvement history', '改善歷程')}
      </SectionName>
      <p className={quiet}>
        {s(
          'Skip until you have a decision and its source. Entries stay until the exercise is cleared.',
          '還沒開會或找不到依據就先跳過。送出後會保留到清除整份練習為止。'
        )}
      </p>
      {d.decisions.map(
        (v, i) =>
          v.date && (
            <details key={milestones[i]} className="rounded-xl bg-sea p-3">
              <summary>
                {milestones[i]} - {v.date}
              </summary>
              <p>
                {v.action} - {v.owner} - {v.when}
              </p>
              <p>{v.evidence}</p>
            </details>
          )
      )}
      {index >= 0 && (
        <form
          className="space-y-3"
          key={index}
          onChange={() =>
            commands.draft(
              'decision',
              s(
                'Finish the fields and choose Record milestone.',
                '填完後按「新增階段紀錄」。'
              )
            )
          }
          onSubmit={(event) => {
            const get = formValues(event)
            const entry = {
              action: get('action'),
              owner: get('owner'),
              when: get('when'),
              evidence: get('evidence'),
              date: today()
            }

            change(
              'dossier',
              (v) => {
                const recorded = writeDecision(v, index, entry)

                return recorded === v ? v : { ...recorded, permit: false }
              },
              s(
                'Milestone recorded. Check progress on the review date.',
                '已加入改善歷程，記得按期追蹤。'
              )
            )
          }}
        >
          <h3 className="flex items-center gap-3 font-bold text-tide">
            <span className="rounded-lg bg-sea px-2 py-1 text-sm tabular-nums">
              {index + 1} / {milestones.length}
            </span>
            {milestones[index]}
          </h3>
          <Field
            name="action"
            placeholder={prompts[index][0]}
            hint={s(
              'What was agreed? Write one specific action.',
              '照會議結論寫一件要做的事。'
            )}
            label={s('Decision or follow-up', '決議或追蹤事項')}
            required
          />
          <Field
            name="evidence"
            placeholder={prompts[index][1]}
            hint={s(
              'Name the record and page or item so others can find it.',
              '寫文件名稱和頁碼或案號，方便下次找回原文。'
            )}
            label={s('Evidence reference', '依據文件')}
            required
          />
          <div className={grid}>
            <Field
              name="owner"
              placeholder={s('Committee chair', '例：管委會主委')}
              hint={s(
                'Who will follow up? Use a role.',
                '誰負責追蹤？只寫職稱。'
              )}
              label={s('Responsible role', '負責角色')}
              required
            />
            <Field
              name="when"
              hint={s('When will you ask for an update?', '哪天再問進度？')}
              label={s('Next review', '下次確認')}
              type="date"
              required
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Action type="submit">
              {s('Record milestone', '新增階段紀錄')}
            </Action>
            <DraftStatus target={'decision'} />
          </div>
        </form>
      )}
    </section>
  )
}
