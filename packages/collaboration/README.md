# `@asyra/collaboration`

Optional provider-replaceable transport for completed Factory publications and separate ephemeral Awareness.

## Requirements

- Node.js 24.x
- Yarn 4.3.1 for this repository's maintained workflows

## Install

```bash
npm install @asyra/collaboration
```

```ts
import {
  createCollaboration,
  MemoryHub,
  MemoryProvider
} from '@asyra/collaboration'
```

Use only the package root and the explicitly documented public subpaths.

## Owns

- explicit connection lifecycle and FIFO publication handoff
- exclusive inbound callback delivery, provider outcomes, Awareness, and owned-resource cleanup
- optional document sessions with an IndexedDB outbox, ordered replay and restart recovery

## Does not own

- editor schema, permission decisions, conflict policy and backend storage

## Start here

Compose it when an App already owns immutable Factory publications, a provider, and a validated canonical remote-apply route.

## Lifecycle and composition

The root transport starts on `start()` and sends connected publications once in FIFO order. It skips disconnected publications. `dispose()` releases only resources the composition owns.

## Optional document session

Install the matching Core peer when using `@asyra/collaboration/document/session`. Register a session before starting Core. This optional entry handles the WebSocket client, publication codec, IndexedDB outbox, restart recovery and ordered replay. The generic root transport works independently. The transaction adapter is available at `@asyra/collaboration/document/factory-adapter`.

When `needsRecovery(handle.getSessionState())` is true, use `retrySaving` from `@asyra/collaboration/document/recovery` with the session handle and a host-owned `reopen` callback. It prepares retained changes, waits for settlement and reopens only when the draft is durable. A failed `beforeSend` prerequisite sets `sendBlocked`. Calling `reconnect()` while still connected retries the ordered outbox in the current session.

## Learn more

- [Complete package guide](https://github.com/karote00/asyra/blob/main/docs/public/reference/packages/collaboration.md)
- [Framework release support](https://github.com/karote00/asyra/blob/main/docs/ai/framework/RELEASE_SUPPORT.md)

## Support and policy

GitHub Discussions is the intended public channel for community conversation and
general help. Discussions is not enabled for this repository yet, so there is
currently no public community support destination. GitHub Issues are not a
general public support channel. External pull requests are not accepted by
default. Community participation creates no SLA or response deadline.

You may use, inspect, and fork the package under the [MIT License](https://github.com/karote00/asyra/blob/main/LICENSE).
Read the <a href="https://github.com/karote00/asyra/blob/main/SUPPORT.md" target="_blank" rel="noopener noreferrer">support policy</a>.
For suspected vulnerabilities, follow the <a href="https://github.com/karote00/asyra/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">security policy</a> and report privately.
