export default defineEventHandler(async (event) => {
  const { pinCode } = useRuntimeConfig(event)
  if (!pinCode) throw createError({ statusCode: 500, statusMessage: 'NUXT_PIN_CODE is not set' })

  if (!import.meta.dev) {
    const ip = getRequestHeader(event, 'cf-connecting-ip') || 'unknown'
    const { success } = await event.context.cloudflare.env.PIN_ATTEMPTS.limit({ key: ip })
    if (!success) throw createError({ statusCode: 429, statusMessage: 'Too many tries. Wait a minute.' })
  }

  const { pin } = await readBody(event)
  if (String(pin) !== String(pinCode)) return { success: false }

  const session = await useAuthSession(event)
  await session.update({ verified: true })
  return { success: true }
})
