import { createHash } from 'node:crypto'
import { env } from 'hono/adapter'
import { HTTPException } from 'hono/http-exception'
import { LRUCache } from 'lru-cache'
import type { Context } from 'hono'
import type { AppBindings } from '@hexo-cloudflare-counter/core'
import { resolveClientIp } from './client-ip'

const DEFAULT_MAX_TRACKED_KEYS = 10_000

export interface WriteSecurityOptions {
    rateLimitMaxWrites?: number
    rateLimitWindowMs?: number
    dedupeWindowMs?: number
    trustForwardedHeaders?: boolean
}

interface ResolvedWriteSecurityOptions {
    rateLimitMaxWrites: number
    rateLimitWindowMs: number
    dedupeWindowMs: number
    trustForwardedHeaders: boolean
}

function parsePositiveInteger(value: string | undefined, fallbackValue: number): number {
    if (!value) {
        return fallbackValue
    }

    const parsedValue = Number.parseInt(value, 10)
    if (!Number.isFinite(parsedValue) || parsedValue < 0) {
        return fallbackValue
    }
    return parsedValue
}

function parseBoolean(value: unknown): boolean {
    return value === true || value === 'true' || value === '1'
}

export function resolveWriteSecurityOptions(c: Context<{ Bindings: AppBindings }>, options: WriteSecurityOptions = {}): ResolvedWriteSecurityOptions {
    const runtimeEnv = env(c)

    return {
        rateLimitMaxWrites: options.rateLimitMaxWrites ?? parsePositiveInteger(runtimeEnv.RATE_LIMIT_MAX_WRITES || process.env.RATE_LIMIT_MAX_WRITES, 60),
        rateLimitWindowMs: options.rateLimitWindowMs ?? parsePositiveInteger(runtimeEnv.RATE_LIMIT_WINDOW_MS || process.env.RATE_LIMIT_WINDOW_MS, 60_000),
        dedupeWindowMs: options.dedupeWindowMs ?? parsePositiveInteger(runtimeEnv.DEDUPE_WINDOW_MS || process.env.DEDUPE_WINDOW_MS, 15_000),
        trustForwardedHeaders: options.trustForwardedHeaders ?? parseBoolean(runtimeEnv.TRUST_PROXY || process.env.TRUST_PROXY),
    }
}

export function resolveClientIdentifier(c: Context<{ Bindings: AppBindings }>, trustForwardedHeaders: boolean): string {
    return resolveClientIp(c, trustForwardedHeaders)
}

export class WriteGuard {
    private readonly requestBuckets: LRUCache<string, number[]>
    private readonly duplicateMarks: LRUCache<string, number>

    constructor(maxTrackedKeys = DEFAULT_MAX_TRACKED_KEYS) {
        this.requestBuckets = new LRUCache({ max: maxTrackedKeys })
        this.duplicateMarks = new LRUCache({ max: maxTrackedKeys })
    }

    private hashKey(key: string): string {
        return createHash('sha256').update(key).digest('hex')
    }

    assertWithinRateLimit(key: string, limit: number, windowMs: number): void {
        if (limit <= 0 || windowMs <= 0) {
            return
        }

        const hashedKey = this.hashKey(key)
        const now = Date.now()
        const timestamps = (this.requestBuckets.get(hashedKey) ?? []).filter((timestamp) => now - timestamp < windowMs)

        if (timestamps.length >= limit) {
            this.requestBuckets.set(hashedKey, timestamps, { ttl: windowMs })
            throw new HTTPException(429, { message: 'Too many write requests' })
        }

        timestamps.push(now)
        this.requestBuckets.set(hashedKey, timestamps, { ttl: windowMs })
    }

    isDuplicate(key: string, windowMs: number): boolean {
        if (windowMs <= 0) {
            return false
        }

        const hashedKey = this.hashKey(key)
        const now = Date.now()
        const lastSeenAt = this.duplicateMarks.get(hashedKey)
        this.duplicateMarks.set(hashedKey, now, { ttl: windowMs })

        return lastSeenAt !== undefined && now - lastSeenAt < windowMs
    }
}

export const sharedWriteGuard = new WriteGuard()
