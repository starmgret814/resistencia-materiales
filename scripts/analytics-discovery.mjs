import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { parseEnv } from 'node:util'

export async function discoverAnalytics(env, googleToken, root) {
  const discovered = {}
  const notes = []
  const get = async (url, token) => {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(12_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.json()
  }
  if (env.ANALYTICS_VERCEL_TOKEN && !env.ANALYTICS_VERCEL_PROJECT_ID) {
    try {
      let teams = env.ANALYTICS_VERCEL_TEAM_ID ? [{ id: env.ANALYTICS_VERCEL_TEAM_ID }] : []
      if (!teams.length) {
        try { teams = (await get('https://api.vercel.com/v2/teams?limit=20', env.ANALYTICS_VERCEL_TOKEN)).teams || [] }
        catch { /* Project-scoped tokens can list their projects without listing teams. */ }
      }
      if (teams.length > 10) throw new Error('Hay más de diez equipos; indica el equipo propietario para acotar la búsqueda.')
      let remote = ''
      try { remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch {}
      const repository = remote.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i)
      const scopes = env.ANALYTICS_VERCEL_TEAM_ID ? teams : [null, ...teams]
      const candidates = []
      for (const team of scopes) {
        const url = new URL('https://api.vercel.com/v9/projects')
        url.searchParams.set('limit', '100')
        if (team) url.searchParams.set('teamId', team.id)
        try {
          const result = await get(url, env.ANALYTICS_VERCEL_TOKEN)
          for (const project of result.projects || []) {
            const match = repository && project.link?.type === 'github' && String(project.link.org).toLowerCase() === repository[1].toLowerCase() && String(project.link.repo).toLowerCase() === repository[2].toLowerCase()
            if (match) candidates.push({ project: project.id, team: team?.id || (String(project.accountId).startsWith('team_') ? project.accountId : null) })
          }
          if (result.pagination?.next) notes.push('Una lista de proyectos tiene más páginas; no se seleccionará automáticamente sin revisar su alcance.')
        } catch { /* The token may only cover the selected team, not the personal scope. */ }
      }
      const unique = [...new Map(candidates.map(item => [item.project, item])).values()]
      if (unique.length === 1 && !notes.length) {
        discovered.ANALYTICS_VERCEL_PROJECT_ID = unique[0].project
        if (unique[0].team) discovered.ANALYTICS_VERCEL_TEAM_ID = unique[0].team
      } else notes.push(`Vercel: ${unique.length} proyectos coinciden con el repositorio. Si no hay una coincidencia única, indica el Project ID de Settings → General.`)
    } catch (error) { notes.push(`No se pudieron descubrir los identificadores de Vercel: ${error.message}`) }
  }
  if (env.GCP_SERVICE_ACCOUNT_EMAIL && env.GCP_WORKLOAD_IDENTITY_POOL_ID && !env.ANALYTICS_GA4_PROPERTY_ID && env.PUBLIC_ANALYTICS_MEASUREMENT_ID) {
    try {
      const token = await googleToken(env)
      const accounts = await get('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=100', token)
      const properties = (accounts.accountSummaries || []).flatMap(account => account.propertySummaries || [])
      if (accounts.nextPageToken || properties.length > 20) throw new Error('Hay demasiadas propiedades para una búsqueda acotada; indica el Property ID.')
      const matches = []
      for (const property of properties) {
        const streams = await get(`https://analyticsadmin.googleapis.com/v1beta/${property.property}/dataStreams?pageSize=100`, token)
        if ((streams.dataStreams || []).some(stream => stream.webStreamData?.measurementId === env.PUBLIC_ANALYTICS_MEASUREMENT_ID)) matches.push(property.property.replace('properties/', ''))
      }
      if (matches.length === 1) discovered.ANALYTICS_GA4_PROPERTY_ID = matches[0]
      else notes.push(`GA4: ${matches.length} propiedades coinciden con el identificador de medición existente.`)
    } catch (error) { notes.push(`No se pudo descubrir el Property ID de GA4: ${error.message}. Comprueba Analytics Admin API o indica el ID numérico.`) }
  }
  const file = path.join(root, '.env.local')
  let content = fs.readFileSync(file, 'utf8')
  const existing = parseEnv(content)
  for (const [key, value] of Object.entries(discovered)) {
    if (existing[key] || !/^[A-Za-z0-9_-]+$/.test(value)) continue
    const regex = new RegExp(`^${key}=[^\r\n]*`, 'm')
    content = regex.test(content) ? content.replace(regex, `${key}=${value}`) : content + `\n${key}=${value}\n`
    env[key] = value
  }
  if (Object.keys(discovered).length) fs.writeFileSync(file, content, 'utf8')
  return { variablesDiscovered: Object.keys(discovered), notes }
}
