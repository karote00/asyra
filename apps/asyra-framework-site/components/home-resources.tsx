import { ProductEvidenceSlider } from '@/components/product-evidence-slider'
import { DeveloperEntry } from '@/components/developer-entry'

const fieldScopeSlides = [
  {
    src: '/product-evidence/fieldscope-greenhouse-overview.webp',
    alt: 'Asyra FieldScope oblique overview of the four-bay greenhouse, crop rows, and steel frame',
    label: 'Greenhouse overview',
    width: 1440,
    height: 1174
  },
  {
    src: '/product-evidence/fieldscope-greenhouse-end-elevation.webp',
    alt: 'Asyra FieldScope end elevation of the four connected greenhouse bays and planted rows',
    label: 'Four-bay end elevation',
    width: 1440,
    height: 1174
  },
  {
    src: '/product-evidence/fieldscope-greenhouse-internal-detail.webp',
    alt: 'Asyra FieldScope aisle view with tomato fruit, leaves, and greenhouse support structure',
    label: 'Inside the tomato crop rows',
    width: 1440,
    height: 1174
  }
] as const

const simSlides = [
  {
    src: '/product-evidence/asyra-sim-workcell.webp',
    alt: 'Asyra Sim synthetic six-axis robot workcell with fixture post and table',
    label: 'Synthetic example workcell - not production equipment',
    width: 1440,
    height: 960
  }
] as const

export function HomeResources() {
  return (
    <>
      <section
        id="built-with-asyra"
        aria-labelledby="product-evidence-title"
        className="relative z-20 border-t border-[#183f35]/15 bg-[#f4f1e7] px-6 py-20 lg:px-[8vw] lg:py-28"
      >
        <div className="mx-auto max-w-[1440px]">
          <div className="grid items-center gap-10 lg:grid-cols-[.8fr_1.2fr] lg:gap-20">
            <div>
              <p className="text-[12px] uppercase tracking-[.2em] opacity-80">
                Built with Asyra
              </p>
              <h2
                id="product-evidence-title"
                className="pt-5 font-serif text-[40px] leading-[1.08] lg:text-[54px]"
              >
                See the foundation
                <br />
                at work.
              </h2>
              <p className="max-w-md pt-6 text-base leading-relaxed opacity-75">
                Asyra Design brings editable layers, app-owned tools, history
                and persistence together in a working design product.
              </p>
              <div className="mt-8 flex flex-wrap gap-6 text-base">
                <a
                  data-site-cta=""
                  href="https://design.asyra.dev/?fileId=demo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center border-b border-current pb-2"
                >
                  Try the live product ↗
                </a>
                <a
                  data-site-cta=""
                  href="/asyra-design"
                  className="inline-flex min-h-11 items-center border-b border-current pb-2"
                >
                  Read the product case →
                </a>
              </div>
            </div>
            <figure className="m-0 overflow-hidden rounded-xl border border-[#183f35]/20 bg-[#183f35] shadow-xl">
              <img
                src="/product-evidence/asyra-design-7076-product-evidence.webp"
                alt="Asyra Design with a 7,076-element editable vector drawing and its layer tree"
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                className="block h-auto w-full"
              />
              <figcaption className="px-5 py-4 text-xs text-[#f4f1e7]">
                7,076 elements. Every one remains editable.
              </figcaption>
            </figure>
          </div>
          <div className="mt-12 grid items-stretch gap-x-12 gap-y-10 border-t border-[#183f35]/20 pt-8 md:grid-cols-2">
            <article className="flex h-full flex-col items-start">
              <p className="text-[12px] uppercase tracking-[.18em] opacity-70">
                Greenhouse modeling
              </p>
              <h3 className="m-0 pt-3 font-serif text-[26px] leading-tight">
                Asyra FieldScope
              </h3>
              <p
                className="w-full pt-3 text-sm leading-relaxed opacity-70 md:min-h-[5.5rem] xl:min-h-16"
                data-testid="product-case-summary"
              >
                The same greenhouse model, shown in overview, end elevation, and
                crop-aisle views.
              </p>
              <div className="mt-4 w-full">
                <ProductEvidenceSlider
                  label="Asyra FieldScope"
                  slides={fieldScopeSlides}
                  testId="fieldscope-carousel"
                />
              </div>
              <p className="pt-4 text-base leading-relaxed opacity-80">
                Model cucumber and tomato crops in a greenhouse, with a parked
                robot concept and conservative lane and energy assessments.
              </p>
              <p className="flex-1 pt-3 text-sm leading-relaxed opacity-70">
                It does not simulate robot patrol or harvesting, physical
                dynamics, or live equipment.
              </p>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <a
                  href="https://fieldscope.asyra.dev"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center border-b border-current pb-1"
                >
                  Open Asyra FieldScope ↗
                </a>
                <a
                  href="https://github.com/karote00/asyra/blob/main/apps/asyra-fieldscope/src/domain/crop-layout.ts"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center border-b border-current pb-1"
                >
                  Crop model source ↗
                </a>
                <a
                  href="https://github.com/karote00/asyra/blob/main/apps/asyra-fieldscope/src/domain/__tests__/crop-layout.test.ts"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center border-b border-current pb-1"
                >
                  Crop layout tests ↗
                </a>
              </div>
            </article>
            <article className="flex h-full flex-col items-start">
              <p className="text-[12px] uppercase tracking-[.18em] opacity-70">
                Development checkpoint - not R0
              </p>
              <h3 className="m-0 pt-3 font-serif text-[26px] leading-tight">
                Asyra Sim
              </h3>
              <p
                className="w-full pt-3 text-sm leading-relaxed opacity-70 md:min-h-[5.5rem] xl:min-h-16"
                data-testid="product-case-summary"
              >
                A synthetic six-axis workcell with its hierarchy and inspector -
                not production equipment.
              </p>
              <div className="mt-4 w-full">
                <ProductEvidenceSlider
                  label="Asyra Sim"
                  slides={simSlides}
                  testId="asyra-sim-showcase"
                />
              </div>
              <p className="pt-4 text-base leading-relaxed opacity-80">
                Edit synthetic six-axis workcells, review robot trajectories,
                and compare geometry-analysis runs in a browser-local workbench.
              </p>
              <p className="flex-1 pt-3 text-sm leading-relaxed opacity-70">
                Analysis is not independently certified and is not for
                production or safety-critical approval.
              </p>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <a
                  href="https://sim.asyra.dev"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center border-b border-current pb-1"
                >
                  Open the workbench ↗
                </a>
                <a
                  href="https://github.com/karote00/asyra/blob/main/apps/asyra-sim/src/features/__tests__/analysis.test.ts"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center border-b border-current pb-1"
                >
                  Analysis tests ↗
                </a>
              </div>
            </article>
          </div>
        </div>
      </section>
      <section
        id="start-building"
        aria-labelledby="start-building-title"
        className="relative z-20 bg-[#e7ebdd] px-6 py-20 lg:px-[8vw] lg:py-28"
      >
        <div className="mx-auto max-w-[1440px]">
          <p className="text-[12px] uppercase tracking-[.2em] opacity-80">
            From here, into code
          </p>
          <h2
            id="start-building-title"
            className="pt-5 font-serif text-[40px] leading-tight lg:text-[54px]"
          >
            Choose your starting point.
          </h2>
          <div className="mt-10 grid gap-8 md:grid-cols-2 xl:grid-cols-4">
            <article className="border-t border-[#183f35]/30 pt-6">
              <h3 className="m-0 font-serif text-[26px] leading-tight">
                Design SDK
              </h3>
              <p className="pt-3 text-base leading-relaxed">
                Add the drawing board, layers and inspector to an existing
                product. Give the board a storage key to save drawings locally.
              </p>
              <a
                data-site-cta=""
                className="mt-5 inline-flex min-h-11 items-center border-b border-current"
                href="/docs#embed-the-design-sdk"
              >
                Embed a board →
              </a>
            </article>
            <article className="border-t border-[#183f35]/30 pt-6">
              <h3 className="m-0 font-serif text-[26px] leading-tight">
                Whiteboard SDK
              </h3>
              <p className="pt-3 text-base leading-relaxed">
                Connect sticky notes, edit labels on the canvas and drag an
                arrow segment to adjust its path. The example saves locally.
              </p>
              <a
                data-site-cta=""
                className="mt-5 inline-flex min-h-11 items-center border-b border-current"
                href="/docs#embed-the-whiteboard-sdk"
              >
                Try the whiteboard →
              </a>
            </article>
            <DeveloperEntry />
            <article className="border-t border-[#183f35]/30 pt-6">
              <h3 className="m-0 font-serif text-[26px] leading-tight">
                Design App CLI
              </h3>
              <p className="pt-3 text-base leading-relaxed">
                Create a standalone copy of Asyra Design. Edit tools and panels
                in your repository or{' '}
                <a
                  className="underline underline-offset-4"
                  href="/docs#choose-an-integration"
                >
                  compare CLI, SDK and React options
                </a>
                .
              </p>
              <a
                data-site-cta=""
                className="mt-5 inline-flex min-h-11 items-center border-b border-current"
                href="/docs/start/create-design-app"
              >
                Create a design app →
              </a>
            </article>
          </div>
          <nav
            aria-label="Framework resources"
            className="mt-12 border-y border-[#183f35]/30 bg-[#dce3d3] px-5 py-4 sm:px-6 lg:mt-16 lg:flex lg:items-center lg:justify-between lg:gap-8"
          >
            <h3 className="m-0 font-serif text-[22px] leading-tight">
              Framework resources
            </h3>
            <ul className="m-0 mt-2 list-none p-0 sm:flex sm:flex-wrap sm:gap-x-6 lg:mt-0">
              <li>
                <a
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                  href="/docs#generic-starter-source"
                >
                  Generic Starter source →
                </a>
              </li>
              <li>
                <a
                  data-site-cta=""
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                  href="/docs/start/custom-composition"
                >
                  Framework composition guide →
                </a>
              </li>
              <li>
                <a
                  data-site-cta=""
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                  href="/atlas"
                >
                  Runtime Atlas →
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </section>
    </>
  )
}
