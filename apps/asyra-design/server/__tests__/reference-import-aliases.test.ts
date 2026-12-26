import { it, vi } from 'vitest'
import {
  referenceImportCases,
  verifyReferenceImport
} from './reference-import-fixture'

vi.mock('../../src/contexts', () => ({ default: {} }))

it.each(referenceImportCases(['b', 'c']))(
  'delivers the recorded complete import purpose through the host for %s',
  verifyReferenceImport
)
