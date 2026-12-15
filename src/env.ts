import type { D1Database, SendEmail, R2Bucket } from '@cloudflare/workers-types'

export interface Env {
  DB: D1Database
  AVATARS: R2Bucket
  EMAIL?: SendEmail
  SUB_UPDATE_QUEUE: Queue<SubUpdateQueueMessage>
  TELEGRAM_STATE: KVNamespace
  TELE_BOT_TOKEN: string
  BOT_WEBHOOK_URL: string
  RESEND_API_KEY?: string
  SPOTIFY_CLIENT_ID: string
  SPOTIFY_CLIENT_SECRET: string
  PODCAST_INDEX_API_KEY: string
  PODCAST_INDEX_API_SECRET: string
  PORKAST_WEB_BASE_URL: string
  TELE_MINI_APP_LINK: string
  DEMO_EMAILS: string
  DEMO_CODE: string
  NODE_ENV: string
  WEBSHARE_PROXY_URL: string
  ITUNES_PROXY_BASE_URL: string
  ITUNES_PROXY: any
  ADMIN_EMAIL?: string
  DODO_PAYMENTS_API_KEY: string
  DODO_PAYMENTS_WEBHOOK_KEY: string
  DODO_ENVIRONMENT?: string
  DODO_PRODUCT_PRO: string
  DODO_PRODUCT_UNLIMITED: string
}

export interface SubscriptionItemMessage {
  subscriptionId: string
  keyword: string
  country: string
  source: string
  excludeFeedId: string
  latestId: number
}

export interface UserSubscriptionUpdateMessage {
  userId: string
  subscriptions: SubscriptionItemMessage[]
}

export interface SubscriptionUpdateMessage {
  userId: string
  keyword: string
  country: string
  source: string
  excludeFeedId: string
  subscriptionId: string
  latestId: number
}

export type SubUpdateQueueMessage = UserSubscriptionUpdateMessage | SubscriptionUpdateMessage
