import { staff } from '@/auth'
import { route } from '@/server/http'
import { workspace } from '@/server/manage'
import { action, change } from '@/server/bookings'
export const GET = route(async () => workspace(await staff()))
export const POST = route(async (r) => change(action.parse(await r.json()), await staff()))
