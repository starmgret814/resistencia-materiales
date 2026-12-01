// Allowlisted provider codes only. Never log bodies, URLs, argv or credentials.
const code = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_.:/-]{1,120}$/.test(value) ? value : undefined
export function googleFailure(host: string, status: number, body: any) {
  const detail = body?.error?.details?.find((item: any) => code(item.reason))
  return { event: 'analytics.provider_error', provider: host, http: status,
    code: code(typeof body?.error === 'string' ? body.error : body?.error?.status), reason: code(detail?.reason),
    permission: code(detail?.metadata?.permission),
    billingRequired: /requires billing to be enabled/i.test(body?.error?.message || '') }
}
export function cliFailure(error: any, stderr: string) {
  let envelope: any
  try { envelope = JSON.parse(stderr.trim()) } catch {
    // Progress/warnings may precede the JSON error. Only read a structured error.
    for (const line of stderr.split('\n').reverse()) {
      try { const item = JSON.parse(line); if (item?.status === 'error') { envelope = item; break } } catch { /* Never expose raw stderr. */ }
    }
  }
  const http = Number(envelope?.data?.httpStatus)
  return { event: 'analytics.cli_error', provider: 'vercel',
    exit: typeof error?.code === 'number' ? error.code : code(error?.code),
    signal: code(error?.signal), timedOut: error?.killed === true,
    http: Number.isInteger(http) && http >= 400 && http <= 599 ? http : undefined,
    code: code(envelope?.data?.code), reason: code(envelope?.reason) }
}
export function safeFailure(error: unknown) {
  // Only our sanitized diagnostics may cross the admin API boundary.
  if (error instanceof Error && error.message.startsWith('Diagnóstico: ')) return error.message
  return 'Consulta fallida; revisa los eventos analytics.provider_error o analytics.cli_error en los logs.'
}
