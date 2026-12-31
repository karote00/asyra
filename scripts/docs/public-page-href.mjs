// Pages serves a nested index.html at the directory URL. Keep manifest IDs
// and Markdown paths unchanged for source lookups and static generation.
export function publicPageHref(id) {
  return id === 'overview' ? '/docs' : `/docs/${id.replace(/\/index$/u, '/')}`
}
