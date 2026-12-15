import { browserTests } from './pull-request-policy.cjs'

export default {
  test: {
    include: [...browserTests].filter((file) => file.endsWith('.test.ts')),
    environment: 'node',
    fileParallelism: false,
    testTimeout: 0,
    hookTimeout: 0
  }
}
