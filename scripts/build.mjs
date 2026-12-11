import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const result = spawnSync(
  process.execPath,
  [
    fileURLToPath(new URL('../node_modules/@rspack/cli/bin/rspack.js', import.meta.url)),
    'build',
    '-c',
    'rspack.config.ts',
  ],
  {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  }
)
process.exit(result.status ?? 1)
