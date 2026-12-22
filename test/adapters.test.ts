import { expect, test } from 'vitest'

test('vercel adapter entry exports a Hono 5 request handler', async () => {
    const vercel = await import('../apps/server/src/vercel')

    expect(vercel.runtime).toBe('nodejs')
    expect(vercel.config).toEqual({
        api: {
            bodyParser: false,
        },
    })
    expect(typeof vercel.default).toBe('function')

    const response = await vercel.default(new Request('https://example.com/healthz'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
})
