export function validate(env) {
  if (!env.VERCEL) return
  for (const key of ['APP_URL', 'AUTH_SECRET', 'DATABASE_URL'])
    if (!env[key]) throw Error('Missing ' + key)
  if (!env.APP_URL.startsWith('https://') || new URL(env.APP_URL).origin !== env.APP_URL)
    throw Error('Set APP_URL to a canonical HTTPS origin')
  if (
    env.AUTH_SECRET.length < 32 ||
    env.DEMO_PASSWORD ||
    ['127.0.0.1', 'localhost'].includes(new URL(env.DATABASE_URL).hostname)
  )
    throw Error('Local or incomplete Vercel configuration')
  if (env.TELEGRAM_BOT_TOKEN && (!env.CRON_SECRET || !env.TELEGRAM_SECRET || !env.TELEGRAM_BOT_NAME))
    throw Error('Incomplete Telegram configuration')
  if (Boolean(env.MAIL_FROM) !== Boolean(env.SMTP_URL)) throw Error('Incomplete SMTP configuration')
}
validate(process.env)
