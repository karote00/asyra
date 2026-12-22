export const stations = {
  desk: {
    title: 'Local delivery',
    lead: 'Check the candidate before it leaves the worktree.',
    rows: [
      [
        'Select',
        'Compare the branch with its target. Run affected source checks and select local browser scenarios. Keep a receipt even for an empty selection.'
      ],
      [
        'Audit',
        'Scan direct and transitive dependencies. Direct findings and scanner failures block delivery. Preserve indirect-only findings in the report.'
      ],
      [
        'Deliver',
        'Routing changes require all 16 local proof dimensions. Bind delivery to the clean commit, target, branch and previous remote tip. The pre-push hook reopens the evidence.'
      ],
      [
        'Before merge',
        'Fetch both tips again and verify the exact local E2E result. The hosted check cannot certify a local browser run.'
      ]
    ],
    files: [
      'scripts/local-validation.mjs',
      'scripts/ci/delivery-policy.mjs',
      'scripts/git-hooks/pre-push'
    ]
  },
  plan: {
    title: 'Impact planner',
    lead: 'A ready PR gets one source plan for its current merge tree.',
    rows: [
      [
        'Admit',
        'A ready PR can run on open, push, reopen or a switch from draft to ready. New runs cancel unfinished work on that PR. Verify the live head, base, merge commit and attempt.'
      ],
      [
        'Resolve',
        'Compare inventories. Follow dynamic and static dependencies, reverse consumers, file membership, configuration, tools and prerequisite builds. Preserve every obligation.'
      ],
      [
        'Select',
        'Check prior evidence. A passive data import can avoid a server build. The executable server consumer retains its entire dependency chain.'
      ],
      [
        'Dispatch',
        'Group operations by remaining cost and dependencies. Emit the plan, resource hints and verification runtime. An empty matrix still goes to validation.'
      ]
    ],
    files: [
      '.github/workflows/main.yml',
      'scripts/ci/planning/plan.mjs',
      'scripts/ci/hosted/request.mjs',
      'scripts/ci/planning/impact.mjs',
      'scripts/ci/planning/dispatch.mjs'
    ]
  },
  pool: {
    title: 'Isolated workers',
    lead: 'The matrix spends capacity on unfinished work.',
    rows: [
      [
        'Four at a time',
        'At most four matrix jobs run concurrently. Workers check the plan and resources before executing their group. Large test groups get a longer outer job guard.'
      ],
      [
        'Prepare',
        'Batch immutable Git reads. Prepare at most four independent API requests and three archive downloads concurrently per batch. Use only verified builds and installations.'
      ],
      [
        'Runtime',
        'Verify the pinned Linux x64 distribution on each runner. If the exact toolchain is absent, download and verify it in that job. No runner shares its writable installation.'
      ],
      [
        'Isolate',
        'Each job activates a private Node 24.22.3 environment. Each operation receives its declared inputs, mounts, tools and writable areas. Child commands receive no GitHub token.'
      ],
      [
        'Report',
        'Record launches, input reads, material effects and timings. Workers upload attempt-specific evidence. Only the independent validator can certify results.'
      ]
    ],
    files: [
      'scripts/ci/execution/group.mjs',
      'scripts/ci/hosted/jobs.mjs',
      'scripts/ci/hosted/node-runtime.sh'
    ]
  },
  verify: {
    title: 'Independent validation',
    lead: 'The required GitHub check is named validate.',
    rows: [
      [
        'Reopen',
        'On its own runner the collector checks job status, plan identity, worker groups and evidence. Failed upstream work blocks success.'
      ],
      [
        'Reconcile',
        'Verify every required result and prerequisite. Check launch identities, object reads, installations, builds and file observations. Reject duplicate, foreign or incomplete results.'
      ],
      [
        'Zero workers',
        'An empty plan must prove every work list is empty. A fully reused plan must prove its originals, including planner inputs. Both go through the collector.'
      ],
      [
        'Publish',
        'Recheck the live PR, main tip and workflow attempt. Only the collector publishes successful source evidence. Asyra requires an up-to-date base and a passing validate check. Merge is a separate decision.'
      ]
    ],
    files: [
      'scripts/ci/hosted/request.mjs',
      'scripts/ci/execution/accept.mjs',
      'scripts/ci/hosted/receipts.mjs'
    ]
  },
  main: {
    title: 'Main integration',
    lead: 'A push to main advances a separate integration checkpoint.',
    rows: [
      [
        'Scope',
        'Walk first-parent changes since the last successful checkpoint. A merged PR must prove the same starting base and final tree. Recompute any uncovered span from source.'
      ],
      [
        'Select consumers',
        'Combine affected production applications. Run production artifact checks for those consumers. When the list is empty, the job is intentionally skipped.'
      ],
      [
        'Checkpoint',
        'Scope publishes a material index. The checkpoint has no repository permissions. It requires successful scope, plus a skipped job for an empty selection or passing artifact tests for a nonempty selection.'
      ],
      [
        'Feed the next plan',
        'An exact, verified checkpoint can offer syntax and eligible material pointers. The next request independently checks the origins before accepting hits.'
      ]
    ],
    files: [
      '.github/workflows/main-integration.yml',
      'scripts/ci/main-integration.mjs',
      '.github/workflows/production-artifacts.yml'
    ]
  },
  proof: {
    title: 'Evidence and reuse',
    lead: 'Each result retains its own producer and input lifetime.',
    rows: [
      [
        'Same PR',
        'Reuse original results, syntax and eligible materials. Executable parser packages must come from an original install on this PR. Match policy, environment, paths, modes, inputs, producer and attempt. Forwarding a hit cannot renew it.'
      ],
      [
        'Per-file rules',
        'Only reviewed independent predicates can run partially. Preserve control inputs and membership, including JSON. Verify every fresh read and inherited key. Cross-file checks retain all inputs.'
      ],
      [
        'Across PRs',
        'An exact main checkpoint can provide syntax data and eligible build or installation material. No other PR can supply its verdict or executable parser.'
      ],
      [
        'Invalidation',
        'PRs from forks and reruns start cold. Ambiguous history prevents reuse. Missing optional inputs can trigger fresh work during planning. Missing required proof during validation blocks acceptance.'
      ]
    ],
    files: [
      'scripts/ci/planning/file-results.mjs',
      'scripts/ci/hosted/planner-inputs.mjs',
      'scripts/ci/hosted/main-materials.mjs',
      'scripts/ci/planning/history.mjs',
      'scripts/ci/hosted/material-origins.mjs',
      'scripts/__tests__/operations/independent-files.cases.mjs'
    ]
  },
  schedule: {
    title: 'Scheduled regression',
    lead: 'Scheduled coverage is independent of PR work.',
    rows: [
      [
        'Taipei time',
        'Daily at 05:00 covers App, SDK and Preset regression. Sunday at 00:00 runs the broader Framework and full regression. A verified scheduled weekly run on the same main commit and Taipei date may cover the daily run.'
      ],
      [
        'Fan out',
        'Select source groups, workspaces, Design E2E, production artifacts, FieldScope profiles, BIM browser shards and landmarks. Non-daily source runs also exercise command fixtures.'
      ],
      [
        'GPU lane',
        'BIM performance requires main, the GPU switch and an eligible daily, weekly or release selection. It uses a self-hosted GPU runner.'
      ],
      [
        'Verify',
        'Check required results and expected exclusions, including the Design functional, collaboration and render-contract suites.'
      ]
    ],
    files: [
      '.github/workflows/daily.yml',
      '.github/workflows/weekly.yml',
      '.github/workflows/scheduled.yml',
      'scripts/ci/e2e/schedule.mjs',
      '.github/workflows/source-schedule.yml',
      '.github/workflows/fieldscope-profile.yml',
      '.github/workflows/production-artifacts.yml',
      '.github/workflows/e2e.yml'
    ]
  },
  manual: {
    title: 'Manual dispatch',
    lead: 'Regression and publishing have separate entry points.',
    rows: [
      [
        'Choose coverage',
        'Request daily, weekly, full or release validation through the scheduled workflow. Explicit runs keep their own selection. Only scheduled daily jobs can use prior weekly coverage.'
      ],
      [
        'Browser suites',
        'Design browser checks can run on demand. Admission selects functional, collaboration and render suites. PR CI remains browser-free.'
      ],
      [
        'Production publishing',
        'Apps, Design, BIM, FieldScope, Sim and the website have manual publishing entry points. Cloudflare workflows audit dependencies and verify builds before publishing. A main checkpoint or release validation never triggers deployment.'
      ]
    ],
    files: [
      '.github/workflows/scheduled.yml',
      '.github/workflows/e2e.yml',
      '.github/workflows/cloudflare-app-delivery.yml',
      '.github/workflows/site-cloudflare.yml',
      '.github/workflows/app-cloudflare.yml',
      '.github/workflows/design-cloudflare.yml',
      '.github/workflows/bim-cloudflare.yml',
      '.github/workflows/fieldscope-cloudflare.yml',
      '.github/workflows/sim-cloudflare.yml'
    ]
  }
} as const

export type Station = keyof typeof stations
