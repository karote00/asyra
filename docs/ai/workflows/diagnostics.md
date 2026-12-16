# Operational diagnostics

Codex renderer CPU, agent UI load, terminal log volume, dev-server CPU, test
runner CPU, browser CPU, and project runtime CPU are separate signals. Do not
infer product owner step, correctness, or runtime performance conclusions from
Codex UI CPU behavior.

Diagnostics must stay narrow and accountable:

- Store generated temporary test and diagnostic output under the main
  repository's `tmp/<task-name>/`, including logs, screenshots, recordings,
  scratch data and command-output files. In a linked worktree, resolve this
  against the main repository root, not the worktree root. Do not place these
  outputs directly in the repository root, `tmp/`, `.worktree/` or `.worktrees/`.
- Remove temporary test outputs when they are no longer needed and no process
  uses them. Preserve referenced evidence under its task directory with a
  traceable path mapping when relocating historical records; update current
  references. Never treat formal test sources or fixtures, persistent App data,
  local `.env` files or their configuration backups as disposable test output.
- Every diagnostic command must answer one explicit question.
- Command output must be proportional to that question.
- Inspect large diffs through `git diff --stat`, `git diff --name-only`, `rg`,
  and bounded `sed` ranges by default.
- In a heavily dirty worktree, use Git diff only as an inventory tool unless a
  specific current-task file must be reviewed. Prefer `git status --short`,
  `git diff --stat`, `git diff --name-only`, and
  `git diff --cached --name-status`. Do not run raw `git diff`,
  `git diff --cached`, or `git show` without explicit path limits and bounded
  context.
- When dirty files exceed 30, do not inspect large raw diffs. Build a file
  inventory first, then read only current-task files. For deleted files, inspect
  filenames only unless the user explicitly asks to audit deleted content.
- Deleted diff content is not source-of-truth. Do not use deleted code,
  historical diff hunks, or removed tests as behavior authority. Current files,
  active specifications and formal tests are the authority.
- When active specifications exist, they override historical diff
  content. Do not resurrect removed behavior from deleted files or old tests.
- Full stdout is opt-in, not the default.
- Long gate failures must be summarized first: failing test name, assertion
  error, relevant stack frame, budget summary, and artifact path.
- When a test or gate takes too long to report useful progress, pause and
  consider splitting it into smaller focused files, describe blocks, or exact
  test titles before continuing broader validation. Slow geometry or visual
  contracts must be isolated so one expensive case does not hide unrelated
  failures or waste repeated verification time.
- Performance gates must extract budget summaries instead of dumping full logs.
- Process diagnostics must use fixed-width, bounded output.
- Dev servers and test processes started by the agent must be PID-tracked.
- Extra ports must be cleaned up after use.
- Same-project port takeover is pre-authorized by the user. Verify the current
  listener PID, cwd, service version and project ownership, then replace that
  service directly without asking again, including across worktrees/tasks in
  this repository. Record the successor PID and clean up temporary ports. This
  does not authorize stopping services belonging to another project.
- Progress updates must describe the current gate, purpose, and current finding,
  not raw logs.
- If work must stop for discussion, user input, or a user-requested inspection
  checkpoint, send a system notification when the host environment supports it.
- If the user asks to inspect a milestone, notify only after the required
  evidence for that milestone is complete.
- If Codex renderer CPU spikes, stop issuing large-output commands, inspect a
  short top-CPU view, and report whether agent-started server or test processes
  are still running.

Log is evidence, not a context dump.
