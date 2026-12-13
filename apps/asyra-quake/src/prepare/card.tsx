import { useState } from 'react'
import { cardText, obsolete } from './agreement'
import { say as s, today } from './language'
import { usePart, change } from './runtime'
import { Title, Paper, row, Action, link } from './pieces'

export function Card() {
  const m = usePart('meeting')
  const [details, include] = useState(false)

  return (
    <>
      <div className="print:hidden">
        <Title title={s('Family card', '家庭防災卡')}>
          {s(
            'Save a text copy or print it. The downloaded copy works without the app.',
            '下載文字檔或列印，沒有網路也能查看。已下載的卡片無法遠端收回。'
          )}
        </Title>
        {!m.place && (
          <a href="#household" className={link}>
            {s(
              'Plan first or print a blank card',
              '先訂集合約定，或列印空白卡'
            )}
          </a>
        )}
        {obsolete(m) && (
          <p className="mb-3 bg-amber-100 p-3">
            {s('Replace previous copies', '有新紀錄，請更換舊卡')}
          </p>
        )}
        <div className={row + ' mb-4'}>
          <label>
            <input
              type="checkbox"
              checked={details}
              onChange={(e) => include(e.target.checked)}
            />{' '}
            {s('Include contact method', '附上備用聯絡方式')}
          </label>
          {m.place && (
            <Action
              light
              disabled={m.issued === m.revision}
              onClick={() =>
                change('meeting', (v) => ({ ...v, issued: v.revision }))
              }
            >
              {s('I kept this version', '已留存此版本')}
            </Action>
          )}
        </div>
      </div>
      <Paper
        value={cardText(m, today(), details)}
        file={'family-' + m.revision}
      />
    </>
  )
}
