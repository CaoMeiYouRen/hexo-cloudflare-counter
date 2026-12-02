import { CounterService, type CounterServiceOptions } from '@hexo-cloudflare-counter/core'
import { createApp } from './app'
import { D1CounterRepository, type D1DatabaseLike } from './repositories/d1'

const servicesByDatabase = new WeakMap<object, CounterService>()

function isD1DatabaseLike(value: unknown): value is D1DatabaseLike {
    return typeof value === 'object' && value !== null && 'prepare' in value && 'exec' in value
}

function parseInteger(value: string | undefined, fallbackValue: number): number {
    if (!value) {
        return fallbackValue
    }

    const parsedValue = Number.parseInt(value, 10)
    return Number.isFinite(parsedValue) ? parsedValue : fallbackValue
}

function getCloudflareCounterService(database: unknown, serviceOptions: CounterServiceOptions): CounterService {
    if (!isD1DatabaseLike(database)) {
        throw new Error('COUNTER_DB binding is required for Cloudflare Workers runtime')
    }

    const existingService = servicesByDatabase.get(database as object)
    if (existingService) {
        return existingService
    }

    const counterService = new CounterService(new D1CounterRepository(database), serviceOptions)
    servicesByDatabase.set(database as object, counterService)
    return counterService
}

export function createCloudflareApp() {
    return createApp({
        resolveCounterService: (c) => getCloudflareCounterService(c.env.COUNTER_DB, {
            maxIncrementAmount: parseInteger(c.env.MAX_INCREMENT_AMOUNT, 1),
            maxInitialTime: parseInteger(c.env.MAX_INITIAL_TIME, 1),
        }),
    })
}

export default createCloudflareApp
