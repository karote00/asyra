<!-- Generated from docs/public/start/install-skill.md; edit the source and regenerate. External links may describe a newer revision. -->

# Install Asyra Skill in your product

Use this guide to install the Skill in an existing project, confirm which version your agent loaded and try it on an autosaving board.

## Use Asyra Skill with your coding agent

Asyra Skill supplies shared development instructions and maintained reference
guides to your existing coding agent. Plugins provide tool-specific installation
wrappers around the same Skill. See the
<a href="https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md" target="_blank" rel="noopener noreferrer">Asyra Skill installation guide</a> for
installation paths and host validation status.
The host agent owns reasoning, implementation and verification. This development
Skill is separate from the optional in-app `@asyra/ai-agent-runtime`.

## Install and update in your product

Download the <a href="https://github.com/karote00/asyra/releases/tag/asyra-skill-v0.1.22" target="_blank" rel="noopener noreferrer">0.1.22 release archives and checksums</a>. For a standalone installation, extract the complete `asyra-skill/` folder from `asyra-skill-0.1.22.zip` into your host's project skills directory. For Codex, use `.agents/skills/`. For Claude Desktop, upload the standalone ZIP directly. The release also includes the plugin ZIP and SHA256SUMS.

Start a new session and verify that the loaded `bundle.json` reports `pluginVersion` **0.1.22**.

### OpenSkills

Choose this route to follow the development branch. OpenSkills installs from GitHub main and can load a newer candidate. Run the commands from your product root with Git and Node.js **20.6.0 or newer**.

For agents that read `AGENTS.md` and can execute shell commands:

```sh
npx openskills@1.5.0 install karote00/asyra/plugins/asyra-skill/skills/asyra-skill --universal --yes
npx openskills@1.5.0 sync --yes
```

This installs into `.agent/skills/asyra-skill/`. Sync adds the loading workflow
to `AGENTS.md`; review its changes. Existing prose outside the managed block is
preserved. The host loads the Skill through `npx openskills@1.5.0 read asyra-skill`;
that directory alone does not guarantee native discovery in every AI tool.
Target the complete subdirectory above to avoid installing contributor Skills.

To update later:

```sh
npx openskills@1.5.0 update asyra-skill
npx openskills@1.5.0 sync --yes
```

### Moving from the old name

If you installed `asyra-agent`, preserve any customizations and remove it with
its original installer or host before installing `asyra-skill`. Updating the old
identity does not rename it. Use one installation route and start a fresh session.

### Confirm what your agent loaded

Start a fresh session in the product and ask:

```text
Load the installed Asyra Skill. Read bundle.json beside that exact SKILL.md.
Report both full paths, pluginVersion and whether the bundled
references/apps/starter-app/docs/ARCHITECTURE.md exists. Use only the installed
Skill files. Do not modify files.
```

The command pins the OpenSkills installer. The GitHub source follows main. Run the update command explicitly when you want to refresh it. Choose one installation route per project and keep local customizations separately. Claude Desktop's cloud settings
still use the <a href="https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md#claude-desktop-skill-upload" target="_blank" rel="noopener noreferrer">Skill ZIP-upload route</a>.

## Add a board to an existing product

After installation, open a new conversation in the product and ask:

```text
Add a drawing board that saves automatically.
```

For a React product, the agent should reuse the app's Design SDK or add it on first use, then give the board a stable storage key. Updating the Skill leaves the app's SDK version in the team's control. Draw a shape, wait for the local save and reload the page to verify the result. For a board with sticky notes, arrows and frames, ask for those explicitly and use the [Whiteboard archive and quickstart](../index.md#embed-the-whiteboard-sdk). To write the Design component yourself, follow [Embed the Design SDK](../index.md#embed-the-design-sdk).

## Next

- [Extend your app with an AI coding agent](extend-with-ai.md).
- [Assess an existing product](assess-an-existing-product.md) before adopting new architecture.

## Canonical sources

- <a href="https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md" target="_blank" rel="noopener noreferrer">Skill installation and host support</a>
