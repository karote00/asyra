import { revisit, type Meeting } from './agreement'

export function newChecks() {
  return {
    places: Array.from({ length: 6 }, () => ({
      name: '',
      entry: '',
      conditions: '',
      visited: ''
    })),
    paths: ['', ''],
    assistance: '',
    rooms: Array.from({ length: 3 }, () => ({ layout: '', checked: '' })),
    kit: Array.from({ length: 4 }, () => ({
      found: '',
      access: '',
      lesson: '',
      practice: '',
      issuer: '',
      expiry: ''
    })),
    next: '',
    pickup: '',
    backupPerson: '',
    defer: ''
  }
}

export type Checks = ReturnType<typeof newChecks>

export function commonCrossing([first, second]: string[]) {
  const parts = (route: string) =>
    route
      .normalize('NFKC')
      .toLowerCase()
      .split(/[,、，]/)
      .map((v) => v.trim())
      .filter(Boolean)

  const backup = new Set(parts(second))

  return parts(first).filter((x) => backup.has(x))
}

export function accessChange<T extends { meeting: Meeting; checks: Checks }>(
  book: T,
  stepFree: boolean,
  date: string
) {
  if (stepFree === book.meeting.stepFree) {
    return book
  }

  return {
    ...book,
    meeting: { ...revisit(book.meeting, 'access', date), stepFree },
    checks: {
      ...book.checks,
      assistance: '',
      places: book.checks.places.map((place) => ({ ...place, visited: '' }))
    }
  }
}

export function inspectRoom(room: Checks['rooms'][number], layout: string) {
  if (layout === room.layout) {
    return room
  }

  return { layout, checked: '' }
}

export function replace<T>(items: T[], index: number, item: T) {
  return items.map((old, i) => (i === index ? item : old))
}
