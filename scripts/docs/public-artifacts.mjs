export const serializeJson = (value) => `${JSON.stringify(value, null, 2)}\n`

export function checkArtifact(relativePath, actual, expected) {
  if (actual !== expected) {
    throw new Error(
      `${relativePath} is stale. Regenerate public documentation.`
    )
  }
}
