const crypto = require('node:crypto')
const { connectLambda, getStore } = require('@netlify/blobs')

function jsonResponse(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body ?? {}),
  }
}

function textResponse(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers },
    body: body ?? '',
  }
}

function parseCookie(cookieHeader) {
  const out = {}
  if (!cookieHeader) return out
  for (const part of String(cookieHeader).split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (!k) continue
    out[k] = rest.join('=')
  }
  return out
}

function makeSetCookie({ name, value, maxAgeSeconds, secure }) {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax']
  if (secure) parts.push('Secure')
  if (typeof maxAgeSeconds === 'number') parts.push(`Max-Age=${maxAgeSeconds}`)
  return parts.join('; ')
}

function nowMs() {
  return Date.now()
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex')
}

function newSalt() {
  return crypto.randomBytes(16).toString('base64')
}

function hashPassword(password, saltBase64) {
  const saltBytes = Buffer.from(saltBase64, 'base64')
  const dk = crypto.pbkdf2Sync(String(password), saltBytes, 100000, 32, 'sha256')
  return dk.toString('base64')
}

function safeUsername(username) {
  const u = String(username ?? '').trim()
  if (!u) return null
  if (u.length > 40) return null
  if (!/^[a-zA-Z0-9._-]+$/.test(u)) return null
  return u
}

async function readJsonBody(event) {
  try {
    if (!event.body) return null
    return JSON.parse(event.body)
  } catch {
    return null
  }
}

function getRoutePath(event) {
  const path = String(event.path || '')
  const marker = '/.netlify/functions/api/'
  const idx = path.indexOf(marker)
  if (idx >= 0) return path.slice(idx + marker.length)
  if (path.startsWith('/api/')) return path.slice('/api/'.length)
  return path.replace(/^\//, '')
}

async function getSessionUsername(store, token) {
  if (!token) return null
  const session = await store.get(`sessions/${token}`, { type: 'json', consistency: 'strong' })
  if (!session || typeof session !== 'object') return null
  const expires = Number(session.expires || 0)
  if (!expires || nowMs() >= expires) return null
  const username = safeUsername(session.username)
  return username
}

async function requireAuth(store, event) {
  const cookies = parseCookie(event.headers?.cookie || event.headers?.Cookie)
  const token = cookies.eventix_session
  const username = await getSessionUsername(store, token)
  if (!username) {
    const err = new Error('Unauthorized')
    err.statusCode = 401
    throw err
  }
  return { username, token }
}

async function plansReadIndex(store, username) {
  const key = `plans_index/${username}`
  const list = await store.get(key, { type: 'json', consistency: 'strong' })
  return Array.isArray(list) ? list : []
}

async function plansWriteIndex(store, username, list) {
  const key = `plans_index/${username}`
  await store.setJSON(key, Array.isArray(list) ? list : [], { metadata: { username } })
}

function ensureHttps(event) {
  const proto = (event.headers?.['x-forwarded-proto'] || event.headers?.['X-Forwarded-Proto'] || '').toString().toLowerCase()
  if (proto) return proto === 'https'
  const host = (event.headers?.host || event.headers?.Host || '').toString().toLowerCase()
  if (!host) return true
  return !host.includes('localhost')
}

exports.handler = async (event) => {
  connectLambda(event)
  const store = getStore({ name: 'evenza', consistency: 'strong' })

  const method = String(event.httpMethod || 'GET').toUpperCase()
  const routePath = getRoutePath(event)
  const parts = routePath.split('/').filter(Boolean)

  try {
    if (parts[0] === 'auth' && parts[1] === 'register' && method === 'POST') {
      const data = await readJsonBody(event)
      const username = safeUsername(data?.username)
      const password = String(data?.password || '')
      if (!username || password.length < 6) return jsonResponse(400, { message: 'Bad Request' })

      const userKey = `users/${username}`
      const existing = await store.get(userKey, { type: 'json', consistency: 'strong' })
      if (existing) return jsonResponse(409, { message: 'Conflict' })

      const salt = newSalt()
      const hash = hashPassword(password, salt)
      const user = { id: randomToken(16), username, role: 'user', salt, hash, created_at: nowMs() }
      await store.setJSON(userKey, user, { metadata: { username } })
      return jsonResponse(201, { ok: true, id: user.id, username: user.username, role: user.role })
    }

    if (parts[0] === 'auth' && parts[1] === 'login' && method === 'POST') {
      const data = await readJsonBody(event)
      const username = safeUsername(data?.username)
      const password = String(data?.password || '')
      if (!username || !password) return jsonResponse(400, { message: 'Bad Request' })

      const userKey = `users/${username}`
      const user = await store.get(userKey, { type: 'json', consistency: 'strong' })
      if (!user) return jsonResponse(401, { message: 'Unauthorized' })

      const expected = String(user.hash || '')
      const salt = String(user.salt || '')
      const actual = hashPassword(password, salt)
      const expectedBuf = Buffer.from(expected)
      const actualBuf = Buffer.from(actual)
      if (expectedBuf.length !== actualBuf.length) return jsonResponse(401, { message: 'Unauthorized' })
      if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) return jsonResponse(401, { message: 'Unauthorized' })

      const token = randomToken(24)
      const expires = nowMs() + (7 * 24 * 60 * 60 * 1000)
      await store.setJSON(`sessions/${token}`, { username, expires }, { metadata: { username } })
      const secure = ensureHttps(event)
      const setCookie = makeSetCookie({ name: 'eventix_session', value: token, maxAgeSeconds: 7 * 24 * 60 * 60, secure })
      return jsonResponse(200, { ok: true, username, role: user.role || 'user' }, { 'Set-Cookie': setCookie })
    }

    if (parts[0] === 'auth' && parts[1] === 'logout' && method === 'POST') {
      const cookies = parseCookie(event.headers?.cookie || event.headers?.Cookie)
      const token = cookies.eventix_session
      if (token) await store.delete(`sessions/${token}`)
      const secure = ensureHttps(event)
      const setCookie = makeSetCookie({ name: 'eventix_session', value: '', maxAgeSeconds: 0, secure })
      return jsonResponse(200, { ok: true }, { 'Set-Cookie': setCookie })
    }

    if (parts[0] === 'auth' && parts[1] === 'me' && method === 'GET') {
      const cookies = parseCookie(event.headers?.cookie || event.headers?.Cookie)
      const token = cookies.eventix_session
      const username = await getSessionUsername(store, token)
      if (!username) return jsonResponse(401, { message: 'Unauthorized' })
      const user = await store.get(`users/${username}`, { type: 'json', consistency: 'strong' })
      return jsonResponse(200, { username, role: user?.role || 'user' })
    }

    if (parts[0] === 'plans' && method === 'GET' && parts.length === 1) {
      const { username } = await requireAuth(store, event)
      const list = await plansReadIndex(store, username)
      return jsonResponse(200, list)
    }

    if (parts[0] === 'plans' && method === 'POST' && parts.length === 1) {
      const { username } = await requireAuth(store, event)
      const data = await readJsonBody(event)
      const inputId = typeof data?.id === 'string' ? data.id : null
      const planId = inputId && inputId.length > 6 ? inputId : randomToken(12)
      const name = String(data?.name || data?.event_name || 'Plan sin nombre')
      const payload = data?.payload ?? null
      const key = `plans/${username}/${planId}`
      const existing = await store.get(key, { type: 'json', consistency: 'strong' })
      const createdAt = existing?.created_at ? Number(existing.created_at) : nowMs()
      const updatedAt = nowMs()
      const plan = { id: planId, name, event_name: name, payload, created_at: createdAt, updated_at: updatedAt }
      await store.setJSON(key, plan, { metadata: { username, planId } })

      const list = await plansReadIndex(store, username)
      const idx = list.findIndex((p) => p && p.id === planId)
      const summary = { id: planId, name, event_name: name, updated_at: updatedAt }
      if (idx >= 0) list[idx] = summary
      else list.unshift(summary)
      await plansWriteIndex(store, username, list)

      return jsonResponse(200, plan)
    }

    if (parts[0] === 'plans' && parts.length === 2 && method === 'GET') {
      const { username } = await requireAuth(store, event)
      const planId = parts[1]
      const plan = await store.get(`plans/${username}/${planId}`, { type: 'json', consistency: 'strong' })
      if (!plan) return jsonResponse(404, { message: 'Not Found' })
      return jsonResponse(200, plan)
    }

    if (parts[0] === 'plans' && parts.length === 2 && method === 'DELETE') {
      const { username } = await requireAuth(store, event)
      const planId = parts[1]
      await store.delete(`plans/${username}/${planId}`)
      const list = await plansReadIndex(store, username)
      const next = list.filter((p) => p && p.id !== planId)
      await plansWriteIndex(store, username, next)
      return jsonResponse(200, { ok: true })
    }

    return textResponse(404, 'Not Found')
  } catch (err) {
    const code = Number(err?.statusCode || err?.status || 500)
    if (code === 401) return jsonResponse(401, { message: 'Unauthorized' })
    return jsonResponse(500, { message: 'Internal Server Error' })
  }
}
