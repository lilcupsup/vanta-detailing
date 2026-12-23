import nodemailer from 'nodemailer'
import { mkdir, writeFile } from 'node:fs/promises'
export async function mail(to: string, subject: string, url: string) {
  if (process.env.VERCEL_ENV === 'preview') return
  if (process.env.SMTP_URL && process.env.MAIL_FROM) {
    const smtp = new URL(process.env.SMTP_URL)
    smtp.searchParams.set('connectionTimeout', '4500')
    smtp.searchParams.set('socketTimeout', '6000')
    await nodemailer
      .createTransport(smtp.href)
      .sendMail({ from: process.env.MAIL_FROM, to, subject, text: subject + '\n' + url })
  } else if (!process.env.VERCEL && process.env.NODE_ENV === 'development') {
    const dir = process.env.VANTA_E2E ? '.local/test-mail' : '.local/mail'
    await mkdir(dir, { recursive: true })
    await writeFile(dir + '/' + crypto.randomUUID() + '.txt', [to, subject, url].join('\n'), {
      mode: 0o600,
    })
  }
}
