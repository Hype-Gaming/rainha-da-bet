import type { VelvetProfile } from '../../utils/velvet'
import { requireSession } from '../../utils/session'
import { gameIds, getSignalSettings, normalizeEmail } from '../../utils/signalAccess'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  const session = requireSession(event)
  const game = getQuery(event).game
  if (typeof game !== 'string' || !gameIds.includes(game)) throw createError({ statusCode: 400, message: 'Jogo inválido.' })
  const settings = await getSignalSettings()
  const minimumCents = settings.minimums[game]!
  // Confere o titular mesmo quando o painel liberou o e-mail.
  const profile = await velvetUserFetch<VelvetProfile>(event, session, '/user/profile')
  const email = typeof profile?.email === 'string' ? normalizeEmail(profile.email) : ''
  if (!email || email !== normalizeEmail(session.user.email)) throw createError({ statusCode: 401, message: 'Sessão inválida.' })
  if (settings.emails.includes(email)) return { allowed: true, minimumCents }
  const response = await velvetUserFetch<Record<string, unknown>>(event, session, '/bonus/balance')
  const balance = velvetWallet(profile, response ?? {}, 'BRL').balance
  if (balance === null) throw createError({ statusCode: 502, message: 'Saldo BRL indisponível.' })
  return { allowed: balance >= minimumCents, minimumCents }
})
