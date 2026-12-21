// The planner and the collector enforce the same sites. Verifying the
// resulting records never requires loading the TypeScript parser.
export function requireCases(file, cases) {
  if (
    !cases?.length ||
    cases.some(
      (site, i) => site.invalid || (i && cases[i - 1].last >= site.line)
    )
  ) {
    throw new Error(
      'Unverified Vitest registration - ' +
        file +
        ' - ' +
        cases?.find((s) => s.invalid)?.line
    )
  }

  return cases
}
