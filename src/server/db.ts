import { PrismaClient, Prisma } from '../generated/client'
import { PrismaPg } from '@prisma/adapter-pg'
const globalDb = globalThis as typeof globalThis & { vanta?: PrismaClient }
export const db = (globalDb.vanta ??= new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: 4,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 10000,
  }),
}))
export type Tx = Prisma.TransactionClient
// For this single centre, serialize mutations against the settings row.
// Reads remain concurrent. Range exclusions are the final independent safeguard.
export function write<T>(fn: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (t) => {
      await t.$queryRaw`SELECT id FROM "Settings" WHERE id=1 FOR UPDATE`
      return fn(t)
    },
    { timeout: 15000, maxWait: 10000 },
  )
}
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}
export function check(condition: unknown, code = 'invalid', status = 400): asserts condition {
  if (!condition) throw new Problem(code, status)
}
