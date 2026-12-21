import { spawnSync } from 'node:child_process'
const cases = [
  'continuous editing',
  'formatted editing',
  'inline document',
  '10k-line',
  'sidebar selection',
  'linked Markdown switches',
  'Orca-style',
  'no form',
  'new tree',
  'compact rail',
  'direct wire',
  'snap guides',
  'multi-card',
  'card copies',
  'ordinary HTML preview',
  'pinch through',
  'live web zoom',
  'Markdown search',
  'browser transfer',
  'inline focus',
]
const run = spawnSync(
  process.execPath,
  [
    '--test',
    '--test-concurrency=1',
    '--test-name-pattern=' + cases.join('|'),
    'tests/browser/*.test.mjs',
  ],
  { stdio: 'inherit', env: { ...process.env, THINKSHAPER_BROWSER: 'webkit' } },
)
if (run.error) throw run.error
process.exitCode = run.status ?? 1
