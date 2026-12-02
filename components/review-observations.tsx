import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { MessageSquare, Plus, RefreshCw, CheckCircle2, Trash2, X, Circle } from 'lucide-react'
import { workspaceFetch } from '@/lib/workspace-api'
import { workspaceButtonClass, workspaceInputClass } from '@/lib/workspace-controls'
import { canDeleteObservationMessage, type ObservationAnchor, type ReviewObservation } from '@/lib/review-observations'
import { workspaceDisplayName } from '@/lib/workspace-names'
import WorkspaceSecondaryActions from '@/components/workspace-secondary-actions'
import { onAuthStateChanged } from 'firebase/auth'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase'

const anchorNames = { text: 'Texto', equation: 'Ecuación', figure: 'Figura', table: 'Tabla', section: 'Sección' }
const date = (value: string) => new Date(value).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
export default function ReviewObservations({ chapter, slug, session, anchor, onClearAnchor, onLocate, onCount, onClose, isOpen = true }: {
  chapter: string; slug: string; anchor: ObservationAnchor | null; onClearAnchor: () => void;
  session: { email: string; role: string; displayName?: string };
  onClose: () => void; onLocate: (anchor: ObservationAnchor) => void; onCount: (count: number | null, partial: boolean) => void; isOpen?: boolean
}) {
  const canReview = session.role === 'admin'
  const [items, setItems] = useState<ReviewObservation[]>([])
  const [authorNames, setAuthorNames] = useState<Record<string, string>>({})
  const [nextPage, setNextPage] = useState('')
  const [filter, setFilter] = useState<'all' | 'pending' | 'resolved'>('all')
  const [creating, setCreating] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [pendingIds, setPendingIds] = useState<string[] | null>(null)
  const [seenIds, setSeenIds] = useState<string[]>([])
  const [seenScope, setSeenScope] = useState('')
  const seenKey = `mc361:seen-observations:v1:${encodeURIComponent(session.email)}:${chapter}:${slug}`
  const inFlight = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const endpoint = `/api/review-observations?${new URLSearchParams({ chapter, slug })}`
  const load = useCallback(async (page = '', signal?: AbortSignal) => {
    setLoading(true); setError('')
    try {
      const response = await workspaceFetch(`${endpoint}${page ? `&page=${encodeURIComponent(page)}` : ''}`, { signal })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      if (signal?.aborted) return
      setItems(previous => page ? [...previous, ...data.observations.filter((item: ReviewObservation) => !previous.some(existing => existing.id === item.id))] : data.observations)
      setNextPage(data.nextPage)
      setAuthorNames(previous => ({ ...previous, ...(data.authorNames || {}) }))
    } catch (error) { if (!signal?.aborted) setError(error instanceof Error ? error.message : 'No se pudieron cargar las observaciones.') }
    finally { if (!signal?.aborted) setLoading(false) }
  }, [endpoint])
  useEffect(() => {
    const controller = new AbortController()
    const unsubscribe = onAuthStateChanged(auth, user => {
      if (user?.email === session.email) void load('', controller.signal)
    })
    return () => { controller.abort(); unsubscribe() }
  }, [load, isOpen, session.email])
  useEffect(() => { if (canReview && anchor) setCreating(true) }, [anchor, canReview])
  useEffect(() => { if (creating) input.current?.focus() }, [creating, anchor])
  const pending = items.filter(item => item.status === 'pending').length
  useEffect(() => {
    const restore = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(seenKey) || '[]')
        setSeenIds(Array.isArray(saved) ? saved.filter((id: unknown): id is string => typeof id === 'string') : [])
      } catch { setSeenIds([]) }
      setSeenScope(seenKey)
    }
    restore()
    const synchronize = (event: StorageEvent) => { if (event.key === seenKey || event.key === null) restore() }
    window.addEventListener('storage', synchronize)
    return () => window.removeEventListener('storage', synchronize)
  }, [seenKey])
  useEffect(() => {
    if (seenScope !== seenKey || !isOpen || loading || error) return
    const markVisibleNotes = () => {
      if (document.visibilityState !== 'visible') return
      const displayed = items.filter(item => filter === 'all' || item.status === filter).map(item => item.id)
      if (!displayed.some(id => !seenIds.includes(id))) return
      const updated = [...new Set([...seenIds, ...displayed])]
      setSeenIds(updated)
      try { localStorage.setItem(seenKey, JSON.stringify(updated)) } catch { /* Keep the read state for this session when storage is unavailable. */ }
    }
    markVisibleNotes()
    document.addEventListener('visibilitychange', markVisibleNotes)
    return () => document.removeEventListener('visibilitychange', markVisibleNotes)
  }, [seenScope, seenKey, isOpen, loading, error, items, filter, seenIds])
  useEffect(() => {
    if (pendingIds === null || seenScope !== seenKey) { onCount(null, false); return }
    const unseen = pendingIds.filter(id => !seenIds.includes(id)).length
    onCount(Math.min(unseen, 100), unseen > 100)
  }, [pendingIds, seenIds, seenScope, seenKey, onCount])
  useEffect(() => {
    let stop: (() => void) | undefined
    setPendingIds(null)
    const unsubscribe = onAuthStateChanged(auth, user => {
      stop?.(); setPendingIds(null)
      if (user?.email !== session.email) return
      stop = onSnapshot(query(collection(db, 'contentReviews', chapter, 'sections', slug, 'observations'), where('status', '==', 'pending')), { includeMetadataChanges: true }, snapshot => {
        if (!snapshot.metadata.fromCache) setPendingIds(snapshot.docs.map(item => item.id))
      }, () => setPendingIds(null))
    })
    return () => { stop?.(); unsubscribe() }
  }, [chapter, slug, session.email])
  async function mutate(body: unknown, method: 'POST' | 'PATCH' | 'DELETE') {
    if (inFlight.current || loading || method === 'POST' && !canReview) return false
    inFlight.current = true; setBusy(true); setError('')
    try {
      const response = await workspaceFetch(endpoint, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setItems(previous => data.deletedId ? previous.filter(item => item.id !== data.deletedId) : method === 'POST' ? [data, ...previous] : previous.map(item => item.id === data.id ? data : item))
      if (data.deletedId) requestAnimationFrame(() => window.document.querySelector<HTMLButtonElement>('.observation-add, [aria-controls="editor-notes-panel"]')?.focus())
      return true
    } catch (error) { setError(error instanceof Error ? error.message : 'No se pudo guardar.'); return false }
    finally { inFlight.current = false; setBusy(false) }
  }
  return <section className="review-observations" aria-labelledby="observations-title">
    <div className="workspace-panel-heading observation-panel-heading"><h2 id="observations-title">Observaciones{!loading && !error && <span className="observation-pending-count" title={`${pending} pendientes${nextPage ? ' cargadas' : ''}`}>{pending}{nextPage ? '+' : ''}<span className="sr-only"> pendientes</span></span>}</h2><div className="observation-heading-actions">{canReview && <button type="button" className="observation-add" aria-label="Agregar nota" title="Agregar observación general" onClick={() => { setCreating(true); setTimeout(() => input.current?.focus(), 0) }}><Plus size={15} aria-hidden="true" /><span>Nota</span></button>}<button type="button" aria-label="Actualizar observaciones" title="Actualizar observaciones" disabled={loading || busy} onClick={() => void load()}><RefreshCw size={14} aria-hidden="true" /></button><button type="button" aria-label="Contraer observaciones" title="Contraer observaciones" onClick={onClose}><X size={16} aria-hidden="true" /></button></div></div>
    {canReview && creating && <form className="observation-composer" onSubmit={async event => { event.preventDefault(); if (await mutate({ text, anchor }, 'POST')) { setText(''); setCreating(false); onClearAnchor() } }}>
      {anchor && <div className="observation-reference"><span>{anchorNames[anchor.kind]}: {anchor.quote}</span><button type="button" disabled={busy} onClick={onClearAnchor}>Quitar referencia</button></div>}
      <label>Nueva observación<textarea ref={input} required maxLength={5000} value={text} disabled={busy} onChange={event => setText(event.target.value)} className={workspaceInputClass()} /></label>
      <div className="observation-actions"><button disabled={busy || loading || !text.trim()} className={workspaceButtonClass('primary')}>{busy ? 'Guardando…' : 'Guardar nota'}</button><button type="button" disabled={busy} className={workspaceButtonClass('quiet')} onClick={() => { setCreating(false); onClearAnchor() }}>Cancelar</button></div>
    </form>}
    <div className="observation-filters" role="group" aria-label="Filtrar observaciones">{([['all', 'Todas'], ['pending', 'Pendientes'], ['resolved', 'Resueltas']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label} ({value === 'all' ? items.length : value === 'pending' ? pending : items.length - pending})</button>)}</div>
    {error && <p role="alert" className="workspace-panel-error">{error} <button type="button" disabled={busy || loading} onClick={() => void load()}>Reintentar carga</button></p>}
    {loading && <div className="observation-loading" role="status"><span /><span /><span /><p>Cargando observaciones…</p></div>}
    {!loading && !error && !items.some(item => filter === 'all' || item.status === filter) && <p className="workspace-panel-hint">{filter !== 'all' ? 'No hay observaciones en este estado.' : canReview ? 'No hay observaciones. Selecciona un fragmento en Lectura o usa + Nota para comenzar.' : 'Todavía no hay observaciones de revisión para este subtema.'}</p>}
    <div className="observation-list">{items.filter(item => filter === 'all' || item.status === filter).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(item => <ObservationCard key={item.id} item={item} session={session} authorNames={authorNames} busy={busy || loading} error={error} onLocate={onLocate} onDelete={eventId => mutate({ id: item.id, ...(eventId ? { eventId } : {}) }, 'DELETE')} onEvent={(kind, text = '') => mutate({ id: item.id, kind, text }, 'PATCH')} />)}</div>
    {nextPage && <button type="button" disabled={loading || busy} className={workspaceButtonClass()} onClick={() => void load(nextPage)}>Cargar más observaciones</button>}

  </section>
}

function ObservationCard({ item, session, authorNames, busy, error, onLocate, onEvent, onDelete }: { item: ReviewObservation; session: { email: string; role: string; displayName?: string }; authorNames: Record<string, string>; busy: boolean; error: string; onLocate: (anchor: ObservationAnchor) => void; onEvent: (kind: 'reply' | 'resolve' | 'reopen', text?: string) => Promise<boolean>; onDelete: (eventId?: string) => Promise<boolean> }) {
  const [reply, setReply] = useState('')
  const [replying, setReplying] = useState(false)
  const replyCount = item.events.filter(event => event.kind === 'reply').length
  const thread = useRef<HTMLDetailsElement>(null)
  const replyInput = useRef<HTMLTextAreaElement>(null)
  const name = (email: string) => workspaceDisplayName(email, authorNames[email] || (email === session.email ? session.displayName : undefined))
  const initials = (email: string) => name(email).split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join('').toLocaleUpperCase('es')
  useEffect(() => { if (replying) { if (thread.current) thread.current.open = true; replyInput.current?.focus() } }, [replying])
  const [deleting, setDeleting] = useState<{ eventId?: string } | null>(null)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const cancelDelete = useRef<HTMLButtonElement>(null)
  const deletionTrigger = useRef<HTMLElement | null>(null)
  const dialogId = useId()
  useEffect(() => {
    if (deleting && !dialog.current?.open) { dialog.current?.showModal(); cancelDelete.current?.focus() }
    else if (!deleting) dialog.current?.close()
  }, [deleting])
  function confirmDeletion(eventId: string | undefined, trigger: HTMLElement) {
    deletionTrigger.current = trigger
    setDeleteFailed(false); setDeleting({ eventId })
  }
  return <article className="observation-card" data-status={item.status}>
    <header><span className="observation-avatar" aria-hidden="true">{initials(item.author)}</span><div className="observation-author"><strong title={item.author}>{name(item.author)}</strong><time dateTime={item.createdAt}>{date(item.createdAt)}</time></div><div className="observation-card-tools"><span className="observation-status" title={item.status === 'pending' ? 'Pendiente' : 'Resuelta'}>{item.status === 'resolved' ? <CheckCircle2 size={14} aria-hidden="true" /> : <Circle size={7} fill="currentColor" aria-hidden="true" />}<span className="sr-only">{item.status === 'pending' ? 'Pendiente' : 'Resuelta'}</span></span>{canDeleteObservationMessage(item.author, session) && <WorkspaceSecondaryActions label="Más acciones de la observación">{session.role === 'admin' && <button type="button" disabled={busy} className="observation-resolve" onClick={() => void onEvent(item.status === 'pending' ? 'resolve' : 'reopen')}><CheckCircle2 size={14} aria-hidden="true" /><span>{item.status === 'pending' ? 'Resolver observación' : 'Reabrir observación'}</span></button>}<button type="button" disabled={busy} title="Eliminar observación" onClick={event => confirmDeletion(undefined, event.currentTarget.closest('details')?.querySelector('summary') || event.currentTarget)}><Trash2 size={14} aria-hidden="true" /><span>Eliminar observación</span></button></WorkspaceSecondaryActions>}</div></header>
    {item.anchor && <button type="button" className="observation-anchor" title="Ir al elemento en la lectura" onClick={() => onLocate(item.anchor!)}>{anchorNames[item.anchor.kind]} · {item.anchor.quote}</button>}
    <p>{item.text}</p>
    <details ref={thread} className="observation-thread" hidden={!item.events.length && !replying}><summary>{replyCount ? `${replyCount} ${replyCount === 1 ? 'respuesta' : 'respuestas'}` : replying ? 'Responder' : 'Historial'}{replyCount > 0 && item.events.some(event => event.kind !== 'reply') ? ' · Historial' : ''}</summary>
      <ol className="observation-history">{item.events.map(event => <li key={event.id} data-kind={event.kind}><div className="observation-reply-heading">{event.kind === 'reply' && <span className="observation-avatar" aria-hidden="true">{initials(event.author)}</span>}<div className="observation-author"><strong title={event.author}>{name(event.author)}</strong><time dateTime={event.at}>{date(event.at)}</time></div>{event.kind === 'reply' && canDeleteObservationMessage(event.author, session) && <WorkspaceSecondaryActions label={`Acciones de respuesta de ${name(event.author)}`}><button type="button" disabled={busy} className="observation-delete-reply" aria-label={`Eliminar respuesta de ${name(event.author)}`} title="Eliminar respuesta" onClick={click => confirmDeletion(event.id, click.currentTarget.closest('details')?.querySelector('summary') || click.currentTarget)}><Trash2 size={14} aria-hidden="true" /><span>Eliminar respuesta</span></button></WorkspaceSecondaryActions>}</div><p>{event.kind === 'reply' ? event.text : event.kind === 'resolve' ? 'Resolvió la observación.' : event.kind === 'reopen' ? 'Reabrió la observación.' : 'Eliminó una respuesta.'}</p></li>)}</ol>
      {replying && <form onSubmit={async event => { event.preventDefault(); if (await onEvent('reply', reply)) { setReply(''); setReplying(false) } }}><label><span className="sr-only">Responder a la observación</span><textarea ref={replyInput} placeholder="Escribe una respuesta…" required maxLength={5000} disabled={busy} value={reply} onChange={event => setReply(event.target.value)} className={workspaceInputClass()} /></label><div className="observation-actions"><button disabled={busy || !reply.trim()} className={workspaceButtonClass()}>Enviar respuesta</button><button type="button" disabled={busy} className={workspaceButtonClass('quiet')} onClick={() => setReplying(false)}>Cancelar</button></div></form>}

    </details>
    <dialog ref={dialog} className="observation-delete-dialog" aria-labelledby={`${dialogId}-title`} aria-describedby={`${dialogId}-description`} onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation() }} onCancel={event => { if (busy) event.preventDefault(); else setDeleting(null) }} onClose={() => { setDeleting(null); if (deletionTrigger.current?.isConnected) deletionTrigger.current.focus(); else dialog.current?.closest('article')?.querySelector<HTMLButtonElement>('.observation-reply-action')?.focus() }}>
      <h2 id={`${dialogId}-title`}>{deleting?.eventId ? 'Eliminar respuesta' : 'Eliminar observación'}</h2>
      <p id={`${dialogId}-description`}>{deleting?.eventId ? 'Se quitará el texto de esta respuesta y quedará registrada la eliminación. Las demás intervenciones se conservan.' : 'También se eliminarán todas las respuestas de esta observación. Esta acción no se puede deshacer.'}</p>
      {deleteFailed && <p role="alert" className="workspace-panel-error">{error || 'No se pudo eliminar el mensaje. Vuelve a intentarlo.'}</p>}
      <div className="observation-actions"><button ref={cancelDelete} type="button" disabled={busy} className={workspaceButtonClass()} onClick={() => setDeleting(null)}>Cancelar</button><button type="button" disabled={busy} className={workspaceButtonClass('primary')} onClick={async () => { if (!deleting) return; setDeleteFailed(false); if (await onDelete(deleting.eventId)) setDeleting(null); else setDeleteFailed(true) }}>{busy ? 'Eliminando…' : 'Eliminar'}</button></div>
    </dialog>
    {!replying && <button type="button" className="observation-reply-action" disabled={busy} onClick={() => setReplying(true)}><MessageSquare size={13} aria-hidden="true" />Responder</button>}
  </article>
}
