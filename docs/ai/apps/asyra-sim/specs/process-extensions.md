# Local process extensions

Use [the public process types](../../../../../apps/asyra-sim/src/extensions/process.ts)
and [the installation list](../../../../../apps/asyra-sim/samples/process-extensions.ts).
This is trusted source composition. Add a reviewed module to your local
installation list before building the App. Keep private source and measurements
in your own checkout. The App and its module Worker import that same list.
A project file only selects installed identifiers. It cannot load modules.

A local developer can extend the list with a constant-rate solver.

```ts
import type { ProcessExtension } from '../src/extensions/process'

export const referenceBath = {
  kind: 'solver',
  key: 'reference-bath@1',
  title: 'Reference bath',
  conditions: 'Synthetic 100 nm/min for an isotropic oxide front.',
  rate: () => 100
} satisfies ProcessExtension
```

Include this object in the default export of the installation list. Rebuild,
then select **Flow**, **Equipment and methods**, **Etch solver** and
**Apply flow**. With the same fully open mask, no rate variation and 60.00 s
of bath time, the front travels 100.00 nm. Check the probe and compare a
retained run using the supplied rate ceiling. That front travels 85.00 nm
when the input rate is at least 85.00 nm/min. Both cases are synthetic.

## Method contracts

Use a unique lowercase hyphenated identifier and a positive integer version
after `@`. Change the version when the behavior changes. Provide a short
title and describe supported conditions. All functions must be deterministic,
synchronous, bounded and independent of browser state. They execute as trusted
application code, including in local inspection. Never install untrusted input.

| Kind | Contract |
| --- | --- |
| Equipment, material, solver | Transform the local removal rate in that order. Inputs include wafer position and usable radius in mm, initial oxide in nm and rate in nm/min. Each output must be finite, positive and at most 1,000 nm/min. |
| Operation | Choose a supported transition and a dimensionless effectiveness factor. For example a 50% rate for 40.00 s advances an isotropic front by 20.00 s of equivalent travel. Coat, rinse, strip and measure have unit factor. |
| Measurement | Convert a local file into the [wafer CSV](../../../../../apps/asyra-sim/src/analysis/wafer/measurement-map.ts) format. The recipe retains the canonical rows. Text pasted into the CSV box already uses that format. |
| Calibration | Receive training sites, usable radius and a copy of the default fit. Return a spatial rate field with center, edge and directional terms. The supplied adapter requires enough independent training sites for the initial fit. |
| Validation | Evaluate predicted minus observed thickness in nm on held-out sites. A failed check excludes that study from the feasible set. A custom check or fit needs a measurement map before search. |

Use **Recipe** to load a wafer map, reserve a wafer or mark dedicated check
rows, inspect the reference fit and apply it. **Results** shows the selected
method chain and its check errors. A small error on the supplied rows alone
does not establish production accuracy. Raw data, projects and private methods
stay local unless deliberately shared.

The current material model is a single positive resist over oxide on silicon.
The solver supplies a static die rate to the isotropic profile model. The
execution path does not simulate bath flow, arbitrary material deposition,
swelling, or equipment motion. The CLI and embedded product SDK remain future
delivery work.

## Reproducing the boundary

The two TypeScript files linked at the top can be used together in a separate
directory with their relative paths preserved. The public contract has no
imports. Copy only those two files for this check. With the project's existing
TypeScript compiler, run `tsc --strict --target es2022 --module esnext
--moduleResolution bundler --outDir build samples/process-extensions.ts`.
The installation list imports only types. Its compiled module contains the
seven synthetic implementations. Never send a build containing private
implementations to a third party without the owner's permission.

Each file adapter declares a display format and a file picker accept string.
For TSV use a tab between every column in the wafer template. The editor
converts files to CSV before analysis. Select **Flow** to choose methods,
then **Recipe** to apply the wafer field. Each completed custom study freezes
its applicable conditions, cumulative time multipliers, fit count, check
errors and validation outcome. A cancelled search retains its completed
trials without claiming an optimum. A solver cannot be restored from data.

The focused program test compares an unchanged developed mask, a uniform
100 nm/min reference and the 85 nm/min ceiling at the same 60.00 s of
exposure to the bath. Starting from 500 nm of oxide with zero rate variation,
the remaining thicknesses are 400 nm and 415 nm. The browser test uses five
training sites and a sixth check site. Its observed 415 nm differs from
the 400 nm prediction by a signed error of −15 nm. The 10 nm acceptance
rule rejects the run, including after reopening. These are synthetic checks.
