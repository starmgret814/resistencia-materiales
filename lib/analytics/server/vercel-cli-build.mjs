// Build-time only: package the installed official CLI binary, never auth/config.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { copyFile, mkdir, chmod } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const runtimeCliFile = `.tmp/analytics-runtime/vercel${process.platform === 'win32' ? '.exe' : ''}`
export function vercelMetricsRuntime() {
  return {
    name: 'mc361:vercel-metrics-runtime',
    hooks: {
      'astro:build:start': async () => {
        if (process.env.VERCEL && process.platform !== 'linux') throw new Error('Production native assets must be built on Linux.')
        const root = fileURLToPath(new URL('../../../', import.meta.url))
        const require = createRequire(join(root, 'package.json'))
        const cliRequire = createRequire(require.resolve('vercel/package.json'))
        const native = cliRequire.resolve(`@vercel/vc-native-${process.platform}-${process.arch}/package.json`)
        const source = join(dirname(native), 'bin', process.platform === 'win32' ? 'vercel.exe' : 'vercel')
        const destination = join(root, runtimeCliFile)
        await mkdir(dirname(destination), { recursive: true })
        await copyFile(source, destination)
        if (process.platform !== 'win32') await chmod(destination, 0o755)
      },
    },
  }
}
