import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
if (!fs.existsSync('.env')) {
  let data = fs.readFileSync('.env.example', 'utf8')
  for (const name of ['DB', 'AUTH', 'CRON', 'DEMO'])
    data = data.replaceAll('__' + name + '__', randomBytes(name === 'DEMO' ? 10 : 32).toString('hex'))
  fs.writeFileSync('.env', data, { flag: 'wx', mode: 0o600 })
  console.log('Created .env')
}
