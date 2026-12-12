import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { Receipt, Target } from '../src/work/contracts'

export function journal(path: string, source: string) {
  const db = new DatabaseSync(path)

  db.exec(`CREATE TABLE IF NOT EXISTS interrupts (
    source TEXT NOT NULL, thread TEXT NOT NULL, turn TEXT NOT NULL,
    entry TEXT NOT NULL, PRIMARY KEY (source, thread, turn)
  )`)
  const history = db.prepare(
    'SELECT entry FROM interrupts WHERE source=? ORDER BY rowid DESC LIMIT 100'
  )
  const add = db.prepare('INSERT OR IGNORE INTO interrupts VALUES(?,?,?,?)')
  const change = db.prepare(
    'UPDATE interrupts SET entry=? WHERE source=? AND thread=? AND turn=? AND entry=?'
  )

  return {
    list: () =>
      history
        .all(source)
        .map((row) => JSON.parse(String(row.entry)) as Receipt),

    begin(target: Target): Receipt | null {
      const value: Receipt = {
        ...target,
        id: randomUUID(),
        at: Date.now(),
        actor: 'Local operator',
        outcome: 'pending',
        checked: null,
        after: null,
        evidence: null
      }

      return add.run(source, target.thread, target.turn, JSON.stringify(value))
        .changes === 1
        ? value
        : null
    },

    save(before: Receipt, next: Receipt) {
      if (
        !change.run(
          JSON.stringify(next),
          source,
          before.thread,
          before.turn,
          JSON.stringify(before)
        ).changes
      ) {
        throw Error('History changed')
      }
    },

    close: () => db.close()
  }
}

export type Journal = ReturnType<typeof journal>
