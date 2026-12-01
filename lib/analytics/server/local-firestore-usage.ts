import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import type { Traffic } from '../types'
import type { loadFirestoreUsage } from './firestore-metrics'

// Imported ONLY in Astro dev. Production must never load personal CLI credentials.
export function localFirestoreUsage(project: string, traffic: Traffic | null): Promise<Awaited<ReturnType<typeof loadFirestoreUsage>>> {
  return new Promise((accept, reject) => {
    execFile(process.execPath, [resolve('scripts/read-firestore-usage.mjs'), project, ...(traffic ? [JSON.stringify(traffic.baseline)] : [])], { cwd: process.cwd(), windowsHide: true, timeout: 55_000, maxBuffer: 128_000 }, (error, stdout) => {
      if (error) return reject(new Error('No se pudo consultar Monitoring con Firebase CLI local; no se expone su credencial.'))
      try {
        const data = JSON.parse(stdout)
        if (!Array.isArray(data.resources) || !Array.isArray(data.notes) || typeof data.connected !== 'boolean') throw new Error()
        accept(data)
      } catch { reject(new Error('La consulta local no devolvió un agregado de Monitoring válido.')) }
    })
  })
}
