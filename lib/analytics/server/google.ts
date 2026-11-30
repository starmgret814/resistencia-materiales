import { importPKCS8, SignJWT } from 'jose'

export type AnalyticsEnv = Record<string, string | undefined>
const credentialCache = new Map<string, { key: string; token: string; expires: number }>()
export async function fetchJSON(url: string | URL, init: RequestInit = {}): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000), cache: 'no-store' })
  // Provider errors may contain identifiers or credentials. Never send their bodies to the browser.
  if (!response.ok) throw new Error(`El proveedor rechazó la consulta (HTTP ${response.status}).`)
  return response.json()
}
export function hasGoogle(env: AnalyticsEnv) { return !!(env.ANALYTICS_GOOGLE_CLIENT_EMAIL && env.ANALYTICS_GOOGLE_PRIVATE_KEY) }
export async function googleToken(env: AnalyticsEnv, purpose: 'metrics' | 'metadata' = 'metrics') {
  const email = env.ANALYTICS_GOOGLE_CLIENT_EMAIL
  const privateKey = env.ANALYTICS_GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n')
  if (!email || !privateKey) throw new Error('Falta configurar la cuenta de lectura de Google.')
  const key = `${email}:${privateKey}`
  const cached = credentialCache.get(purpose)
  if (cached?.key === key && cached.expires > Date.now()) return cached.token
  // IAM on the service account remains read-only; metadata never needs document access.
  const scope = purpose === 'metadata' ? 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/cloud-billing.readonly' : 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/monitoring.read'
  const assertion = await new SignJWT({ scope })
    .setProtectedHeader({ alg: 'RS256' }).setIssuer(email).setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt().setExpirationTime('1h').sign(await importPKCS8(privateKey, 'RS256'))
  const result = await fetchJSON('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString() })
  if (typeof result.access_token !== 'string') throw new Error('Google no entregó un token de lectura.')
  credentialCache.set(purpose, { key, token: result.access_token, expires: Date.now() + 50 * 60_000 })
  return result.access_token as string
}
