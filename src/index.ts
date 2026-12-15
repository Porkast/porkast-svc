import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { userRouter } from './api/user/route'
import { avatarRouter } from './api/avatar/route'
import { authRouter } from './api/auth/route'
import { subscribeRouter } from './api/subscribe/route'
import { playlistRoute } from './api/playlist/route'
import { listenLaterRoute } from './api/listenlater/route'
import { historyRoute } from './api/history/route'
import { rssRoute } from './api/rss/route'
import { membershipRouter } from './api/membership/route'
import { webhookRouter } from './api/webhook/route'
import { metaRoute } from './api/meta/route'
import { dbMiddleware } from './db/middleware'
import { createDb } from './db/client'
import { resolveShortLink } from './api/rss/short_link'
import { handleSubscriptionUpdate } from './queues/subscription'
import { handleCron } from './crons/user_sub_update'
import teleBot from './telegram/bot.hook'
import { setupTelegramWebhook } from './telegram/bot.setup'
import { setSpotifyCredentials } from './utils/spotify'
import { setPodcastIndexCredentials } from './utils/podcast-index'
import { initItunesProxy } from './utils/itunes'
import type { Env } from './env'

export { ItunesProxyContainer } from './containers/itunes-proxy'

const app = new Hono<{ Bindings: Env }>()

app.use(cors({
  origin: '*',
  allowHeaders: ['X-Custom-Header', 'Upgrade-Insecure-Requests', 'Content-Type', 'Authorization'],
  allowMethods: ['POST', 'GET', 'PUT', 'DELETE', 'OPTIONS'],
  maxAge: 600,
}))

app.use('*', dbMiddleware)

app.use('*', async (c, next) => {
  setSpotifyCredentials(c.env.SPOTIFY_CLIENT_ID, c.env.SPOTIFY_CLIENT_SECRET)
  setPodcastIndexCredentials(c.env.PODCAST_INDEX_API_KEY, c.env.PODCAST_INDEX_API_SECRET)
  initItunesProxy(c.env)
  await next()
})

app.route('/api/user', userRouter)
app.route('/api/avatar', avatarRouter)
app.route('/api/auth', authRouter)
app.route('/api/subscribe', subscribeRouter)
app.route('/api/playlist', playlistRoute)
app.route('/api/listenlater', listenLaterRoute)
app.route('/api/history', historyRoute)
app.route('/api/rss', rssRoute)
app.route('/api/membership', membershipRouter)
app.route('/api/webhook', webhookRouter)
app.route('/api/meta', metaRoute)

app.route('/telegram', teleBot)

app.get('/', async (c) => {
  return c.text('Porkast Service running on Cloudflare Workers')
})

app.get('/r/:code', async (c) => {
  const code = c.req.param('code')
  if (!code) {
    return c.text('Not found', 404)
  }
  const db = createDb(c.env.DB)
  const resolved = await resolveShortLink(db, code)
  if (!resolved) {
    return c.text('Not found', 404)
  }
  const origin = new URL(c.req.url).origin
  return c.redirect(`${origin}${resolved.path}`, 301)
})

export default {
  fetch: app.fetch,
  scheduled: handleCron,
  queue: handleSubscriptionUpdate,
} satisfies ExportedHandler<Env>
