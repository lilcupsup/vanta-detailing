import { test, expect } from 'vitest'
import { GET } from '../../src/app/api/health/route'
test('liveness', async () => expect(await GET().json()).toEqual({ service: 'vanta', ok: true }))
