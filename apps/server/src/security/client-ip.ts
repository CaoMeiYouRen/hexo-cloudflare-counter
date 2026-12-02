import { getRuntimeKey } from 'hono/adapter'
import type { Context } from 'hono'
import type { AppBindings } from '@hexo-cloudflare-counter/core'

interface NodeIncomingLike {
    socket?: {
        remoteAddress?: string
    }
}

interface BunServerLike {
    requestIP?: (request: Request) => { address?: string } | null
}

interface RuntimeEnvLike {
    incoming?: NodeIncomingLike
    server?: BunServerLike
    requestIP?: BunServerLike['requestIP']
}

function lastForwardedValue(value: string | undefined): string {
    if (!value) {
        return ''
    }

    const parts = value.split(',').map((item) => item.trim()).filter(Boolean)
    return parts[parts.length - 1] ?? ''
}

function resolveForwardedIp(c: Context<{ Bindings: AppBindings }>): string {
    // 优先使用反向代理显式写入的头；X-Forwarded-For 取最右值，避免客户端前置伪造。
    return c.req.header('X-Real-IP')?.trim()
        || lastForwardedValue(c.req.header('X-Forwarded-For'))
        || c.req.header('CF-Connecting-IP')?.trim()
        || ''
}

/**
 * 解析客户端 IP。
 *
 * 默认只使用运行时可信来源：
 * - Cloudflare Workers：平台注入的 CF-Connecting-IP
 * - Vercel：平台注入的 X-Real-IP
 * - Bun：server.requestIP
 * - Node：socket.remoteAddress
 *
 * 只有在显式开启 TRUST_PROXY 时，才信任反向代理写入的转发头；X-Forwarded-For
 * 取最右侧值，避免直接使用客户端可前置伪造的第一段。
 */
export function resolveClientIp(c: Context<{ Bindings: AppBindings }>, trustForwardedHeaders: boolean): string {
    const runtimeKey = getRuntimeKey()

    if (runtimeKey === 'workerd') {
        return c.req.header('CF-Connecting-IP')?.trim() || 'unknown'
    }

    if (typeof process !== 'undefined' && process.env.VERCEL) {
        return c.req.header('X-Real-IP')?.trim()
            || lastForwardedValue(c.req.header('X-Forwarded-For'))
            || 'unknown'
    }

    const runtimeEnv = (c.env ?? {}) as unknown as RuntimeEnvLike
    const bunServer = runtimeEnv.server ?? (typeof runtimeEnv.requestIP === 'function' ? runtimeEnv as BunServerLike : undefined)
    if (bunServer && typeof bunServer.requestIP === 'function') {
        try {
            const info = bunServer.requestIP(c.req.raw)
            if (info?.address) {
                return info.address
            }
        } catch {
            // 继续尝试 Node 或其他运行时。
        }
    }

    const socketAddress = runtimeEnv.incoming?.socket?.remoteAddress
    if (socketAddress) {
        if (trustForwardedHeaders) {
            const forwardedIp = resolveForwardedIp(c)
            if (forwardedIp) {
                return forwardedIp
            }
        }
        return socketAddress
    }

    if (trustForwardedHeaders) {
        const forwardedIp = resolveForwardedIp(c)
        if (forwardedIp) {
            return forwardedIp
        }
    }

    return 'unknown'
}
