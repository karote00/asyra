import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { issue, statusName, type Run } from '../work/contracts'
import type { Feed } from '../work/operations'
import { HistoryItem, ReviewRun, useRun, stamp } from './ReviewRun'
import { Icon } from './Icons'
import './operations.css'

function freshness(connected: boolean, source: string | null) {
  if (!source) {
    return 'Not configured'
  }

  return connected ? 'Connected' : 'Disconnected'
}

function Clock({ feed }: { feed: Feed }) {
  const value = useSyncExternalStore(feed.listenTime, feed.checked)

  return <time>Checked {stamp(value)}</time>
}

function Row({
  feed,
  thread,
  review
}: {
  feed: Feed
  thread: string
  review: (row: Run) => void
}) {
  const row = useRun(feed, thread)

  if (!row) {
    return null
  }

  const reason = issue(row)

  return (
    <li className="op-row">
      <div className="op-name">
        <span className={reason ? 'op-flag op-urgent' : 'op-flag'}>
          <Icon name={reason ? 'bell' : 'tasks'} size={19} />
        </span>
        <div>
          <h3>{row.title}</h3>
          <p>
            {row.project} - <code>{thread.slice(-8)}</code>
          </p>
        </div>
      </div>
      <div>
        <strong className={reason ? 'op-issue' : ''}>
          {reason ?? statusName(row.status)}
        </strong>
        <p>
          {reason ? statusName(row.status) : 'Started'} -{' '}
          {stamp(row.attempts[0].start)}
        </p>
      </div>
      <div className="op-usage">
        Thread tokens - {row.tokens?.toLocaleString('en-US') ?? 'Not reported'}
      </div>
      <button onClick={() => review(row)}>
        Review <Icon name="arrow" size={15} />
      </button>
    </li>
  )
}

function priority(run: Run) {
  if (run.wait) {
    return 0
  }

  if (run.repeated || run.stalled) {
    return 1
  }

  return run.active ? 2 : 3
}

const tabs = ['Needs attention', 'All runs', 'History']

export function AttentionButton({
  feed,
  open
}: {
  feed: Feed
  open: () => void
}) {
  const count = useSyncExternalStore(feed.subscribe, feed.attentionCount)
  const partial = useSyncExternalStore(
    feed.subscribe,
    () => feed.snapshot().data?.partial
  )
  const label = count === null ? '' : String(count) + (partial ? '+' : '')

  return (
    <button
      className="office-queue"
      aria-label={label ? 'Needs attention ' + label : 'Needs attention'}
      aria-haspopup="dialog"
      title="Open work queue"
      onClick={open}
    >
      <Icon name="bell" size={17} />
      <span>Needs attention</span>
      {label && <b data-urgent={!!count}>{label}</b>}
    </button>
  )
}

export function Operations({ feed, close }: { feed: Feed; close: () => void }) {
  const panel = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = panel.current

    el?.showModal()

    return () => el?.close()
  }, [])

  const { data, threads, attention, message, busy } = useSyncExternalStore(
    feed.subscribe,
    feed.snapshot
  )
  const [resetting, setResetting] = useState(false)
  const [selected, review] = useState<Run | null>(null)
  const [tab, select] = useState(0)
  const [search, query] = useState('')
  const runs = threads.map(feed.run).filter((r): r is Run => !!r)
  const queue =
    tab === 0 ? attention.map(feed.run).filter((r): r is Run => !!r) : runs
  const records = data?.history ?? []
  const match = search.toLowerCase().trim()
  const shown = queue
    .filter((r) =>
      [r.title, r.thread, r.turn, r.project].some((field) =>
        field.toLowerCase().includes(match)
      )
    )
    .sort((a, b) => priority(a) - priority(b) || a.updated - b.updated)
  const counts = [attention.length, runs.length, records.length]

  return (
    <dialog
      ref={panel}
      className="operations"
      aria-labelledby="op-title"
      closedby="any"
      onClose={(event) => {
        if (event.target === event.currentTarget) {
          close()
        }
      }}
    >
      <header className="op-bar">
        <div>
          <p className="op-eyebrow">
            {data?.labId ? 'Offline lab - isolated jobs' : 'Local workspace'}
          </p>
          <h2 id="op-title">Work queue</h2>
        </div>
        <button
          aria-label="Close work queue"
          onClick={() => panel.current?.close()}
        >
          <Icon name="close" size={19} />
        </button>
      </header>
      <div className="op-main">
        <div className="op-sync">
          <Clock feed={feed} />
          <button disabled={busy} onClick={feed.refresh}>
            <Icon name="rotate" size={16} />
            Refresh
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
        {data && (
          <section className="op-source" aria-label="Source">
            <div>
              <b data-connected={data.connected}>
                {freshness(data.connected, data.source)}
              </b>
              <span>{data.source ?? 'No Codex source'}</span>
            </div>
            {data.connected && (
              <span>{runs.filter((r) => r.active).length} running</span>
            )}
            <span>{data.allowed ? 'Interrupt enabled' : 'Read only'}</span>
          </section>
        )}
        {data?.labId && data.allowed && (
          <section className="op-reset">
            <div>
              <strong>Test the workflow again</strong>
              <p>
                Reset both test jobs and lab history to get one new alert in
                Needs attention.
              </p>
            </div>
            <button
              disabled={busy}
              onClick={async () => {
                setResetting(true)
                const ready = await feed.resetLab()

                setResetting(false)

                if (ready) {
                  review(null)
                  select(0)
                  query('')
                }
              }}
            >
              {resetting ? 'Resetting…' : 'Reset lab'}
            </button>
          </section>
        )}
        {data?.partial && (
          <p role="alert">
            Partial coverage. Some loaded threads could not be checked.
          </p>
        )}
        {data?.source && !data.storage && (
          <p role="alert">History unavailable. Requests cannot be verified.</p>
        )}
        <section className="op-panel" aria-label="Work">
          <div className="op-toolbar">
            <nav aria-label="Work filters">
              {tabs.map((name, i) => (
                <button
                  key={name}
                  aria-pressed={i === tab}
                  onClick={() => {
                    select(i)
                    query('')
                  }}
                >
                  {name} <span>{counts[i]}</span>
                </button>
              ))}
            </nav>
            {tab !== 2 && (
              <label>
                <Icon name="search" size={16} />
                <input
                  type="search"
                  aria-label="Search work"
                  placeholder="Search work or ID"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
              </label>
            )}
          </div>
          {tab === 2 &&
            records.map((entry) => (
              <HistoryItem key={entry.id} entry={entry} />
            ))}
          {tab === 2 && !records.length && (
            <div className="op-empty">
              <h2>No requests yet</h2>
              <p>Confirmed requests and their source readbacks appear here.</p>
            </div>
          )}
          {tab !== 2 && !!shown.length && (
            <ul>
              {shown.map((row) => (
                <Row
                  key={row.thread}
                  thread={row.thread}
                  feed={feed}
                  review={review}
                />
              ))}
            </ul>
          )}
          {tab !== 2 && !shown.length && (
            <div className="op-empty">
              <Icon name={data?.connected ? 'tasks' : 'logs'} size={29} />
              {!data && <h2>Checking source…</h2>}
              {data && !data.source && (
                <>
                  <h2>Connect a local Codex server</h2>
                  <p>
                    Start Office with OFFICE_CODEX_PORT set to the dedicated
                    server port. Interrupts are off by default.
                  </p>
                </>
              )}
              {data?.source && !data.connected && (
                <>
                  <h2>Source unavailable</h2>
                  <p>
                    Live actions are disabled. Office will reconnect
                    automatically.
                  </p>
                </>
              )}
              {data?.connected && (
                <>
                  <h2>{match ? 'No matches' : 'No work in this view'}</h2>
                  <p>
                    {match
                      ? 'Try another title, project or ID.'
                      : 'Available runs are listed under All runs.'}
                  </p>
                  {tab === 0 && !!runs.length && (
                    <button
                      onClick={() => {
                        select(1)
                        query('')
                      }}
                    >
                      View all runs
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </section>
        <p className="op-help">
          {tab === 2
            ? 'Latest 100 requests on this source. An acknowledgement alone does not verify an interruption.'
            : 'Human requests come first, then repeated failures and three hours without observed progress. Only loaded Codex threads are visible.'}
        </p>
      </div>
      {selected && (
        <ReviewRun feed={feed} selected={selected} close={() => review(null)} />
      )}
    </dialog>
  )
}
