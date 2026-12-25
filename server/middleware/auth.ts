export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  if (!path.startsWith('/api/') || path.startsWith('/api/auth/')) return

  const session = await useAuthSession(event)
  if (!session.data.verified) throw createError({ statusCode: 401, statusMessage: 'Enter the PIN first' })
})
