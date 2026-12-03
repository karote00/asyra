# Installed Whiteboard acceptance

Build the SDK, then run its complete independent-consumer suite:

```sh
yarn turbo run build:whiteboard --filter=@asyra/whiteboard --concurrency=1
PLAYWRIGHT_CHANNEL=chrome yarn workspace @asyra/whiteboard test:ci
```

The suite stages the release manifest, packs version 0.1.0, and installs real
archives with npm into fresh project-local directories. React and its declared
host dependencies are packed from already-installed project dependencies for
offline tests. No workspace aliases or private Framework packages are installed.
Production module inventory must stay within the clean consumer. Development and
production modes use their respective actual bundler export conditions.

One browser is owned by the sequential Node test runner; contexts and Vite servers
close in finally blocks. Each case has a three-minute timeout, npm operations have
a one-minute timeout, and type checks have a 30-second timeout. Process metadata,
installed artifacts, screenshots and results remain under `tmp/whiteboard/consumers`.
The runner records exact URLs and viewport sizes for screenshot review. No global
browser cache or external temporary directory is used for package installation.
CI uses installed Chrome and software WebGL, matching the existing Design
consumer harness. `PLAYWRIGHT_CHANNEL` overrides the channel when explicitly set.

| Role | Executable evidence |
| --- | --- |
| Non-programmer | Installed ready example; draw, border style, rename, Undo/Redo, autosave/reload, 320px controls |
| Beginner | Exact README JavaScript recipe; React Strict Mode, SSR hydration, persistence and teardown in dev/production |
| Advanced | Host actions, typed ticket fields, compile-time and runtime rejection, clipboard, scoped subscriptions, Undo and reload |
| Expert | Two independent boards, inbound non-echo, image durability before references, journal retry, asynchronous disposal, replacement and cancellation |
| AI | `ai.ts` implements the packaged brief using public imports/declarations; typecheck, controls, metadata, Undo, read-only mode, portable export and reload |

The AI implementation is authored by the task agent, not a delegated fresh agent.
These fixtures do not measure recruited non-programmers or independent model
success rates. A successful suite proves the supplied workflows and failure
contracts are executable from installed artifacts; usability research is separate.

The library's App unit/E2E suite remains required for geometry, collaboration and
mixed 100/1,000/10,000-object budgets. This suite verifies the packaging and host
boundaries without replacing those canonical owner tests.

## Shared host keyboard acceptance

After building both App SDKs, exercise Design, Whiteboard and a native input
in one document. This separate installed-consumer check requires both archives.

```sh
yarn turbo run build:whiteboard build:design --filter=@asyra/whiteboard --filter=@asyra/design --concurrency=1
PLAYWRIGHT_CHANNEL=chrome node --test fixtures/canvas/__tests__/mixed-workspaces.test.mjs
```

Verify tool keys, changing focus while Shift is down, independent Undo,
native typing, teardown of one workspace and continued input in its peer.

## Shared customization acceptance

Run the combined product check with Chrome available on the host.

```sh
PLAYWRIGHT_CHANNEL=chrome node fixtures/canvas/verify.mjs
```

The customization tests compile both published guide examples from clean
archives, exercise native shortcut hints, command rollback, card interaction,
viewport filtering, history and replacement in the same page. For a focused
rerun after building both packages, run
`PLAYWRIGHT_CHANNEL=chrome node --test fixtures/canvas/__tests__/customization.test.mjs`.
