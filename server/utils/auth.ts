import type { H3Event } from 'h3'

export function useAuthSession(event: H3Event) {
  return useSession<{ verified?: boolean }>(event, {
    name: 'prep-session',
    password: useRuntimeConfig(event).sessionPassword,
    maxAge: 60 * 60 * 24
  })
}
