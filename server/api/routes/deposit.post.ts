import { requireSession } from '../../utils/session'

const cpfMessages = new Map([
  ['document_required', 'Cadastre seu CPF na sua conta Velvet para gerar o PIX.'],
  ['document_invalid', 'CPF inválido.'],
  ['document_in_use', 'Este CPF já está cadastrado.'],
])

export default defineEventHandler(async (event) => {
  const session = requireSession(event)
  const body = await readBody<{ amount?: string | number }>(event)
  const amount = typeof body?.amount === 'string' || typeof body?.amount === 'number' ? String(body.amount) : ''
  if (!/^\d+(\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(Math.round(Number(amount) * 100)) || Number(amount) <= 0) {
    throw createError({ statusCode: 400, statusMessage: 'amount invalido' })
  }

  const pix = await velvetUserFetch<{ key: string; tx_id: string }>(event, session, '/balance/deposit', {
    method: 'POST', body: { value: Number(amount) },
  }).catch((e) => {
    const code = e.data?.error
    const statusMessage = cpfMessages.get(code)
    if (statusMessage) throw createError({ statusCode: 422, message: statusMessage, data: { code } })
    if (e.statusCode >= 400 && e.statusCode < 500) throw e
    throw createError({ statusCode: 502, statusMessage: 'Falha ao gerar PIX' })
  })

  if (!pix?.key || !pix.tx_id) throw createError({ statusCode: 502, statusMessage: 'Dados do PIX incompletos' })
  const value = Number(amount)
  return {
    success: true,
    transaction_id: pix.tx_id,
    user_id: session.user.id,
    br_code: pix.key,
    status: 'pending',
    qr_code: '',
    payment_link: '',
    value,
    amount: value,
    amount_cents: Math.round(value * 100),
  }
})
