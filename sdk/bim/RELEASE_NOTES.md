# Local candidate 0.1.0-alpha.0

The local tarball includes the native editor, custom element, optional React
19 adapter, TypeScript declarations, scoped CSS and WebGPU workspace.
Use a bundler that can serve the installed JavaScript and stylesheet assets.
The Vite fixture exercises both development and production.

From the repository root, run:

```sh
yarn build:sdk:bim
yarn test:e2e:sdk:bim
cd sdk/bim
npm pack --ignore-scripts
```

The workspace is private. No public registry version is implied. The React
entry requires React 19 and React DOM 19 supplied by the host. Plain
JavaScript hosts can use the main entry without React imports. Serve over
HTTPS or loopback and allow same-origin module and stylesheet loading.
