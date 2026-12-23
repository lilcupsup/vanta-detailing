export const zone = 'Asia/Yerevan'
export const minute = 60000
export const dayMs = 1440 * minute
export function dayOf(time: number | Date = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(time)
}
export const midnight = (day: string) => Date.parse(day + 'T00:00:00+04:00')
export const addDays = (day: string, n: number) => dayOf(midnight(day) + n * dayMs)
export const weekday = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay()
export const hhmm = (m: number) =>
  [Math.floor(m / 60), m % 60].map((i) => String(i).padStart(2, '0')).join(':')
export const clock = (time: number | Date) => hhmm(Math.floor((+time - midnight(dayOf(time))) / minute))
export const money = (amount: number) => new Intl.NumberFormat('ru-RU').format(amount) + ' ֏'
export const locale = (l: string) => (l === 'hy' ? 'hy-AM' : l === 'ru' ? 'ru-RU' : 'en-GB')
export function localDay(
  day: string,
  l: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', weekday: 'short' },
) {
  return new Date(midnight(day)).toLocaleDateString(locale(l), { ...opts, timeZone: zone })
}
