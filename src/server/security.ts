import { randomBytes, createHash, scrypt, timingSafeEqual, createHmac } from 'node:crypto'
import { promisify } from 'node:util'
const derive = promisify(scrypt)
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const secret = () => randomBytes(32).toString('base64url')
export function guestKey(id: string, key: string) {
  return createHmac('sha256', process.env.AUTH_SECRET!)
    .update(id + ':' + key)
    .digest('base64url')
}
export async function password(value: string, salt = secret()) {
  return salt + ':' + ((await derive(value, salt, 64)) as Buffer).toString('hex')
}
export async function verify(value: string, hash: string) {
  const candidate = await password(value, hash.split(':')[0])
  return candidate.length === hash.length && timingSafeEqual(Buffer.from(hash), Buffer.from(candidate))
}
