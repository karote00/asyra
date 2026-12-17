# Main Branch Protection Rule

Follow the repository-wide [Git policy](../../workflows/git-commit-push-policy.md)
and [merge checks](../../workflows/git-commit-push-policy.md#before-merging)
for every task.

Verify the branch before Git operations. Work only on feature branches.
Never switch to `main`, modify files there, commit directly, push to it,
rewrite its history or delete it. If you find yourself on `main`, preserve
any existing changes and move to a feature branch before editing. Report
any violation immediately, record the incident and review agent permissions.

A protected PR merge requires explicit user authorization and all required
verification. This applies to human and agent handoffs and to every merge
interface.
