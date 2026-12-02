import { HTTPException } from 'hono/http-exception'
import type { CounterRepository, CounterRecord, CreateCounterInput } from './types'

const DEFAULT_MAX_INCREMENT_AMOUNT = 1
const DEFAULT_MAX_INITIAL_TIME = 1

export interface CounterServiceOptions {
    /** 单次 Increment 允许的最大增长量，默认 1。 */
    maxIncrementAmount?: number
    /** 新建 Counter 时允许的初始阅读量上限，默认 1。 */
    maxInitialTime?: number
}

export class CounterService {
    constructor(
        private readonly repository: CounterRepository,
        private readonly options: CounterServiceOptions = {},
    ) {}

    private resolveMaxIncrementAmount(): number {
        const value = this.options.maxIncrementAmount
        return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
            ? value
            : DEFAULT_MAX_INCREMENT_AMOUNT
    }

    private resolveMaxInitialTime(): number {
        const value = this.options.maxInitialTime
        return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
            ? value
            : DEFAULT_MAX_INITIAL_TIME
    }

    async findByUrl(url: string): Promise<CounterRecord | null> {
        return this.repository.findByUrl(url)
    }

    async findByUrls(urls: string[]): Promise<CounterRecord[]> {
        return this.repository.findByUrls(urls)
    }

    async findByObjectId(objectId: string): Promise<CounterRecord | null> {
        return this.repository.findByObjectId(objectId)
    }

    async createCounter(input: CreateCounterInput): Promise<CounterRecord> {
        if (!input.url) {
            throw new HTTPException(400, { message: 'url is required' })
        }

        const maxInitialTime = this.resolveMaxInitialTime()
        const time = input.time ?? 0
        if (!Number.isSafeInteger(time) || time < 0 || time > maxInitialTime) {
            throw new HTTPException(400, { message: `time must be an integer between 0 and ${maxInitialTime}` })
        }

        return this.repository.createCounter({
            ...input,
            time,
            title: input.title ?? '',
        })
    }

    async incrementCounter(objectId: string, amount: number): Promise<CounterRecord> {
        const maxIncrementAmount = this.resolveMaxIncrementAmount()
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > maxIncrementAmount) {
            throw new HTTPException(400, { message: `Increment amount must be an integer between 1 and ${maxIncrementAmount}` })
        }

        const record = await this.repository.incrementCounterByObjectId(objectId, amount)
        if (!record) {
            throw new HTTPException(404, { message: 'Counter not found' })
        }
        return record
    }
}
