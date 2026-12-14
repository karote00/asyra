// CI artifact identities are independent of publication providers.
export const ARTIFACT_APPS = Object.freeze([
  { id: 'asyra-bim', root: 'apps/asyra-bim' },
  { id: 'asyra-sim', root: 'apps/asyra-sim' },
  { id: 'asyra-design', root: 'apps/asyra-design' },
  { id: 'asyra-framework', root: 'apps/asyra-framework-site' }
])

export function validArtifactPartition(value, registry = ARTIFACT_APPS) {
  if (
    !Array.isArray(registry) ||
    !Array.isArray(value?.apps) ||
    !Array.isArray(value?.postMergeApps)
  ) {
    return false
  }

  const all = [...value.apps, ...value.postMergeApps]

  return (
    all.length === new Set(all).size &&
    all.every((id) => registry.some((entry) => entry?.id === id))
  )
}
