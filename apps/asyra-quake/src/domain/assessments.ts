import type { Site } from './district'

interface Assessment {
  summary: string
  note: string
  question: string
}

// These fictional file excerpts are fixed during the exercise. Never infer a
// report, a safety rating or a municipal decision from a model or a checklist.
export const assessments: Record<Site['id'], Assessment> = {
  A: {
    summary: 'Initial review recommends a detailed assessment',
    note: 'The file includes an initial review. The follow-up report is missing.',
    question:
      'How can the owners arrange a detailed assessment and confirm the required documents?'
  },
  B: {
    summary: 'Detailed review recommends retrofit planning',
    note: 'The report flags the ground floor for review. No completed work is on file.',
    question:
      'Who can review the retrofit proposal with the residents and explain the next steps?'
  },
  C: {
    summary: 'No assessment on file',
    note: 'Only the construction record is available. The year and material cannot establish seismic capacity.',
    question:
      'Which documents and professional evaluations should we arrange next?'
  },
  D: {
    summary: 'Follow-up inspection requested',
    note: 'The school has a maintenance log. The latest inspection outcome is missing.',
    question: 'Where can the school obtain the most recent inspection record?'
  }
}

export function questionsFor(site: Site) {
  return [
    'What screening records are available for this property?',
    assessments[site.id].question,
    'What support is currently available locally?'
  ]
}
