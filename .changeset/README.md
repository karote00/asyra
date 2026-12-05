# Package Version Preparation

Use Changesets when preparing a release for the allowlisted Framework packages
under `packages/*` or the independently versioned `@asyra/flow-inspector` tool.
A change to any Framework member advances every package in its fixed group
to the same exact version. Keep that group aligned with the Framework
allowlist. Run the version step with Framework inputs isolated from other
release owners, then check the inventory with `yarn release:records` and
validate the packed artifacts.

Root, private app, create-app CLI and generated-template versions follow their
respective owners in
[Release Version Topology](../docs/ai/framework/rules/release-version-topology.md).

Plan closeout writes the owner's `unreleased.md`. Those decision streams supply
project release updates. Changelog generation is disabled in Changesets.
