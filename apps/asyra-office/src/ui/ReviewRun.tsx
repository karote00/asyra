import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Feed } from '../work/operations'
import { issue, statusName, type Receipt, type Run } from '../work/contracts'
import { Icon } from './Icons'

export function stamp(value: number | null) {
  return value ? new Date(value).toLocaleTimeString('en-GB') : 'Not reported'
}

const outcomes = {
  pending: 'Request recorded',
  acknowledged: 'Acknowledged - awaiting readback',
  unknown: 'Outcome unknown - no resend',
  verified: 'Interruption verified',
  rejected: 'Rejected by source',
  finished: 'Finished before verification'
}

export function HistoryItem({ entry }: { entry: Receipt }) {
  return (
    <article className="op-entry">
      <strong>{outcomes[entry.outcome]}</strong>
      <p>
        {entry.actor} requested an interrupt on{' '}
        {new Date(entry.at).toLocaleString('en-GB')}.
      </p>
      <p>
        Thread <code>{entry.thread}</code>
      </p>
      <p>
        Turn <code>{entry.turn}</code>
      </p>
      {entry.after && (
        <p>
          Readback at {stamp(entry.checked)} - {statusName(entry.after)}
        </p>
      )}
      <small>Request {entry.id}</small>
    </article>
  )
}

export function useRun(feed: Feed, thread: string) {
  return useSyncExternalStore(
    (fn) => feed.listen(thread, fn),
    () => feed.run(thread)
  )
}

export function ReviewRun({
  feed,
  selected,
  close
}: {
  feed: Feed
  selected: Run
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [confirm, setConfirm] = useState(false)
  const { data, busy, message } = useSyncExternalStore(
    feed.subscribe,
    feed.snapshot
  )
  const latest = useRun(feed, selected.thread)
  const current = latest?.turn === selected.turn ? latest : undefined
  const entry = data?.history.find(
    (item) => item.thread === selected.thread && item.turn === selected.turn
  )
  const changed = selected.revision !== current?.revision
  const row = current ?? selected
  const enabled = !changed && row.active && data?.allowed && !entry

  useEffect(() => {
    const el = dialog.current

    el?.showModal()

    return () => el?.close()
  }, [])

  useEffect(() => {
    if (confirm) {
      cancel.current?.focus()
    }
  }, [confirm])

  return (
    <dialog
      className="op-drawer"
      ref={dialog}
      aria-labelledby="op-review-title"
      closedby="any"
      onClose={close}
    >
      <header>
        <span className="op-eyebrow">Run details</span>
        <button
          aria-label="Close review"
          onClick={() => dialog.current?.close()}
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <h2 id="op-review-title">{row.title}</h2>
      <p>
        {data?.source} - {row.project}
      </p>
      <dl className="op-identities">
        <dt>Thread</dt>
        <dd>{row.thread}</dd>
        <dt>Turn</dt>
        <dd>{row.turn}</dd>
        {row.parent && (
          <>
            <dt>Parent</dt>
            <dd>{row.parent}</dd>
          </>
        )}
      </dl>
      {message && <p role="alert">{message}</p>}
      {!entry && changed && (
        <p role="alert">
          This review has expired. Close it and review the latest turn.
        </p>
      )}
      <section className="op-proof">
        <h3>{issue(row) ?? statusName(row.status)}</h3>
        {row.repeated && (
          <p>
            Three consecutive attempts with the same input failed with the same
            error type.
          </p>
        )}
        {row.stalled && (
          <p>
            No new output observed for at least three hours. Check for an
            intentional wait.
          </p>
        )}
        {row.wait && (
          <p>
            Respond in Codex. Office cannot submit answers or grant approvals.
          </p>
        )}
        <ol>
          {row.attempts.map((attempt, i) => (
            <li key={attempt.id}>
              <time>{stamp(attempt.end ?? attempt.start)}</time>
              <div>
                <b>{statusName(attempt.status)}</b>{' '}
                <code>{attempt.id.slice(-8)}</code>
                {attempt.cause && <p>{attempt.cause}</p>}
              </div>
              {i === 0 && <small>Latest</small>}
            </li>
          ))}
        </ol>
        <p>
          Watching since {stamp(row.observedSince)}. Last output change -{' '}
          {stamp(row.checkpoint)}.
        </p>
        <p>
          Thread tokens -{' '}
          {row.tokens?.toLocaleString('en-US') ?? 'Not reported'}. Cost and
          remaining quota unknown.
        </p>
      </section>
      <div aria-live="polite">
        {entry && <HistoryItem entry={entry} />}
        {entry?.outcome === 'verified' && (
          <p>
            Codex reports this turn stopped. The source does not identify who
            stopped it.
          </p>
        )}
        {busy && <p>Checking the selected turn…</p>}
      </div>
      {!entry && (
        <footer>
          <h3>Interrupt this turn</h3>
          <p>
            Only this turn will be targeted. Other threads can continue. Changes
            already made remain. Parent policies, pending writes and future
            retries are unknown.
          </p>
          {!data?.allowed && (
            <p>Interrupts are unavailable on this connection.</p>
          )}
          {enabled && !confirm && (
            <button
              className="op-danger"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              Interrupt turn…
            </button>
          )}
          {enabled && confirm && (
            <div className="op-confirm">
              <p>
                Stop <b>{row.title}</b> (turn ending {row.turn.slice(-8)}) now?
                This cannot be undone.
              </p>
              <button
                ref={cancel}
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Cancel
              </button>
              <button
                className="op-danger"
                disabled={busy}
                onClick={() => void feed.interrupt(selected)}
              >
                Confirm interrupt
              </button>
            </div>
          )}
        </footer>
      )}
    </dialog>
  )
}
