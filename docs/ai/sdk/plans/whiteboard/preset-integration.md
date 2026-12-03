# Whiteboard SDK integration with Asyra

Scope this follow-up to the Whiteboard SDK flow and its App workspace. Keep
the standalone editor, schema, existing defaults, package version and public
entry points. Exclude publication, website changes and vector editing.

1. Workspace and bindings. Use the Design workspace pattern. The SDK binds
   the same-document canvas with the public Canvas SDK. The App starts its existing
   Core renderer on that target, observes size once and owns session disposal.
   Prove failure cleanup, resize, replacement and awaited teardown.
2. Adapters and presentation. Route permission changes through the App and
   return completion. Validate and compose native tool and inspector sections.
   Project field values from Core UI Context for custom controls without
   rescanning nodes. Exercise mixed values, history and replacement.
3. Package and journeys. Typecheck the workspace entry. Verify Canvas inclusion
   and isolated output before promoting the build. Run App tests, Chrome E2E,
   installed consumer tests for all five roles, type, build and repository gates.
   Review screenshots and the two Inspector flows against the same source.

4. Direct workspace mounting for Whiteboard and Design. Replace nested documents
   with an open shadow root per mount and instantiate the existing bundled App
   factory once per session. Keep assets module-scoped. Scope Asyra keyboard
   admission to the watched root, preserving standalone behavior. Verify host
   and sibling input, CSS, focus, history, resize, failure recovery, disposal,
   reparenting and installed consumers. No iframe option or fallback.
