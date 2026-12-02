import { CounterService, type CounterServiceOptions } from '@hexo-cloudflare-counter/core'
import { createApp } from './app'
import { SQLiteCounterRepository } from './repositories/sqlite'
import type { WriteSecurityOptions } from './security/write-guard'

interface NodeAppOptions {
    sqlitePath?: string
    appId?: string
    appKey?: string
    allowAnonymousWrites?: boolean
    maxIncrementAmount?: number
    maxInitialTime?: number
    signMaxAgeMs?: number
    maxBodySize?: number
    corsAllowOrigins?: string[]
    writeSecurity?: WriteSecurityOptions
}

const servicesByPath = new Map<string, CounterService>()

function getDefaultSqlitePath(): string {
    return process.env.SQLITE_PATH || 'data/counters.sqlite'
}

function parseInteger(value: string | undefined, fallbackValue: number): number {
    if (!value) {
        return fallbackValue
    }

    const parsedValue = Number.parseInt(value, 10)
    return Number.isFinite(parsedValue) ? parsedValue : fallbackValue
}

function getServiceOptions(options: NodeAppOptions): CounterServiceOptions {
    return {
        maxIncrementAmount: options.maxIncrementAmount ?? parseInteger(process.env.MAX_INCREMENT_AMOUNT, 1),
        maxInitialTime: options.maxInitialTime ?? parseInteger(process.env.MAX_INITIAL_TIME, 1),
    }
}

function getNodeCounterService(sqlitePath: string, serviceOptions: CounterServiceOptions): CounterService {
    if (sqlitePath === ':memory:') {
        return new CounterService(new SQLiteCounterRepository(sqlitePath), serviceOptions)
    }

    const cacheKey = `${sqlitePath}|${serviceOptions.maxIncrementAmount ?? ''}|${serviceOptions.maxInitialTime ?? ''}`
    const existingService = servicesByPath.get(cacheKey)
    if (existingService) {
        return existingService
    }

    const counterService = new CounterService(new SQLiteCounterRepository(sqlitePath), serviceOptions)
    servicesByPath.set(cacheKey, counterService)
    return counterService
}

export function createNodeApp(options: NodeAppOptions = {}) {
    const sqlitePath = options.sqlitePath ?? getDefaultSqlitePath()
    const serviceOptions = getServiceOptions(options)
    const requestScopedCounterService = sqlitePath === ':memory:' ? getNodeCounterService(sqlitePath, serviceOptions) : null

    return createApp({
        appId: options.appId,
        appKey: options.appKey,
        allowAnonymousWrites: options.allowAnonymousWrites,
        signMaxAgeMs: options.signMaxAgeMs,
        maxBodySize: options.maxBodySize,
        corsAllowOrigins: options.corsAllowOrigins,
        writeSecurity: options.writeSecurity,
        resolveCounterService: () => requestScopedCounterService ?? getNodeCounterService(sqlitePath, serviceOptions),
    })
}

const app = createNodeApp()

if (typeof process !== 'undefined' && process.env.BENCHMARKS_TEST === 'true') {
    setTimeout(() => {
        process.exit(0)
    }, 20000)
}

export default app
