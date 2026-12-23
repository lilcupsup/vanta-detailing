import 'dotenv/config'
import { dispatch } from '../src/server/jobs'
import { db } from '../src/server/db'
import { setTimeout as sleep } from 'node:timers/promises'
try {
  do {
    console.log(await dispatch())
    if (process.argv.includes('--once')) break
    await sleep(30000)
  } while (true)
} finally {
  await db.$disconnect()
}
