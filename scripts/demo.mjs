import { execFileSync } from 'node:child_process'
import './env.mjs'
process.loadEnvFile()
const db = new URL(process.env.DATABASE_URL)
if (
  db.hostname !== '127.0.0.1' ||
  db.port !== '54326' ||
  process.env.DIRECT_URL ||
  process.env.VERCEL ||
  !process.env.DEMO_PASSWORD
)
  throw Error('Demo only runs against the local Compose service')
for (const step of [
  'install --frozen-lockfile',
  'generate',
  'db:up',
  'db:migrate',
  'db:seed',
  'dev -H 127.0.0.1',
]) {
  execFileSync('npx', ['--yes', 'pnpm@11.25.0', ...step.split(' ')], { stdio: 'inherit' })
}
