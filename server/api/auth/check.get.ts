export default defineEventHandler(async (event) => {
  const session = await useAuthSession(event)
  return { authenticated: session.data.verified === true }
})
