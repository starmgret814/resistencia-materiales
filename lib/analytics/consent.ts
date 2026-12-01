const STORAGE_KEY = 'mc361-analytics-consent-v1'
type Gtag = (...args: unknown[]) => void
declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
    mc361Analytics?: { loaded: boolean; lastPage: string; navigationBound: boolean }
  }
}

function readConsent() { try { return localStorage.getItem(STORAGE_KEY) } catch { return null } }

function clearAnalyticsCookies() {
  const domains = [location.hostname, `.${location.hostname}`]
  const parts = location.hostname.split('.')
  if (parts.length > 2) domains.push(`.${parts.slice(-2).join('.')}`)
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim()
    if (!/^_ga(?:_|$)/.test(name)) continue
    document.cookie = `${name}=; Max-Age=0; path=/`
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; path=/; domain=${domain}`
  }
}

export function bindAnalyticsConsent() {
  const root = document.querySelector<HTMLElement>('[data-analytics-consent]')
  const id = root?.dataset.measurementId
  if (!root || !id || !/^G-[A-Z0-9]+$/.test(id) || root.dataset.bound) return
  // Local QA must never create events in the real property, even in a production build.
  if (['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname) || location.hostname.endsWith('.localhost')) {
    root.hidden = true
    return
  }
  root.dataset.bound = 'true'
  const banner = root.querySelector<HTMLElement>('[data-analytics-banner]')
  const win = window as unknown as Window & Record<string, unknown>
  const state = window.mc361Analytics ||= { loaded: false, lastPage: '', navigationBound: false }

  const page = () => {
    if (location.pathname.startsWith('/workspace-mc361') || location.pathname.startsWith('/muestra-')) {
      win[`ga-disable-${id}`] = true
      state.lastPage = ''
      return
    }
    if (readConsent() !== 'granted') return
    win[`ga-disable-${id}`] = false
    const cleanURL = location.origin + location.pathname
    if (state.lastPage === cleanURL) return
    state.lastPage = cleanURL
    let referrer = ''
    try { referrer = document.referrer ? new URL(document.referrer).origin : '' } catch {}
    // A coarse access-context flag; never send email, uid, token, query, hash, or search text.
    const audience = document.cookie.split(';').some(cookie => cookie.trim() === 'workspace_audience=colaborador')
      ? 'colaborador'
      : 'publico'
    window.gtag?.('event', 'page_view', {
      page_location: cleanURL,
      page_referrer: referrer,
      page_title: document.title,
      workspace_audience: audience,
    })
  }

  const start = () => {
    win[`ga-disable-${id}`] = false
    if (!state.loaded) {
      state.loaded = true
      window.dataLayer ||= []
      // Google expects the arguments object in dataLayer, not a nested array.
      window.gtag ||= function () { window.dataLayer!.push(arguments) }
      window.gtag('consent', 'default', {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      })
      window.gtag('js', new Date())
      window.gtag('config', id, {
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        cookie_expires: 604800,
        cookie_update: false,
      })
      const script = document.createElement('script')
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
      script.async = true
      script.dataset.mc361Analytics = 'true'
      document.head.append(script)
    } else {
      window.gtag?.('consent', 'update', { analytics_storage: 'granted' })
    }
    page()
  }

  const decision = readConsent()
  if (banner) banner.hidden = decision !== null

  root.querySelector('[data-analytics-accept]')?.addEventListener('click', () => {
    try { localStorage.setItem(STORAGE_KEY, 'granted') } catch { if (banner) banner.hidden = true; return }
    if (banner) banner.hidden = true
    start()
  })

  root.querySelector('[data-analytics-reject]')?.addEventListener('click', () => {
    try { localStorage.setItem(STORAGE_KEY, 'denied') } catch {}
    if (banner) banner.hidden = true
    win[`ga-disable-${id}`] = true
    state.lastPage = ''
    window.gtag?.('consent', 'update', { analytics_storage: 'denied' })
    clearAnalyticsCookies()
    if (state.loaded) location.reload()
  })

  if (!state.navigationBound) {
    state.navigationBound = true
    document.addEventListener('astro:page-load', page)
    document.addEventListener('click', event => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-analytics-preferences]')) return
      const current = document.querySelector<HTMLElement>('[data-analytics-banner]')
      if (current) {
        current.hidden = false
        current.querySelector<HTMLButtonElement>('[data-analytics-reject]')?.focus()
      }
    })
  }

  if (decision === 'granted') start()
}
