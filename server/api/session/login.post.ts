import { jwtPayload, sessionExpiry, velvetFetch, type VelvetTokens } from '../../utils/velvet'
import { DEFAULT_BRAND, getBrand } from '../../../shared/brands'
import { setSession, type UserSession } from '../../utils/session'

interface LoginBody {
  email?: string
  password?: string
  brand_slug?: string
  base_domain?: string
}

interface PlayerIdentity {
  id?: string | number
  _id?: string | number
  user_id?: string | number
  userId?: string | number
  player_id?: string | number
  playerId?: string | number
  cactus_user_id?: string | number
  cactusUserId?: string | number
  userInfo?: PlayerIdentity
  user_info?: PlayerIdentity
}

interface ProviderUser extends PlayerIdentity {
  email: string
  name?: string | null
}

function resolvePlayerId(user?: PlayerIdentity): string | null {
  const candidates = [
    user?.id,
    user?.user_id,
    user?.userId,
    user?.player_id,
    user?.playerId,
    user?.cactus_user_id,
    user?.cactusUserId,
    user?.userInfo?.id,
    user?.userInfo?._id,
    user?.user_info?.id,
    user?.user_info?._id,
    user?._id,
  ]

  for (const candidate of candidates) {
    const value = String(candidate ?? '').trim()
    if (value) return value
  }
  return null
}

export default defineEventHandler(async (event) => {
  const body = await readBody<LoginBody>(event)
  if (typeof body?.email !== 'string' || typeof body.password !== 'string'
    || (body.brand_slug != null && typeof body.brand_slug !== 'string')) {
    throw createError({ statusCode: 400, message: 'Dados de login inválidos.' })
  }
  const email = body.email.trim()
  const password = body?.password
  const requestedBrand = body?.brand_slug?.trim() || DEFAULT_BRAND.slug
  const brand = getBrand(requestedBrand)

  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'E-mail/CPF e senha são obrigatórios.' })
  }
  if (brand.slug !== requestedBrand || body?.base_domain !== brand.baseDomain) {
    throw createError({ statusCode: 400, statusMessage: 'Marca inválida.' })
  }

  let tokens: VelvetTokens
  try {
    tokens = await velvetFetch<VelvetTokens>('/auth/login', {
      method: 'POST', body: { email, password },
    })
  } catch (e: any) {
    const upstreamStatus = e?.response?.status || e?.statusCode || 500
    const code = e?.data?.error
    const logCode = typeof code === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(code) ? code : '-'
    console.warn(`[login] recusado pela casa status=${upstreamStatus} code=${logCode}`)
    const invalidCredentials = code !== 'partner_not_found' && [400, 401].includes(upstreamStatus)
    const providerUnavailable = code === 'partner_not_found' || [428, 451].includes(upstreamStatus) || upstreamStatus >= 500
    const status = invalidCredentials
      ? 401
      : providerUnavailable
        ? 503
        : (upstreamStatus === 401 || upstreamStatus === 403 || upstreamStatus === 429
            ? upstreamStatus
            : 502)

    // Preserva o tempo de espera do provedor para que o cliente não dispare
    // novas tentativas quando receber rate limit.
    const retryAfterHeader = e?.response?.headers?.get?.('retry-after')
    const retryAfterValue = Number(retryAfterHeader || e?.data?.retry_after || e?.data?.retryAfter)
    const retryAfter = Number.isFinite(retryAfterValue) && retryAfterValue > 0
      ? Math.min(Math.ceil(retryAfterValue), 15 * 60)
      : undefined

    if (status === 429 && retryAfter) {
      setHeader(event, 'Retry-After', String(retryAfter))
    }

    throw createError({
      statusCode: status,
      statusMessage: invalidCredentials ? 'Email ou senha invalidos' : 'Falha no login',
      data: invalidCredentials ? { invalidCredentials: true }
        : providerUnavailable ? { code: 'AUTH_PROVIDER_UNAVAILABLE', retryAfter: 120 }
        : { code, retryAfter },
    })
  }

  const accessToken = tokens?.accessToken
  if (!accessToken) throw createError({ statusCode: 502, statusMessage: 'Login sem token de sessao' })

  const profile = await velvetFetch<ProviderUser>('/user/profile', { token: accessToken }).catch(() => null)
  const claims = jwtPayload(accessToken)
  const playerId = resolvePlayerId(profile ?? undefined)
    || resolvePlayerId({ id: claims.sub }) || resolvePlayerId({ id: claims.id, user_id: claims.user_id })

  const session: UserSession = {
    accessToken,
    refreshToken: tokens.refreshToken,
    user: {
      id: playerId ?? '',
      email: (profile?.email || email).trim().toLowerCase(),
      name: profile?.name || '',
    },
    brandSlug: brand.slug,
    baseDomain: brand.baseDomain,
    expiresAt: sessionExpiry(tokens),
  }
  setSession(event, session)
  return { success: true, authenticated: true, user: session.user, brandSlug: brand.slug }
})
