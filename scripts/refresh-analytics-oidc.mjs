import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { spawnSync } from 'node:child_process'

// Local-only helper. Downloads development configuration; never deploys or writes
// remote settings. No token appears in argv, stdout or repository files.
const root = path.resolve(import.meta.dirname, '..')
const localFile = path.join(root, '.env.local')
let local = fs.readFileSync(localFile, 'utf8')
const env = { ...parseEnv(local), ...process.env }
for (const name of ['ANALYTICS_VERCEL_PROJECT_ID', 'ANALYTICS_VERCEL_TEAM_ID']) {
  if (!env[name]) throw new Error(`Falta ${name} en .env.local.`)
}
const directory = path.join(root, '.tmp')
fs.mkdirSync(directory, { recursive: true })
const isolatedAuth = fs.mkdtempSync(path.join(directory, 'analytics-cli-auth-'))
const pulledFile = path.join(isolatedAuth, 'development.env.local')
const args = [path.join(root, 'node_modules/vercel/dist/vc.js'), 'env', 'pull', pulledFile, '--environment=development', '--yes']
if (env.ANALYTICS_VERCEL_TOKEN) {
  fs.writeFileSync(path.join(isolatedAuth, 'auth.json'), JSON.stringify({ token: env.ANALYTICS_VERCEL_TOKEN }), { mode: 0o600 })
  args.push('--global-config', isolatedAuth)
}
try {
  const result = spawnSync(process.execPath, args, { cwd: root, env: { ...process.env, VERCEL_ORG_ID: env.ANALYTICS_VERCEL_TEAM_ID, VERCEL_PROJECT_ID: env.ANALYTICS_VERCEL_PROJECT_ID, VERCEL_TELEMETRY_DISABLED: '1', CI: '1' }, encoding: 'utf8', timeout: 90_000, windowsHide: true })
  if (result.status !== 0) throw new Error('Vercel CLI no pudo obtener la configuración de desarrollo. Comprueba conexión y token de equipo; alternativamente inicia sesión con pnpm exec vercel login. No se modificó .env.local.')
  const token = parseEnv(fs.readFileSync(pulledFile, 'utf8')).VERCEL_OIDC_TOKEN
  if (!token) throw new Error('Vercel no incluyó VERCEL_OIDC_TOKEN. Revisa OIDC, modo Team y entorno development en el proyecto existente.')
  const tokenFile = env.VERCEL_OIDC_TOKEN_FILE ? path.resolve(env.VERCEL_OIDC_TOKEN_FILE) : path.join(directory, 'analytics-vercel-oidc-token')
  const temporaryTokenFile = `${tokenFile}.${process.pid}.renewing`
  fs.writeFileSync(temporaryTokenFile, token, { mode: 0o600 })
  fs.renameSync(temporaryTokenFile, tokenFile)
  const setting = `VERCEL_OIDC_TOKEN_FILE=${tokenFile.replaceAll('\\', '/')}`
  const existingFile = parseEnv(local).VERCEL_OIDC_TOKEN_FILE
  if (!existingFile || path.resolve(existingFile) !== tokenFile) {
    local = /^VERCEL_OIDC_TOKEN_FILE=.*$/m.test(local) ? local.replace(/^VERCEL_OIDC_TOKEN_FILE=.*$/m, setting) : `${local}\n${setting}\n`
    fs.writeFileSync(localFile, local)
  }
  console.log('Identidad temporal de desarrollo renovada en archivo ignorado. El servidor que ya usa ese archivo recogerá el token nuevo sin reinicio. Si es la primera configuración, reinicia el servidor. No se publicaron cambios ni se mostraron credenciales.')
} catch (error) {
  console.error(error instanceof Error ? error.message : 'No se pudo renovar la identidad temporal.')
  process.exitCode = 1
} finally {
  // Resolved, freshly-created directory is guaranteed to remain inside .tmp.
  if (path.dirname(isolatedAuth) !== directory) throw new Error('Ruta de limpieza inválida.')
  fs.rmSync(isolatedAuth, { recursive: true, force: true })
}
