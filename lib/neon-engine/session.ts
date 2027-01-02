export const NEON_SESSION_COOKIE = 'demba_pg_session'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14 // 14 jours

export function getNeonDatabaseUrl(): string {
  return (process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '').trim()
}

export function isNeonMode(): boolean {
  if (process.env.DEMBA_LOCAL_MODE === '1') return false
  return getNeonDatabaseUrl().length > 0
}

function getSecret(): string {
  return (
    process.env.NEON_AUTH_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.DEMBA_SUPER_ADMIN_BRIDGE_SECRET ||
    'demba-neon-fallback-secret-change-me'
  )
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4))
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function importHmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export type NeonSessionPayload = {
  sub: string
  email: string
  role?: string
  exp: number
}

export async function signNeonSession(user: {
  id: string
  email: string
  role?: string
}): Promise<string> {
  const payload: NeonSessionPayload = {
    sub: user.id,
    email: user.email,
    role: user.role || 'authenticated',
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  }
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const key = await importHmacKey()
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return `${body}.${toBase64Url(new Uint8Array(sigBuf))}`
}

export async function verifyNeonSession(token?: string | null): Promise<NeonSessionPayload | null> {
  if (!token || !token.includes('.')) return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  try {
    const key = await importHmacKey()
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sig) as BufferSource,
      new TextEncoder().encode(body)
    )
    if (!ok) return null
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as NeonSessionPayload
    if (!parsed?.sub || !parsed?.email || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export async function hashPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16)
  crypto.getRandomValues(saltBytes)
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  )
  const hashHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return `pbkdf2$${saltHex}$${hashHex}`
}

export async function verifyPassword(password: string, stored?: string | null): Promise<boolean> {
  if (!stored) return false
  if (!stored.startsWith('pbkdf2$')) return false
  const [, saltHex, expectedHex] = stored.split('$')
  if (!saltHex || !expectedHex) return false
  const saltBytes = new Uint8Array(saltHex.match(/.{2}/g)?.map((h) => parseInt(h, 16)) || [])
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  )
  const actualHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  if (actualHex.length !== expectedHex.length) return false
  let diff = 0
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i)
  }
  return diff === 0
}

