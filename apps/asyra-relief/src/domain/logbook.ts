import { origin, type Exercise, type Report } from './exercises'
import { extent } from './viewport'

export interface ResponseNote {
  note: string
  reviewed: boolean
  time: number
}
export type Responses = Record<string, ResponseNote>
export interface Logbook {
  added: Report[]
  entries: Responses
}

export const emptyLog = (): Logbook => ({ added: [], entries: {} })

export type DraftReport = Pick<
  Report,
  'title' | 'detail' | 'place' | 'priority'
>

function text(value: unknown, length: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > length) {
    throw new Error('Invalid report text')
  }

  return value.trim()
}

function validNumber(value: unknown, max: number) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > max
  ) {
    throw new Error('Invalid exercise coordinates or time')
  }

  return value
}

export function validateReport(report: Report): Report {
  const { priority } = report

  if (priority !== 'Urgent' && priority !== 'Watch' && priority !== 'Info') {
    throw new Error('Unknown priority')
  }

  const id = text(report.id, 40)

  if (!/^local-[0-9]+$/.test(id)) {
    throw new Error('Invalid report identity')
  }

  return {
    id,
    priority,
    time: validNumber(report.time, Number.MAX_SAFE_INTEGER),
    x: validNumber(report.x, extent.width),
    y: validNumber(report.y, extent.height),
    title: text(report.title, 64),
    place: text(report.place, 40),
    detail: text(report.detail, 500)
  }
}

export function validateEntry(entry: ResponseNote, report: Report) {
  const { note, reviewed } = entry
  const time = validNumber(entry.time, Number.MAX_SAFE_INTEGER)

  if (
    typeof note !== 'string' ||
    note.length > 500 ||
    typeof reviewed !== 'boolean' ||
    time < report.time
  ) {
    throw new Error('Invalid exercise response')
  }

  return { note: note.trim(), time, reviewed }
}

export function hydrate(exercise: Exercise, raw: string): Logbook {
  const data = JSON.parse(raw)

  if (
    data?.version !== 1 ||
    data.scenario !== exercise.id ||
    !Array.isArray(data.added) ||
    !data.entries ||
    typeof data.entries !== 'object' ||
    Array.isArray(data.entries)
  ) {
    throw new Error('Invalid exercise session')
  }

  const reports = new Map(exercise.reports.map((r) => [r.id, r]))
  const added: Report[] = data.added.map((item: Report, index: number) => {
    const report = validateReport(item)

    if (report.id !== 'local-' + (index + 1)) {
      throw new Error('Unexpected report sequence')
    }

    reports.set(report.id, report)

    return report
  })
  const entries: Responses = {}

  for (const [key, value] of Object.entries(data.entries)) {
    const report = reports.get(key)

    if (!report) {
      throw new Error('Unknown response identity')
    }

    entries[key] = validateEntry(value as ResponseNote, report)
  }

  return { added, entries }
}

export function latestTime(book: Logbook) {
  let time = origin

  for (const report of book.added) {
    time = Math.max(time, report.time)
  }

  for (const response of Object.values(book.entries)) {
    time = Math.max(time, response.time)
  }

  return time
}

// The projection changes only when reports are edited or the playhead crosses
// a report. An ordinary display frame pays two boundary comparisons.
export class ReportProjection {
  readonly all: Report[]

  private first = 0

  private shown: Report[]

  constructor(exercise: Exercise, book: Logbook) {
    this.all = [...book.added, ...exercise.reports].sort(
      (a, b) => b.time - a.time
    )
    this.shown = this.all
  }

  at(time: number) {
    let index = this.first

    while (index < this.all.length && this.all[index].time > time) {
      index++
    }

    while (index > 0 && this.all[index - 1].time <= time) {
      index--
    }

    if (index !== this.first) {
      this.first = index
      this.shown = this.all.slice(index)
    }

    return this.shown
  }
}
