import { env } from 'hono/adapter'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ErrorHandler, HTTPResponseError, NotFoundHandler } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import logger, { sanitizeLogValue } from './logger'

function parseBoolean(value: unknown): boolean {
    return value === true || value === 'true' || value === '1'
}

function shouldExposeErrorDetails(c: Context): boolean {
    return parseBoolean(env(c).DEBUG_ERRORS || (typeof process !== 'undefined' ? process.env.DEBUG_ERRORS : undefined))
}

export const errorhandler: ErrorHandler = (error: HTTPResponseError | Error, c: Context) => {
    let status: ContentfulStatusCode = 500
    if (error instanceof HTTPException) {
        status = error.status
    }

    let message = 'Internal Server Error'
    if (error instanceof HTTPException) {
        message = error.message
    } else if (shouldExposeErrorDetails(c)) {
        message = error.stack || error.message
    }

    const logMessage = sanitizeLogValue(error.stack || error.message)
    const method = sanitizeLogValue(c.req.method)
    const requestPath = sanitizeLogValue(c.req.path)
    logger.error(`Error in ${method} ${requestPath}: \n${logMessage}`)

    return c.json({
        status,
        message,
    }, status)
}

export const notFoundHandler: NotFoundHandler = (c: Context) => {
    const method = sanitizeLogValue(c.req.method)
    const requestPath = sanitizeLogValue(c.req.path)
    logger.warn(`Cannot ${method} ${requestPath}`)
    return c.json({
        status: 404,
        message: 'Not Found',
    }, 404)
}
