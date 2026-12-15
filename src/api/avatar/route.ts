import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { getBearerToken, getSessionUser } from '../auth/auth'
import { createDb } from '../../db/client'
import { userInfo } from '../../db/schema'
import type { Env } from '../../env'

export const avatarRouter = new Hono<{ Bindings: Env }>()

const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const AVATAR_PREFIX = 'avatars/'

const USER_ID_RE = /^[a-zA-Z0-9-]{1,64}$/
const FILE_NAME_RE = /^[a-f0-9]{16,64}\.(jpg|png|webp)$/

function detectImageType(bytes: Uint8Array): { ext: string; contentType: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', contentType: 'image/jpeg' }
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: 'png', contentType: 'image/png' }
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { ext: 'webp', contentType: 'image/webp' }
  }
  return null
}

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function avatarObjectKeyFromUrl(url: string | null | undefined, userId: string): string | null {
  if (!url) return null
  const marker = `/api/avatar/${userId}/`
  const idx = url.indexOf(marker)
  if (idx === -1) return null
  const file = url.slice(idx + marker.length)
  if (!FILE_NAME_RE.test(file)) return null
  return `${AVATAR_PREFIX}${userId}/${file}`
}

// Upload / replace the current user's avatar.
// The web client compresses images to a square JPEG before uploading; the worker
// still validates the magic bytes and enforces a hard size limit.
avatarRouter.post('/me', async (c) => {
  const token = getBearerToken(c.req.header('Authorization'))
  if (!token) {
    return c.json({ code: 1, msg: 'Unauthorized' }, 401)
  }
  const user = await getSessionUser(c.env, token)
  if (!user) {
    return c.json({ code: 1, msg: 'Invalid session' }, 401)
  }

  const contentLength = Number(c.req.header('Content-Length') || '0')
  if (contentLength > MAX_AVATAR_BYTES) {
    return c.json({ code: 1, msg: 'Image too large (max 2MB)' }, 413)
  }

  const buffer = await c.req.arrayBuffer()
  if (buffer.byteLength === 0) {
    return c.json({ code: 1, msg: 'Image is required' }, 400)
  }
  if (buffer.byteLength > MAX_AVATAR_BYTES) {
    return c.json({ code: 1, msg: 'Image too large (max 2MB)' }, 413)
  }

  const detected = detectImageType(new Uint8Array(buffer))
  if (!detected) {
    return c.json({ code: 1, msg: 'Unsupported image format (JPEG, PNG or WebP only)' }, 415)
  }

  const db = createDb(c.env.DB)
  const existingRows = await db
    .select()
    .from(userInfo)
    .where(eq(userInfo.id, user.userId))
    .limit(1)
  const existing = existingRows[0]

  const hash = (await sha256Hex(buffer)).slice(0, 24)
  const fileName = `${hash}.${detected.ext}`
  const key = `${AVATAR_PREFIX}${user.userId}/${fileName}`

  await c.env.AVATARS.put(key, buffer, {
    httpMetadata: {
      contentType: detected.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
    customMetadata: { userId: user.userId },
  })

  const origin = new URL(c.req.url).origin
  const avatarUrl = `${origin}/api/avatar/${user.userId}/${fileName}`

  await db
    .update(userInfo)
    .set({ avatar: avatarUrl, updateDate: new Date().toISOString() })
    .where(eq(userInfo.id, user.userId))

  const oldKey = avatarObjectKeyFromUrl(existing?.avatar, user.userId)
  if (oldKey && oldKey !== key) {
    try {
      await c.env.AVATARS.delete(oldKey)
    } catch {
      // Old object cleanup is best-effort.
    }
  }

  return c.json({ code: 0, msg: 'Success', data: { avatar: avatarUrl } })
})

// Public read-only access to stored avatars.
avatarRouter.get('/:userId/:file', async (c) => {
  const userId = c.req.param('userId')
  const file = c.req.param('file')
  if (!USER_ID_RE.test(userId) || !FILE_NAME_RE.test(file)) {
    return c.json({ code: 1, msg: 'Not found' }, 404)
  }

  const object = await c.env.AVATARS.get(`${AVATAR_PREFIX}${userId}/${file}`)
  if (!object) {
    return c.json({ code: 1, msg: 'Not found' }, 404)
  }

  const headers = new Headers()
  headers.set('Content-Type', object.httpMetadata?.contentType || 'image/jpeg')
  headers.set('Cache-Control', 'public, max-age=31536000, immutable')
  if (object.httpEtag) {
    headers.set('ETag', object.httpEtag)
    if (c.req.header('If-None-Match') === object.httpEtag) {
      return new Response(null, { status: 304, headers })
    }
  }

  return new Response(object.body as unknown as ReadableStream, { headers })
})
