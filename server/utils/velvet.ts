import { createHash } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import type { H3Event } from 'h3'
import { clearUserSession, setSession, type UserSession } from './session'

export interface VelvetTokens {
  accessToken: string
  refreshToken?: string
}

interface Options {
  method?: 'GET' | 'POST'
  body?: Record<string, unknown>
  query?: Record<string, string>
  token?: string
}

// Apenas metadados de tokens fornecidos pela casa, nunca autorização local.
export function jwtPayload(token?: string) {
  try {
    const parts = token?.split('.')
    if (parts?.length === 3 && parts[1]) {
      return JSON.parse(Buffer.from(parts[1], 'base64url').toString()) ?? {}
    }
  } catch { /* Token opaco */ }
  return {}
}

export function jwtExp(token?: string): number | null {
  const exp = jwtPayload(token).exp
  return Number.isFinite(exp) && exp > 0 ? exp * 1000 : null
}

export function sessionExpiry(tokens: VelvetTokens) {
  return jwtExp(tokens.refreshToken) ?? jwtExp(tokens.accessToken) ?? Date.now() + 86400000
}

function unavailable() {
  return createError({ statusCode: 503, statusMessage: 'Plataforma indisponivel',
    data: { code: 'AUTH_PROVIDER_UNAVAILABLE' } })
}

export async function solveVelvetChallenge(proof: any): Promise<string> {
  const { algorithm, challenge, salt, signature, maxnumber } = proof ?? {}
  if (algorithm !== 'SHA-256' || typeof challenge !== 'string' || !/^[a-f0-9]{64}$/i.test(challenge)
    || typeof salt !== 'string' || !salt || salt.length > 1024 || typeof signature !== 'string' || !signature
    || !Number.isInteger(maxnumber) || maxnumber <= 0 || maxnumber > 10_000_000) throw unavailable()

  const target = challenge.toLowerCase()
  const prefix = createHash('sha256').update(salt)
  for (let number = 0; number <= maxnumber; number++) {
    if (prefix.copy().update(String(number)).digest('hex') === target) {
      return Buffer.from(JSON.stringify({ algorithm, challenge, number, salt, signature })).toString('base64')
    }
    // Libera o servidor para outras requisições durante provas longas.
    if (number % 5000 === 4999) await setImmediate()
  }
  throw unavailable()
}

export async function velvetFetch<T>(path: string, opts: Options = {}): Promise<T> {
  const { token, ...options } = opts
  const origin = useRuntimeConfig().velvetspinSiteOrigin.replace(/\/+$/, '')
  const headers: Record<string, string> = {
    Accept: 'application/json', 'Content-Type': 'application/json',
    Origin: origin, Referer: origin + '/',
  }
  if (token) headers.Authorization = 'Bearer ' + token
  const base = useRuntimeConfig().velvetspinApiBase.replace(/\/+$/, '')
  for (;;) {
    try {
      const result = await $fetch<{ data: T }>(base + path, {
        ...options, headers, retry: 0, timeout: 15000, redirect: 'error',
      })
      return result?.data
    } catch (e: any) {
      const statusCode = e.response?.status
      const data = e.data
      if (statusCode === 428) {
        if (headers['X-Challenge'] || data?.error !== 'challenge_required') throw unavailable()
        headers['X-Challenge'] = await solveVelvetChallenge(data.challenge)
        continue
      }
      if (!statusCode) throw unavailable()
      // Não propaga o FetchError com credenciais ou corpo da requisição.
      const error = createError({ statusCode, statusMessage: 'Falha na plataforma',
        data: { error: data?.error, retryAfter: e.response.headers?.get('retry-after') ?? data?.retry_after ?? data?.retryAfter } })
      Object.defineProperty(error, 'providerMessages', { value: { message: data?.message, user_message: data?.user_message } })
      throw error
    }
  }
}

// Perfil e saldo compartilham a mesma renovação, inclusive com rotação do refresh.
const refreshing = new Map<string, Promise<VelvetTokens>>()

export async function velvetUserFetch<T>(event: H3Event, session: UserSession, path: string, opts: Omit<Options, 'token'> = {}) {
  async function renew() {
    const key = session.refreshToken!
    let pending = refreshing.get(key)
    if (!pending) {
      pending = velvetFetch<VelvetTokens>('/auth/refresh', {
        method: 'POST', body: { refresh_token: key },
      }).finally(() => refreshing.delete(key))
      refreshing.set(key, pending)
    }
    const tokens = await pending
    if (!tokens?.accessToken) throw unavailable()
    session.accessToken = tokens.accessToken
    session.refreshToken = tokens.refreshToken || key
    session.expiresAt = sessionExpiry(session)
    setSession(event, session)
  }

  const original = session.accessToken
  const exp = jwtExp(original)
  const proactive = session.refreshToken && exp && exp - Date.now() < 300000
  const request = () => velvetFetch<T>(path, { ...opts, token: session.accessToken })
  try {
    if (proactive) await renew()
    try {
      return await request()
    } catch (e: any) {
      if (e.statusCode !== 401 || proactive || !session.refreshToken) throw e
      if (session.accessToken === original) await renew()
      return await request()
    }
  } catch (e: any) {
    if (e.statusCode !== 401) throw e
    clearUserSession(event)
    throw createError({ statusCode: 401, statusMessage: 'Sessao expirada. Faca login novamente.' })
  }
}

export function pixStatus(raw: string | null) {
  if (raw === 'Approved') return 'completed'
  return raw && ['Expired', 'Refused', 'Removed'].includes(raw) ? 'failed' : 'pending'
}

function cents(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) continue
    const amount = Math.round(Number(value) * 100)
    if (Number.isSafeInteger(amount)) return amount
  }
  return null
}

export interface VelvetProfile {
  id?: string | number
  email?: string
  name?: string
  balance?: unknown
  wallet?: { balance?: unknown; locked?: unknown }
  real_balance?: unknown
  bonus_balance?: unknown
}

export function velvetWallet(profile: VelvetProfile, balance: Record<string, unknown>, currency: string) {
  return {
    balance: cents(profile.balance, profile.wallet?.balance, profile.real_balance,
      balance.balance, balance.real, balance.real_balance, balance.total),
    currency,
    locked: cents(profile.wallet?.locked, balance.locked),
    bonus: cents(balance.bonus, balance.bonus_balance, profile.bonus_balance),
  }
}
