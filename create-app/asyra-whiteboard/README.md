# Create Asyra Whiteboard

Use Node.js 24.x and a new directory name. With the CLI installed, run the following commands.

```sh
create-asyra-whiteboard my-board --package-manager=npm
cd my-board
npm start
```

Open the address printed by the CLI. Set `APP_URL` in the generated project's
`.env` to choose another local port. Run `npm test` and `npm run build` to
verify your changes.

Choose npm, yarn or pnpm. Omit the package manager for an interactive prompt.
Pass `--no-install` to install separately. The editable project consumes
versioned Asyra packages. The local room service uses the project's own
`.local` directory. Keep it and the local environment out of version control.
