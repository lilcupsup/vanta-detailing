import { z } from 'zod'
export const text = z.string().trim().min(1).max(90)
export const lang = z.enum(['ru', 'en', 'hy'])
export const phone = z
  .string()
  .max(30)
  .transform((p) => p.replace(/[() -]/g, ''))
  .pipe(z.string().regex(/^\+(?:374\d{8}|(?!374)[1-9]\d{7,14})$/))
export const contact = z.object({
  name: text,
  phone,
  email: z.union([z.email().max(160), z.literal('')]).default(''),
  note: z.string().trim().max(500).default(''),
  plate: z.string().trim().max(16).default(''),
})
export const filter = z.object({
  classId: z.int().min(0).max(3),
  services: z
    .array(z.uuid())
    .min(1)
    .max(15)
    .refine((a) => new Set(a).size === a.length),
  staffId: z.uuid().optional(),
})
export const booking = filter.extend({
  make: text,
  model: text,
  ...contact.shape,
  lang,
  start: z.int().positive(),
  total: z.int().nonnegative(),
  minutes: z.int().positive(),
  requestKey: z.uuid(),
})
export type Filter = z.infer<typeof filter>
export type Order = z.infer<typeof booking>
