export function toolingSelectors(files, providers, json) {
  const manifests = [...providers.values()].map((row) => row.manifest)

  const groups = () => json('package.json').workspaces

  const generators = manifests
    .filter((file) => file.startsWith('create-app/'))
    .map((file) => file.split('/')[1])

  function agentFolder() {
    const bundles = json('.agents/plugins/marketplace.json')
      .plugins.filter((entry) => entry.source.source === 'local')
      .map((entry) => entry.source.path.replace(/^\.\//, '') + '/')
      .filter((dir) => files.includes(dir + 'bundle.config.json'))

    if (bundles.length !== 1) {
      throw new Error('Ambiguous developer bundle')
    }

    const [folder] = bundles

    return folder
  }

  return {
    agentRoot: () => [agentFolder().slice(0, -1)],

    agentSkills: () => [agentFolder() + 'skills'],

    rootAndWorkspaces: () => ['package.json', ...manifests],

    workspaceManifests: () => manifests,

    workspaceGroups: () =>
      groups()
        .filter((glob) => glob.endsWith('/*'))
        .map((glob) => glob.slice(0, -2)),

    workspaceVersions: () =>
      manifests.filter((file) => /^(apps|packages)\//.test(file)),

    generatorBins: () =>
      generators.map((slug) => 'create-app/' + slug + '/bin/index.js'),

    generatorMetadata: () =>
      generators.flatMap((slug) => [
        'release-configs/' + slug + '.json',
        'create-app/' + slug + '/template/package.json'
      ]),

    sdkReleaseConfigs: () =>
      manifests
        .filter((f) => f.startsWith('sdk/'))
        .map((file) => 'release-configs/sdk/' + file.split('/')[1] + '.json'),

    retainedAppEvidence: () =>
      Object.keys(
        json('scripts/__tests__/fixtures/retained-app-update-evidence.json')
      ),

    profileEntries: () =>
      json('scripts/ci-relationships.json').repositoryScriptGroups
        .productProfiles.patterns,

    contributionGuides: () =>
      files.filter((f) => /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(f)),

    agentBundle: () => {
      const folder = agentFolder()

      return [
        ...files.filter((f) => f.startsWith(folder)),
        ...json(folder + 'bundle.config.json').documents,
        '.agents/plugins/marketplace.json',
        '.claude-plugin/marketplace.json',
        'docs/public/generated/package-reference.json',
        'sdk/design/package.json',
        'sdk/simulation/package.json',
        'sdk/whiteboard/package.json',
        'sdk/sdk-components/package.json'
      ]
    }
  }
}
