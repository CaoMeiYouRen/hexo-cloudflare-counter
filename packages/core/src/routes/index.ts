import { createHash, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { env } from 'hono/adapter'
import { HTTPException } from 'hono/http-exception'
import type { MiddlewareHandler } from 'hono/types'
import type { CounterRecord } from '../counter/types'
import type { AppBindings } from '../types'

interface CounterWhereInput {
    url?: string | {
        $in?: unknown
    }
}

export const MAX_URL_LENGTH = 2048
export const MAX_TITLE_LENGTH = 512
export const MAX_BATCH_URLS = 100
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/iu

function parseWhere(rawWhere: string | undefined): { url?: string, urls?: string[] } {
    if (!rawWhere) {
        return {}
    }

    let where: CounterWhereInput
    try {
        where = JSON.parse(rawWhere) as CounterWhereInput
    } catch {
        throw new HTTPException(400, { message: 'Invalid where JSON' })
    }

    if (typeof where.url === 'string') {
        if (where.url.length > MAX_URL_LENGTH) {
            throw new HTTPException(400, { message: `url must be at most ${MAX_URL_LENGTH} characters` })
        }
        return { url: where.url }
    }
    if (where.url && typeof where.url === 'object' && Array.isArray(where.url.$in)) {
        if (where.url.$in.length > MAX_BATCH_URLS) {
            throw new HTTPException(400, { message: `url.$in supports at most ${MAX_BATCH_URLS} items` })
        }

        const urls = where.url.$in.filter((item): item is string => typeof item === 'string')
        if (urls.some((url) => url.length > MAX_URL_LENGTH)) {
            throw new HTTPException(400, { message: `url must be at most ${MAX_URL_LENGTH} characters` })
        }
        return { urls }
    }

    throw new HTTPException(400, { message: 'Only url and url.$in filters are supported' })
}

function assertJsonContentType(c: Parameters<MiddlewareHandler<{ Bindings: AppBindings }>>[0]): void {
    const contentType = (c.req.header('Content-Type') || '').toLowerCase()
    if (!contentType.includes('application/json')) {
        throw new HTTPException(415, { message: 'Content-Type must be application/json' })
    }
}

function createMd5Hex(value: string): string {
    return createHash('md5').update(value).digest('hex')
}

function isSameSignature(expectedSignature: string, actualSignature: string): boolean {
    const expectedBuffer = Buffer.from(expectedSignature)
    const actualBuffer = Buffer.from(actualSignature)
    if (expectedBuffer.length !== actualBuffer.length) {
        return false
    }
    return timingSafeEqual(expectedBuffer, actualBuffer)
}

function isSameSecret(expectedSecret: string, actualSecret: string | undefined): boolean {
    if (!expectedSecret || !actualSecret) {
        return false
    }
    return isSameSignature(expectedSecret, actualSecret)
}

function parseSignHeader(rawSignHeader: string | undefined): { signature: string, timestamp: number } | null {
    if (!rawSignHeader) {
        return null
    }

    const parts = rawSignHeader.split(',').map((item) => item.trim())
    if (parts.length !== 2) {
        throw new HTTPException(401, { message: 'Invalid X-LC-Sign format' })
    }

    const [signature, timestampRaw] = parts
    if (!signature || !/^\d+$/u.test(timestampRaw)) {
        throw new HTTPException(401, { message: 'Invalid X-LC-Sign format' })
    }

    const timestamp = Number.parseInt(timestampRaw, 10)
    if (!Number.isSafeInteger(timestamp)) {
        throw new HTTPException(401, { message: 'Invalid X-LC-Sign timestamp' })
    }

    return {
        signature: signature.toLowerCase(),
        timestamp,
    }
}

function resolveSignMaxAgeMs(c: Parameters<MiddlewareHandler<{ Bindings: AppBindings }>>[0]): number {
    const fromContext = c.get('signMaxAgeMs')
    if (typeof fromContext === 'number' && Number.isFinite(fromContext) && fromContext >= 0) {
        return fromContext
    }

    const runtimeEnv = env(c)
    const parsedValue = Number.parseInt(runtimeEnv.SIGN_MAX_AGE_MS || process.env.SIGN_MAX_AGE_MS || '300000', 10)
    if (!Number.isFinite(parsedValue) || parsedValue < 0) {
        return 300000
    }
    return parsedValue
}

function verifyAppSign(c: Parameters<MiddlewareHandler<{ Bindings: AppBindings }>>[0], appKey: string, rawSignHeader: string): void {
    if (!appKey) {
        throw new HTTPException(401, { message: 'Invalid app credentials' })
    }

    const signPayload = parseSignHeader(rawSignHeader)
    if (!signPayload) {
        throw new HTTPException(401, { message: 'Invalid app credentials' })
    }

    const signMaxAgeMs = resolveSignMaxAgeMs(c)
    const now = Date.now()
    if (Math.abs(now - signPayload.timestamp) > signMaxAgeMs) {
        throw new HTTPException(401, { message: 'X-LC-Sign timestamp expired' })
    }

    const expectedSignature = createMd5Hex(`${signPayload.timestamp}${appKey}`)
    if (!isSameSignature(expectedSignature, signPayload.signature)) {
        throw new HTTPException(401, { message: 'Invalid X-LC-Sign' })
    }
}

const verifyAppCredentials: MiddlewareHandler<{ Bindings: AppBindings }> = async (c, next) => {
    const method = c.req.method.toUpperCase()
    if (method === 'OPTIONS') {
        await next()
        return
    }

    const appId = c.get('appId') || ''
    const appKey = c.get('appKey') || ''
    const hasAnyCredential = Boolean(appId || appKey)
    const hasCompleteCredentials = Boolean(appId && appKey)
    const isWrite = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE'

    // 未配置凭证时默认只允许公开读取；写请求必须显式开启匿名模式。
    if (!hasAnyCredential) {
        if (!isWrite || c.get('allowAnonymousWrites') === true) {
            await next()
            return
        }
        throw new HTTPException(401, { message: 'Invalid app credentials' })
    }

    // 只配置一半凭证属于配置错误，不能回退为匿名写入，也不能被空请求头绕过。
    if (!hasCompleteCredentials) {
        if (!isWrite) {
            await next()
            return
        }
        throw new HTTPException(401, { message: 'Invalid app credentials' })
    }

    const requestAppId = c.req.header('X-LC-Id')
    if (!isSameSecret(appId, requestAppId)) {
        throw new HTTPException(401, { message: 'Invalid app credentials' })
    }

    const requestSign = c.req.header('X-LC-Sign')
    if (requestSign) {
        verifyAppSign(c, appKey, requestSign)
        await next()
        return
    }

    const requestAppKey = c.req.header('X-LC-Key')
    if (!isSameSecret(appKey, requestAppKey)) {
        throw new HTTPException(401, { message: 'Invalid app credentials' })
    }

    await next()
}

interface CreateCounterBody {
    title?: unknown
    url?: unknown
    time?: unknown
}

interface IncrementCounterBody {
    time?: {
        __op?: unknown
        amount?: unknown
    }
}

interface RouteHooks {
    beforeCreate?: (context: Parameters<MiddlewareHandler<{ Bindings: AppBindings }>>[0], body: CreateCounterBody) => Promise<void> | void
    beforeIncrement?: (context: Parameters<MiddlewareHandler<{ Bindings: AppBindings }>>[0], input: { objectId: string, body: IncrementCounterBody }) => Promise<CounterRecord | null | undefined> | CounterRecord | null | undefined
}

export function createRoutes(options: RouteHooks = {}) {
    const app = new Hono<{ Bindings: AppBindings }>()

    app.get('/healthz', (c) => c.json({ status: 'ok' }))

    app.use('/1.1/*', verifyAppCredentials)

    app.get('/1.1/classes/Counter', async (c) => {
        const counterService = c.get('counterService')
        const { url, urls } = parseWhere(c.req.query('where'))

        if (url) {
            const record = await counterService.findByUrl(url)
            return c.json({ results: record ? [record] : [] })
        }
        if (urls) {
            const records = await counterService.findByUrls(urls)
            return c.json({ results: records })
        }

        return c.json({ results: [] })
    })

    app.post('/1.1/classes/Counter', async (c) => {
        assertJsonContentType(c)
        const counterService = c.get('counterService')
        const body = await c.req.json<CreateCounterBody>()

        await options.beforeCreate?.(c, body)

        if (typeof body.url !== 'string' || body.url.length === 0) {
            throw new HTTPException(400, { message: 'url is required' })
        }
        if (body.url.length > MAX_URL_LENGTH) {
            throw new HTTPException(400, { message: `url must be at most ${MAX_URL_LENGTH} characters` })
        }

        const title = typeof body.title === 'string' ? body.title : ''
        if (title.length > MAX_TITLE_LENGTH) {
            throw new HTTPException(400, { message: `title must be at most ${MAX_TITLE_LENGTH} characters` })
        }

        const record = await counterService.createCounter({
            title,
            url: body.url,
            time: typeof body.time === 'number' ? body.time : 0,
        })
        return c.json(record, 201)
    })

    app.put('/1.1/classes/Counter/:objectId', async (c) => {
        assertJsonContentType(c)
        const counterService = c.get('counterService')
        const objectId = c.req.param('objectId')
        if (!OBJECT_ID_PATTERN.test(objectId)) {
            throw new HTTPException(400, { message: 'Invalid objectId' })
        }

        const body = await c.req.json<IncrementCounterBody>()

        const existingRecord = await options.beforeIncrement?.(c, { objectId, body })
        if (existingRecord) {
            return c.json({
                objectId: existingRecord.objectId,
                updatedAt: existingRecord.updatedAt,
                time: existingRecord.time,
            })
        }

        if (body.time?.__op !== 'Increment' || typeof body.time.amount !== 'number') {
            throw new HTTPException(400, { message: 'Only Increment operations on time are supported' })
        }

        const record = await counterService.incrementCounter(objectId, body.time.amount)
        return c.json({
            objectId: record.objectId,
            updatedAt: record.updatedAt,
            time: record.time,
        })
    })

    return app
}

export default createRoutes
