import { say as s } from './language'

export interface Answer {
  place: string
  entrance: string
}

export function match(a: Answer, b: Answer) {
  const normalize = (v: string) =>
    v.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

  if (
    !normalize(a.place) ||
    !normalize(a.entrance) ||
    !normalize(b.place) ||
    !normalize(b.entrance)
  ) {
    return 'missing'
  }

  if (normalize(a.place) !== normalize(b.place)) {
    return 'place'
  }

  return normalize(a.entrance) === normalize(b.entrance) ? 'same' : 'entrance'
}

export const emptyMeeting = () => ({
  place: '',
  entrance: '',
  backup: '',
  contact: '',
  owner: '',
  due: '',
  stepFree: false,
  revision: 0,
  issued: 0,
  checked: '',
  practiced: '',
  barrier: '',
  changed: '',
  reason: ''
})

export type Meeting = ReturnType<typeof emptyMeeting>
export type Agreement = Pick<
  Meeting,
  'place' | 'entrance' | 'backup' | 'contact' | 'owner' | 'due'
>

export function agree(m: Meeting, input: Agreement, date: string) {
  const clean = (value: string) => value.trim()

  const { place, entrance, backup, contact, owner, due } = input

  if (
    ![place, entrance, backup, owner, due].every(clean) ||
    match({ place, entrance }, { place: backup, entrance }) === 'same'
  ) {
    return m
  }

  const changed =
    m.place !== place || m.entrance !== entrance || m.backup !== backup

  if (!changed && m.contact === contact && m.owner === owner && m.due === due) {
    return m
  }

  return {
    ...m,
    place,
    entrance,
    backup,
    contact,
    owner,
    due,
    revision: m.revision + 1,
    changed: date,
    reason: 'agreement',
    checked: changed ? '' : m.checked,
    practiced: ''
  }
}

export function revisit(m: Meeting, reason: string, date: string) {
  return {
    ...m,
    checked: '',
    practiced: '',
    revision: m.revision + 1,
    reason,
    changed: date
  }
}

export function check(m: Meeting, date: string) {
  if (!m.place || m.checked) {
    return m
  }

  return {
    ...m,
    checked: date,
    changed: date,
    reason: 'visit',
    revision: m.revision + 1
  }
}

export function practice(m: Meeting, date: string) {
  if (!m.checked || m.practiced) {
    return m
  }

  return {
    ...m,
    practiced: date,
    changed: date,
    reason: 'repeat',
    revision: m.revision + 1
  }
}

export const obsolete = (m: Meeting) => m.issued > 0 && m.issued !== m.revision

export function cardContent(m: Meeting, date: string, includeContact = false) {
  const meeting = [
    [s('Place', '集合點'), m.place],
    [s('Entrance', '入口地標'), m.entrance],
    [s('Backup', '備用地點'), m.backup]
  ]

  if (includeContact) {
    meeting.push([s('Contact plan', '備用聯絡方式'), m.contact])
  }

  return {
    title: s('Asyra Quake - Practice card', 'Asyra Quake - 家庭演練卡'),
    warning: s(
      'Fictional exercise - No live information',
      '模擬演練 - 不含即時資訊'
    ),
    edition:
      s('Issue date', '製卡日期') +
      ' ' +
      date +
      '   ' +
      s('Revision', '版本') +
      ' ' +
      m.revision,
    groups: [
      { name: s('Our agreement', '家庭約定'), rows: meeting },
      {
        name: s('What we checked', '確認紀錄'),
        rows: [
          [
            s('Walked together', '實地確認'),
            m.checked || s('Pending', '待走訪')
          ],
          [
            s('Rehearsed without hints', '無提示複演'),
            m.practiced || s('Pending', '待複演')
          ],
          [s('Review date', '複查日期'), m.due]
        ]
      }
    ],
    notes: [
      s(
        'Shelter opening unknown. Check local official notices.',
        '收容處所開設狀態未知，請查詢當地政府公告。'
      ),
      s('Replace older copies after a change.', '約定變更後請更換舊卡。')
    ]
  }
}

export function cardText(m: Meeting, date: string, includeContact = false) {
  const card = cardContent(m, date, includeContact)

  return [
    card.title,
    card.warning,
    card.edition,
    ...card.groups.flatMap(({ name, rows }) => [
      '',
      name,
      ...rows.map((pair) => pair.join('  '))
    ]),
    '',
    ...card.notes
  ].join('\n')
}
