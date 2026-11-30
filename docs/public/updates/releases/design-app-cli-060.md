# Design App CLI 0.6.0

Use the [Design App quickstart](../../start/create-design-app.md) to create a project with Node.js 24. The public npm artifact was installed into a clean project and tested through drawing, Undo/Redo and reload.

```release-summary
{
  "id": "design-app-cli-060",
  "owner": "create-asyra-design-app",
  "channel": "npm",
  "status": "verified",
  "previous": null,
  "target": {
    "sourceSha": "d7d7752e62153b743c4504b700532002b653254b",
    "version": "0.6.0",
    "integrity": "sha512-utS4PnoU6YO1cUMUwuKcBC5sKQ9gEHWew3MQHkC5HU69ncDLNwt7/l8eDDA+EjzjLnTtqt8V/eU4cmX54w0hFw=="
  },
  "requires": [],
  "evidence": [
    "https://registry.npmjs.org/create-asyra-design-app/0.6.0",
    "https://github.com/karote00/asyra/pull/383"
  ],
  "changes": [
    {
      "change": "editable-design-project",
      "summary": "Create an editable Design App with published Framework and Knowledge dependencies.",
      "impact": "no-action",
      "reason": "Generating a project creates a new directory. Existing generated projects keep their own source.",
      "guides": []
    }
  ],
  "guideHashes": {},
  "boundary": "First verified Design App CLI entry in this history."
}
```

## Canonical sources

- [CLI manifest](../../../../create-app/asyra-design/package.json)
- [Template guide](../../../../create-app/asyra-design/template/README.md)
