export interface CsvRow {
  line: number
  cells: string[]
}

export class CsvResourceError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
  }
}

export function parseCsv(
  text: string,
  maxRows: number,
  maxColumns: number,
  rowKind: string
): CsvRow[] {
  const rows: CsvRow[] = []
  let cells: string[] = [],
    field = '',
    line = 1,
    rowLine = 1,
    quoted = false,
    closedQuote = false

  const checkCapacity = () => {
    if (rows.length >= maxRows + 1) {
      throw new CsvResourceError(
        'too-many-rows',
        `CSV exceeds ${maxRows} ${rowKind} rows.`
      )
    }

    if (cells.length >= maxColumns) {
      throw new CsvResourceError(
        'too-many-columns',
        `CSV exceeds ${maxColumns} columns.`
      )
    }
  }

  const finishField = () => {
    checkCapacity()
    cells.push(field.trim())
    field = ''
    closedQuote = false
  }

  const finishRow = () => {
    finishField()
    rows.push({ line: rowLine, cells })
    cells = []
    rowLine = line + 1
  }

  for (let index = 0; index < text.length; index++) {
    checkCapacity()
    const character = text[index]

    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index++
        } else {
          quoted = false
          closedQuote = true
        }
      } else {
        field += character
        if (character === '\n') {
          line++
        }
      }

      continue
    }

    if (character === '"') {
      if (field.length || closedQuote) {
        throw new Error(`Unexpected quote on CSV line ${line}`)
      }

      quoted = true
    } else if (character === ',') {
      finishField()
    } else if (character === '\n') {
      finishRow()
      line++
    } else if (character === '\r') {
      if (text[index + 1] !== '\n') {
        finishRow()
        line++
      }
    } else {
      if (closedQuote && !/\s/.test(character)) {
        throw new Error(`Unexpected content after quote on CSV line ${line}`)
      }

      field += character
    }
  }

  if (quoted) {
    throw new Error(`Unclosed quote on CSV line ${line}`)
  }

  if (field.length || cells.length || !rows.length) {
    finishRow()
  }

  return rows
}
