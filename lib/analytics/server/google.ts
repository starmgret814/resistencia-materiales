import { getVercelOidcToken } from '@vercel/oidc'
import { IdentityPoolClient, type BaseExternalAccountClient } from 'google-auth-library'
import { googleFailure } from './diagnostics'
declare const __MC361_ANALYTICS_DEV__: boolean

// Astro 4 exposes private .env values in import.meta.env, not process.env.
// Bootstrap the LOCAL FILE LOCATION once, outside request handling. The official
// helper still reads the rotating token itself; production request context wins.
const localOidc = __MC361_ANALYTICS_DEV__ ? import('./local-oidc').then(helpers => {
  helpers.initializeLocalOidc(import.meta.env)
  return helpers
}) : undefined

export type AnalyticsEnv = Record<string, string | undefined>
export const googleConfigKeys = ['GCP_PROJECT_ID', 'GCP_PROJECT_NUMBER', 'GCP_SERVICE_ACCOUNT_EMAIL', 'GCP_WORKLOAD_IDENTITY_POOL_ID', 'GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID', 'ANALYTICS_VERCEL_TEAM_SLUG', 'ANALYTICS_VERCEL_PROJECT_NAME'] as const
const clients = new Map<string, BaseExternalAccountClient>()
const pending = new Map<string, Promise<string>>()

export async function fetchJSON(url: string | URL, init: RequestInit = {}): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000), cache: 'no-store' })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const failure = googleFailure(new URL(url).hostname, response.status, body)
    console.warn(JSON.stringify(failure))
    throw new Error(`Diagnóstico: HTTP ${response.status}${failure.code ? ` ${failure.code}` : ''}${failure.reason ? ` / ${failure.reason}` : ''}${failure.permission ? ` / permiso ${failure.permission}` : ''}${failure.billingRequired ? ' / el proveedor exige facturación; permanece deshabilitada' : ''}.`)
  }
  return response.json()
}
export function hasGoogle(env: AnalyticsEnv) { return googleConfigKeys.every(key => !!env[key]) }

// Early configuration guard only. Google STS verifies signatures, provider CEL and
// audience; IAM verifies impersonation rights. No unverified JWT grants access.
export function validateOidcClaims(token: string, env: AnalyticsEnv) {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    const owner = env.ANALYTICS_VERCEL_TEAM_SLUG
    const project = env.ANALYTICS_VERCEL_PROJECT_NAME
    if (env.VERCEL_ENV === 'production' && claims.environment !== 'production') throw new Error()
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (claims.iss !== `https://oidc.vercel.com/${owner}` || !audiences.includes(`https://vercel.com/${owner}`) || claims.owner !== owner || claims.project !== project || !['production', 'development'].includes(claims.environment) || claims.sub !== `owner:${owner}:project:${project}:environment:${claims.environment}` || !Number.isFinite(claims.exp) || claims.exp * 1000 <= Date.now()) throw new Error()
  } catch { throw new Error('Identidad OIDC inválida, expirada o fuera de los entornos autorizados (production/development).') }
}

export async function googleIdentityStatus(env: AnalyticsEnv) {
  let token: string
  try { token = await getVercelOidcToken({ team: env.ANALYTICS_VERCEL_TEAM_ID, project: env.ANALYTICS_VERCEL_PROJECT_ID, expirationBufferMs: 60_000 }) }
  catch { throw new Error('Diagnóstico: Vercel no entregó una identidad OIDC temporal a la función.') }
  let claims: any
  try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) }
  catch { throw new Error('Diagnóstico: formato de identidad OIDC inválido.') }
  const owner = env.ANALYTICS_VERCEL_TEAM_SLUG, project = env.ANALYTICS_VERCEL_PROJECT_NAME
  const checks = {
    issuerMatches: claims.iss === `https://oidc.vercel.com/${owner}`,
    audienceMatches: (Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(`https://vercel.com/${owner}`),
    ownerMatches: claims.owner === owner, projectMatches: claims.project === project,
    productionEnvironment: claims.environment === 'production',
    expectedSubjectMatches: claims.sub === `owner:${owner}:project:${project}:environment:production`,
    unexpired: Number.isFinite(claims.exp) && claims.exp * 1000 > Date.now(),
  }
  if (Object.values(checks).some(value => !value)) {
    console.warn(JSON.stringify({ event: 'analytics.oidc_rejected', ...checks }))
    throw new Error(`Diagnóstico: OIDC rechazado (${Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name).join(', ')}).`)
  }
  validateOidcClaims(token, env)
  return { environment: 'production', ...checks, expiresAt: new Date(claims.exp * 1000).toISOString() }
}

export async function googleToken(env: AnalyticsEnv, purpose: 'metrics' | 'metadata' | 'monitoring' = 'metrics') {
  if (!hasGoogle(env)) throw new Error('Falta configurar la federación OIDC de Google; consulta la guía de activación.')
  if (!/^\d+$/.test(env.GCP_PROJECT_NUMBER!) || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(env.GCP_PROJECT_ID!) || !/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(env.GCP_SERVICE_ACCOUNT_EMAIL!) || !['GCP_WORKLOAD_IDENTITY_POOL_ID', 'GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID', 'ANALYTICS_VERCEL_TEAM_SLUG', 'ANALYTICS_VERCEL_PROJECT_NAME'].every(name => /^[a-zA-Z0-9_-]+$/.test(env[name]!))) throw new Error('La configuración OIDC de Google contiene identificadores inválidos.')
  if (env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'preview') throw new Error('Google OIDC no está autorizado en Preview.')
  const key = JSON.stringify([purpose, ...googleConfigKeys.map(name => env[name])])
  const running = pending.get(key)
  if (running) return running
  const task = (async () => {
    let client = clients.get(key)
    if (!client) {
      client = new IdentityPoolClient({
        type: 'external_account',
        audience: `//iam.googleapis.com/projects/${env.GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${env.GCP_WORKLOAD_IDENTITY_POOL_ID}/providers/${env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID}`,
        subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
        token_url: 'https://sts.googleapis.com/v1/token',
        // Monitoring uses direct WIF resource access. GA4/metadata retain the
        // existing service-account impersonation; no user OAuth or private key.
        ...(purpose === 'monitoring' ? {} : { service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${env.GCP_SERVICE_ACCOUNT_EMAIL}:generateAccessToken` }),
        subject_token_supplier: { getSubjectToken: async () => {
          let token: string
          try {
            if (localOidc) await (await localOidc).ensureLocalOidc(env)
            token = await getVercelOidcToken({ team: env.ANALYTICS_VERCEL_TEAM_ID, project: env.ANALYTICS_VERCEL_PROJECT_ID, expirationBufferMs: 60_000 })
          }
          catch { throw new Error('No se obtuvo identidad temporal de Vercel. En desarrollo, renueva el token con Vercel CLI; en producción, activa OIDC para el proyecto.') }
          validateOidcClaims(token, env)
          return token
        } },
      })
      client.scopes = purpose === 'monitoring' ? ['https://www.googleapis.com/auth/monitoring.read'] : purpose === 'metadata'
        ? ['https://www.googleapis.com/auth/datastore', 'https://www.googleapis.com/auth/cloud-billing.readonly']
        : ['https://www.googleapis.com/auth/analytics.readonly', 'https://www.googleapis.com/auth/monitoring.read']
      client.projectId = env.GCP_PROJECT_ID
      client.transporter.defaults = { ...client.transporter.defaults, timeout: 12_000 }
      if (clients.size >= 8) clients.delete(clients.keys().next().value!)
      clients.set(key, client)
    }
    try {
      const { token } = await client.getAccessToken()
      if (!token) throw new Error()
      return token
    } catch (error) {
      // Never expose Gaxios request headers, assertions or response bodies.
      const message = error instanceof Error ? error.message : ''
      if (message.startsWith('No se obtuvo identidad temporal') || message.startsWith('Identidad OIDC inválida')) throw new Error(message)
      const status = Number((error as { response?: { status?: number } })?.response?.status)
      const failure = googleFailure('google-sts-iam', status, (error as { response?: { data?: unknown } })?.response?.data)
      console.warn(JSON.stringify({ ...failure, purpose, directWif: purpose === 'monitoring' }))
      throw new Error(`Diagnóstico: Google STS/IAM${Number.isInteger(status) && status >= 400 && status <= 599 ? ` (HTTP ${status})` : ''}${failure.code ? ` ${failure.code}` : ''}${failure.reason ? ` / ${failure.reason}` : ''}. ${purpose === 'monitoring' ? 'Revisa el subject y su acceso directo.' : 'Revisa el proveedor OIDC y la suplantación de la cuenta de lectura.'}`)
    }
  })()
  pending.set(key, task)
  try { return await task } finally { pending.delete(key) }
}
