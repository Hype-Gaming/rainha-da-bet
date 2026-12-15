import { requireSession } from '../../utils/session'
import type { VelvetProfile } from '../../utils/velvet'

let loggedKeys = false

export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const currency = 'BRL'
  const [profile, balance] = await Promise.all([
    velvetUserFetch<VelvetProfile>(event, session, '/user/profile'),
    velvetUserFetch<Record<string, unknown>>(event, session, '/bonus/balance'),
  ])

  if (!loggedKeys) {
    loggedKeys = true
    console.info('[velvet] chaves do saldo ' + JSON.stringify({
      profile: Object.keys(profile ?? {}), balance: Object.keys(balance ?? {}),
    }))
  }

  const wallet = velvetWallet(profile ?? {}, balance ?? {}, currency)
  return {
    id: profile?.id ?? session.user.id,
    phone: '',
    kyc_known: false,
    kyc_validated_at: null,
    email: profile?.email ?? session.user.email,
    name: profile?.name ?? session.user.name,
    wallet: {
      credit: wallet.balance ?? 0,
      balance: wallet.balance ?? 0,
      bonus: wallet.bonus ?? 0,
      locked: wallet.locked ?? 0,
      currency,
    },
  }
})
