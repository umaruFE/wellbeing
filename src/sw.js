import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'

self.skipWaiting()
clientsClaim()

// Register document navigation before the precache can match / or /index.html.
registerRoute(
  ({ request, url, sameOrigin }) => {
    if (!sameOrigin || request.mode !== 'navigate' || request.destination !== 'document') return false
    if (/^\/(?:api|uploads|assets|ppt|workbench-v6)(?:\/|$)/.test(url.pathname)) return false
    return url.pathname === '/index.html' || !/\.[^/]+$/.test(url.pathname)
  },
  async ({ request }) => {
    try {
      return await fetch(request, { cache: 'no-cache' })
    } catch (error) {
      const fallback = await matchPrecache('/index.html')
      if (fallback) return fallback
      throw error
    }
  },
)

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
