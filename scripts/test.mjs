import 'dotenv/config'
import { execFileSync } from 'node:child_process'
const db = new URL(process.env.TEST_DATABASE_URL ?? '')
if (
  db.hostname !== '127.0.0.1' ||
  db.port !== '54327' ||
  db.pathname !== '/vanta' ||
  new URL(process.env.DATABASE_URL).port === db.port
)
  throw Error('Tests require a separate local VANTA PostgreSQL instance on 54327')
Object.assign(process.env, {
  DATABASE_URL: db.href,
  DIRECT_URL: db.href,
  APP_URL: 'http://localhost:3207',
  VANTA_E2E: '1',
  SMTP_URL: '',
  TELEGRAM_BOT_TOKEN: '',
  TELEGRAM_SECRET: '',
  TELEGRAM_BOT_NAME: '',
  BLOB_READ_WRITE_TOKEN: '',
  DEMO_PASSWORD: 'Local-test-pass-264',
})
const run = (bin, ...args) => execFileSync(bin, args, { stdio: 'inherit' })
run('docker', 'compose', 'up', '-d', '--wait', 'testdb')
run('prisma', 'migrate', 'deploy')
run('tsx', 'prisma/seed.ts')
if (process.argv[2] === 'e2e') run('playwright', 'test')
else run('vitest', 'run', 'tests/db', '--no-file-parallelism')
