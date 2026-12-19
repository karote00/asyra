# Asyra Skill

Asyra Skill gives your existing coding agent Asyra-specific architecture,
implementation procedures and offline references. Describe the product you want;
the host agent uses this knowledge to plan, implement and verify it with its own
model and permissions. Plugins are installation wrappers around the same Skill.
No hosted AI service, independent execution engine or API key is included.

The display name is **Asyra Skill**. Its installation identifier, folder names
and marketplace entries are **`asyra-skill`**.

### Moving from the previous identity

Versions through 0.1.11 used `asyra-agent`. Updating the old installation does not rename it. Preserve local customizations,
remove the old Skill/plugin through the installer or host that installed it,
then install `asyra-skill` using one route below. For a manually copied Skill,
remove only the old Skill folder you installed after reviewing its contents.
Do not leave both identities enabled. Refresh OpenSkills discovery with `sync`
if you used that route, and verify the loaded path in a new session.
Historical release records retain their original names.

For a product that needs an editor, describe the result in ordinary language,
for example “Add a drawing board that saves automatically.” The Skill selects
an SDK using its offline SDK overview, guides the host through integration
and checks the result in the product. Customizing a Design board stays on its
public SDK as long as its extension points cover the requested behavior.

For connected sticky notes and frames, ask for a whiteboard. The [Whiteboard guide](skills/asyra-skill/references/sdk/whiteboard/README.md) covers the local example, React and JavaScript integration, and provider ownership.

For an existing product, describe what needs to improve and what must remain
compatible. The Skill routes the host to a problem-to-capability guide covering
updates, computation, data ownership, actions, persistence and lifecycle. It
supports assessment before adoption, including recommendations to improve the
current architecture without adding Asyra. Performance benefits require measured
proof in your product; the Skill does not supply an automatic optimizer.

## Citation and reuse

See <a href="https://github.com/karote00/asyra/blob/main/CITATION.cff" target="_blank" rel="noopener noreferrer">CITATION.cff</a>
for Asyra Framework by Asa Tsai. The Skill instructions, code and examples use
<a href="https://github.com/karote00/asyra/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT</a>.
Bundled educational text and diagrams use
<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.
See the <a href="https://github.com/karote00/asyra/blob/main/docs/LICENSE.md#sharing-a-guide" target="_blank" rel="noopener noreferrer">sample credit</a> for adaptations.

## Release status and support

Download the
<a href="https://github.com/karote00/asyra/releases/tag/asyra-skill-v0.1.22" target="_blank" rel="noopener noreferrer">0.1.22 release archives</a>
for the published Skill and its checksums. GitHub installations that follow `main` load its
merged source. Verify the installed `pluginVersion` in a fresh session.

| Surface                                 | Delivery                              | What is established                                                                                    |
| --------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Codex desktop and CLI                   | Plugin or standalone Skill            | Codex CLI loaded public 0.1.22 and verified an SDK workaround migration in a clean project             |
| Claude Code                             | Plugin or standalone Skill            | Shared packaging; fresh native trials pending                                                          |
| Claude Desktop                          | Skill ZIP upload                      | 0.1.7 loading observed; user reported GitHub-to-ZIP upload/loading of 0.1.8; no complete product trial |
| Grok Build CLI                          | Standalone Skill or compatible plugin | Local 0.1.7 plugin and reference loading observed; product trials pending, free quota exhausted        |
| OpenCode 1.2.1                          | Project-local standalone Skill        | 0.1.17 selected Design and built an autosaving React board in a local registry trial                   |
| General Grok chat, Cowork, API sessions | Host-specific capabilities            | Not validated here                                                                                     |
| Cursor and Antigravity                  | Future adapter if needed              | Phase two                                                                                              |

File validation proves packaging. Actual loading proves reference access. Only
an observed product creation, fresh-conversation extension and executed checks
establish that complete development workflow for the tested host/configuration.
See `docs/ai/tools/developer-agent/support-evidence.md` in the source checkout
for versioned support evidence.
Automatic installation from the name alone has not been verified.

## Public GitHub source and local candidates

External users can obtain the source from
<a href="https://github.com/karote00/asyra" target="_blank" rel="noopener noreferrer">karote00/asyra</a>.
No maintainer worktree is required. Use the tag `asyra-skill-v0.1.22` for the published source;
`main` follows merged development. Inspect its plugin version rather than
assuming the newest GitHub Release and `main` are identical. A source checkout
contains the complete Skill at `plugins/asyra-skill/skills/asyra-skill`.

For testing the local candidate, use the local candidate checkout in the routes
below. Do not describe that private local path as a public installation source.

## Install and update with a Skill installer

For the published version, follow the [release archive instructions](#start-with-the-same-skill-everywhere). Choose OpenSkills below to follow development on `main`. Choose **one** route per product. Run these commands from your product's root
folder, with Node.js/npm and Git available. No account registration or separate
upload to an installer service is required: OpenSkills reads our public GitHub
repository. These commands install project files; they do not install Asyra
Framework dependencies or purchase model access.

### OpenSkills - agents that read AGENTS.md and can run commands

Requires Node.js **20.6.0 or newer** for the pinned installer.

```sh
npx openskills@1.5.0 install karote00/asyra/plugins/asyra-skill/skills/asyra-skill --universal --yes
npx openskills@1.5.0 sync --yes
```

Use the full Skill subdirectory above. Installing the repository root with
`--yes` can select unrelated contributor Skills. `--universal` installs into
`.agent/skills/asyra-skill/`; `sync` adds loading instructions to `AGENTS.md`.
Review that diff: sync refreshes its managed block for discovered Skills while
preserving prose outside the block. This does not make `.agent/skills/` a native
Skill discovery directory for every host. The agent must read `AGENTS.md` and
be able to run `npx openskills@1.5.0 read asyra-skill` to load the instructions.

Update the installed Skill, then refresh its discovery instructions:

```sh
npx openskills@1.5.0 update asyra-skill
npx openskills@1.5.0 sync --yes
```

### Source, updates and limitations

The version after `openskills@` pins the installer. The commands above install
the Skill from the repository's merged `main`. Read `pluginVersion` in the
installed `bundle.json` to identify the Skill version. Preserve local
customizations before an update, then start a fresh session and verify the
loaded bundle.

OpenSkills validation checks two paths. A clean product installs the public
Skill and compares its files with the reviewed public commit. A second product
uses a local Git source to update to the candidate, then checks the bundled
files, offline links, Skill loading and repeated sync of consumer instructions.
The installer report records the version and digest for each path.

These terminal routes do not install into Claude Desktop's cloud Skill settings;
use the ZIP-upload route below there. Other tools still need compatible Skill
loading or the OpenSkills command workflow. You do not need a separate copy of
the Asyra instructions for each installer.

- <a href="https://github.com/numman-ali/openskills" target="_blank" rel="noopener noreferrer">OpenSkills documentation</a>

## Start with the same Skill everywhere

Extract `asyra-skill-0.1.22.zip` from the [release archives](#release-status-and-support). Place the **entire** extracted `asyra-skill/` folder in your host’s project or personal skills directory. If using the tagged source checkout, copy `plugins/asyra-skill/skills/asyra-skill` to the same location:

| Host        | Project installation                    | Personal installation           |
| ----------- | --------------------------------------- | ------------------------------- |
| Codex       | `<product>/.agents/skills/asyra-skill/` | `~/.agents/skills/asyra-skill/` |
| Claude Code | `<product>/.claude/skills/asyra-skill/` | `~/.claude/skills/asyra-skill/` |
| Grok Build  | `<product>/.grok/skills/asyra-skill/`   | `~/.grok/skills/asyra-skill/`   |

Keep `SKILL.md`, `bundle.json` and `references/` together. Copying only SKILL.md
loses the development guides. Choose one installation route per host to avoid
an old standalone copy shadowing a plugin. Installation is an explicit user
operation; do not overwrite an existing folder without reviewing it first.

Start a new session in your product folder. Select the Skill from the host's
catalog, use `$asyra-skill` in Codex, or `/asyra-skill` for a standalone Claude
Code/Grok Build Skill. Verify the actual bundle with the prompt below.
Grok Build also documents Claude Code and personal `.agents/skills` discovery;
if you already use one of those routes, avoid making another copy.

Maintainers can export the exact same Skill into a new project-relative folder:

```sh
node scripts/developer-agent-bundle.mjs --export-skill dist/asyra-skill
```

This requires only Node.js and the canonical source files. The export generates
its guides and identity directly, without changing the maintained plugin. It
refuses an existing destination, traversal or symlinks; it does not install
anything or alter host settings. The export can be distributed as a folder or zipped with
`asyra-skill/` at its root. Future release artifacts must be generated from the
same reviewed source as the plugin package, never edited separately.

## Codex plugin

### Desktop - no terminal required

1. Open **Plugins > Add > Add a marketplace**.
2. Enter `karote00/asyra` as **Source** and `asyra-skill-v0.1.22` as the Git ref. Leave sparse paths empty.
3. Add the marketplace, select **Asyra**, find **Asyra Skill**, and install it.
   Adding the marketplace alone does not install the plugin.
4. Start a fresh conversation in your product folder and verify the bundle.

A pinned ref does not
advance when you refresh the marketplace. Inspect an existing `asyra` source
before adding another; do not assume it is replaced automatically.

### CLI

For the published version, run:

```sh
codex plugin marketplace add karote00/asyra --ref asyra-skill-v0.1.22
codex plugin add asyra-skill@asyra
```

For an unpublished local candidate, run from its checkout instead:

```sh
codex plugin marketplace add .
codex plugin add asyra-skill@asyra
```

The syntax was checked with Codex CLI 0.160.0. Use `codex --version` and
`codex plugin add --help` to check your CLI. A desktop update does not establish
the version of a separately installed CLI. Then start `codex` in the intended
product folder and invoke `$asyra-skill` in a fresh conversation.

## Claude Code plugin

Use a Claude Code version supporting plugins. In a Claude Code session, add
a checkout of tag `asyra-skill-v0.1.22` by its absolute path, then select and install the plugin:

```text
/plugin marketplace add /absolute/path/to/asyra-checkout
/plugin install asyra-skill@asyra
```

Choose the intended installation scope in the plugin panel. Follow the client's
reload instructions, or start a fresh session. Invoke
`/asyra-skill:asyra-skill`, then verify the bundle below. The namespace comes
from the plugin name followed by the Skill name.

For the merged public source, the marketplace can also be added with
`/plugin marketplace add karote00/asyra`. That tracks the
repository's selected source; it is not a promise of a pinned release version.
The `.claude-plugin/marketplace.json` catalog points to the same plugin folder
used by Codex, and both generated manifests use one release identity.

## Claude Desktop Skill upload

Download `asyra-skill-0.1.22.zip` from the [release archives](#release-status-and-support). In **Customize > Skills > Add skill > Upload skill**, upload the standalone ZIP, enable the Skill and start a new conversation.

The earlier upload trial established reference access in Claude Desktop, not local
repository editing, arbitrary command execution or GitHub self-installation.
Check the capabilities available in the actual session before requesting product
implementation. Account/client capabilities may differ; do not purchase access
merely to satisfy a packaging check.

## Grok Build

The standalone Skill installation above is the direct path. For a session-only
plugin trial, Grok Build also documents this launch flag:

```sh
grok --plugin-dir /absolute/path/to/asyra-checkout/plugins/asyra-skill
```

Open `/skills` or `/plugins` to inspect the discovered extension, select the
Asyra Skill, and verify it. A session-only plugin path is not a persistent
installation. Grok documents compatibility with Claude Code plugins and
marketplaces, so no separate Grok instruction fork or manifest is maintained.
Do not assume these instructions apply to the general grok.com chat interface.

## Verify and use

In a new session, ask:

```text
Load the installed Asyra Skill. Read bundle.json beside that exact
SKILL.md. Report both full paths, pluginVersion, and whether the bundled
references/apps/starter-app/docs/ARCHITECTURE.md exists. Use only the installed
Skill files, not the Asyra development checkout. Do not modify files.
```

Expect **0.1.22** when installing from the release archives or tag. `pluginVersion` remains the compatibility
field for the shared Skill version even in standalone installations. The record
also contains the full plugin distribution inventory; entries outside the Skill
subtree do not need to exist beside a standalone Skill. Its hashes detect drift,
not authenticity. The host's listing version alone does not prove what loaded.

Then describe your actual product, for example:

```text
Use Asyra to build a personal expense tracker in my chosen project folder.
Include monthly filters, exact totals, Undo/Redo and browser storage.
```

For an existing product:

```text
Use Asyra to add tags and combined filters to this app. Preserve existing
data and history, and test the affected behavior.
```

Ordinary product requests do not need technical installation prompts. Specify
the destination for a new project. Review and test the generated product.

## Continue developing the same product

The delivered product keeps its own `AGENTS.md`, architecture guide and real
validation commands. In a fresh conversation, open that product and describe the
next change. If the host does not discover its instructions, ask it to read
`AGENTS.md` first. Installing a Skill does not grant filesystem access or guarantee
automatic discovery in every tool. Avoid multiple stale instruction copies.

The Skill guides Asyra ownership, subscriptions, history and persistence. The
host agent still owns product implementation, general UI quality and testing.
Review what was actually built and tested; do not treat documentation access as
a correctness certificate. Technical version probes above are acceptance tools,
not the everyday way to ask for product work.

## Updates and replacement

- Installer-managed Skill: use the matching update command above in the product
  where it was installed. Avoid installing a second copy through another route.
- Manually copied standalone Skill: obtain the intended reviewed version, replace the complete
  installed Skill folder deliberately, and verify in a new session. Preserve
  local customizations separately; do not merge old and new reference files.
  There is no standalone background updater.
- Codex plugin: inspect `codex plugin marketplace list`, refresh the intended
  source with `codex plugin marketplace upgrade asyra`, and use the plugin UI
  to reinstall when necessary. Refreshing a pinned ref does not change it.
- Claude Code plugin: use `/plugin` to manage marketplace updates and installed
  plugins. Follow the host's reload/update result and verify the loaded bundle.
- Grok Build: update the selected Skill/plugin source; a `--plugin-dir` session
  reads that source. Restart the session and verify. Do not infer an automatic
  update schedule from format compatibility.

For 0.1.5 **Asyra Developer** users, uninstall that old identity and install
**Asyra Skill**. Product files and saved data do not need migration. Skill
updates do not update product dependencies. Reference package versions identify
the guide snapshot, not universal API compatibility. Do not edit plugin caches
or bundled references to conceal a stale installation.

## Maintainers and sources

`bundle.config.json` owns shared identity and Codex presentation metadata.
`skills/asyra-skill/SKILL.md` owns the host-neutral development instructions.
Generated references and both host manifests are never edited directly.

```sh
node scripts/developer-agent-bundle.mjs --write
node scripts/developer-agent-bundle.mjs --check
node --test scripts/__tests__/developer-agent-bundle.test.mjs
```

See `docs/ai/tools/developer-agent/README.md` in the source checkout for release
checks and native product acceptance. Publishing remains a separate action.

- <a href="https://learn.chatgpt.com/docs/developer-commands" target="_blank" rel="noopener noreferrer">Codex plugin and marketplace commands</a>
- <a href="https://agentskills.io/specification" target="_blank" rel="noopener noreferrer">Agent Skills specification</a>
- <a href="https://learn.chatgpt.com/docs/build-skills" target="_blank" rel="noopener noreferrer">Codex Skill discovery</a>
- <a href="https://code.claude.com/docs/en/skills" target="_blank" rel="noopener noreferrer">Claude Code Skills</a>
- <a href="https://code.claude.com/docs/en/plugins/install" target="_blank" rel="noopener noreferrer">Claude Code plugin installation</a>
- <a href="https://docs.x.ai/build/features/skills-plugins-marketplaces" target="_blank" rel="noopener noreferrer">Grok Build Skills and plugin compatibility</a>
