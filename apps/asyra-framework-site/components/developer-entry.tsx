export function DeveloperEntry() {
  return (
    <section
      id="build-with-ai"
      aria-labelledby="developer-entry-title"
      className="border-t border-[#183f35]/30 pt-6"
    >
      <div>
        <h3
          id="developer-entry-title"
          className="m-0 font-serif text-[26px] leading-tight"
        >
          Asyra Skill
        </h3>
        <p className="max-w-2xl pt-3 text-base leading-relaxed opacity-75">
          Ask your existing AI coding agent to add an autosaving board. The
          Skill helps it choose the SDK and test the integration in your
          project.
        </p>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a
          href="https://github.com/karote00/asyra/blob/main/plugins/asyra-skill/README.md"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-full bg-[#183f35] px-6 py-3 text-[#f4f1e7]! focus-visible:outline-[#183f35]!"
        >
          Get Asyra Skill ↗
        </a>
        <a
          href="/docs/start/extend-with-ai"
          className="inline-flex min-h-11 items-center border-b border-current pb-2"
        >
          Build with AI guide →
        </a>
      </div>
    </section>
  )
}
