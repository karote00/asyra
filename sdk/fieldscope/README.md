# FieldScope scene SDK

Use the TypeScript package in Vite with the matching Asyra Preset and render engine.
This workspace is a candidate. It is excluded from public publishing.
The application and packed consumers use the same explicit exports.

```ts
import { SiteGeometry, buildSiteMeshes, readFarm, writeFarm, DEFAULT_CONFIGURATION } from '@asyra/fieldscope'

const document = await writeFarm(DEFAULT_CONFIGURATION)
const configuration = await readFarm(document)
const owner = new SiteGeometry()
const scene = owner.prepareScene(configuration, buildSiteMeshes(configuration, owner))
```

A farm document carries metres in a Y-up frame, validated dimensions, ordered
strips and an exact generator revision. The generator fixes the existing seeds.
Increment the generator identity when changing topology, placement, or seeding.
The digest detects changed canonical input. It does not authenticate its author.
Keep prepared meshes, leaf sources, and geometry references in memory.
Use the scene only while its owner reports it current. Release the owner on teardown.
Camera and layer changes project an existing scene. Rebuild after configuration
commits. A consumer owns its session and does not modify the source buffers.
