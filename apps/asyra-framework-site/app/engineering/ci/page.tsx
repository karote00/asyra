import type { Metadata } from 'next'
import { SiteFrame } from '@/components/site-frame'
import { CiWalkthrough } from '@/components/ci-walkthrough'
import { exampleFile, revision, sourceUrl } from '@/lib/ci-atlas'
import './ci.css'

const title = 'CI Atlas - Asyra Framework'
const description =
  'Explore how the Asyra repository selects checks, verifies reusable results and rejects incomplete evidence.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/engineering/ci' },
  openGraph: { title, description, url: '/engineering/ci', type: 'website' }
}

export default function CiAtlasPage() {
  return (
    <SiteFrame>
      <div className="ci-page">
        <header className="ci-intro">
          <h1>CI Atlas</h1>
          <div>
            <p>What runs when you push a change?</p>
            These workflows live in the Asyra repository and its forks. If you
            use the SDK or CLI, use this as a reference to build your own CI.
          </div>
        </header>
        <CiWalkthrough />
        <section className="ci-sources" aria-labelledby="ci-about">
          <h2 id="ci-about">Behind the examples</h2>
          <div>
            <p>
              These are local replays at revision{' '}
              <a
                href={sourceUrl('scripts/ci/acceptance/sample.mjs')}
                target="_blank"
                rel="noopener noreferrer"
              >
                {revision.slice(0, 9)}
              </a>
              . A comment edit in the Design{' '}
              <a
                href={sourceUrl(exampleFile)}
                target="_blank"
                rel="noopener noreferrer"
              >
                runtime boundary test
              </a>{' '}
              selects six checks. The second PR starts with syntax data from a
              verified base. A later edit and an unchanged push use that PR’s
              own evidence. The rejection illustrates a{' '}
              <a
                href={sourceUrl(
                  'scripts/__tests__/operations/independent-files.cases.mjs'
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                collector regression test
              </a>
              .
            </p>
            <p>
              Fork owners configure Actions, permissions and branch protection
              in their own repository. A PR submitted from a fork starts cold.
              SDK installation and CLI scaffolding do not include this pipeline.
            </p>
          </div>
        </section>
      </div>
    </SiteFrame>
  )
}
