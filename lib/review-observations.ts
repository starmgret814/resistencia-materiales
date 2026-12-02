/** Private discussion attached to the existing chapter review workflow. */
export type ObservationAnchor = { kind: 'text' | 'equation' | 'figure' | 'table' | 'section'; quote: string; targetId: string }
export type ObservationEvent = { id: string; kind: 'reply' | 'resolve' | 'reopen' | 'delete-reply'; text: string; author: string; at: string; targetId?: string; targetIndex?: number }
export type ReviewObservation = {
  id: string; text: string; author: string; createdAt: string; status: 'pending' | 'resolved';
  anchor: ObservationAnchor | null; events: ObservationEvent[]
}

export function validObservationAnchor(value: unknown): value is ObservationAnchor | null {
  if (value === null) return true
  if (!value || typeof value !== 'object') return false
  const anchor = value as ObservationAnchor
  return ['text', 'equation', 'figure', 'table', 'section'].includes(anchor.kind)
    && typeof anchor.quote === 'string' && anchor.quote.length > 0 && anchor.quote.length <= 1000
    && typeof anchor.targetId === 'string' && anchor.targetId.length <= 300
}

export function appendObservationEvent(observation: ReviewObservation, kind: ObservationEvent['kind'], text: string, author: string): ReviewObservation {
  if (!['reply', 'resolve', 'reopen'].includes(kind)) throw new Error('Acción no válida.')
  if (observation.events.length >= 200) throw new Error('Esta conversación alcanzó su límite de 200 eventos. Crea otra observación para continuar.')
  if (kind === 'reply' && (!text.trim() || text.length > 5000)) throw new Error('La respuesta debe tener entre 1 y 5000 caracteres.')
  if (kind === 'resolve' && observation.status !== 'pending' || kind === 'reopen' && observation.status !== 'resolved') throw new Error('El estado cambió. Actualiza las observaciones.')
  return { ...observation, status: kind === 'resolve' ? 'resolved' : kind === 'reopen' ? 'pending' : observation.status,
    events: [...observation.events, { id: crypto.randomUUID(), kind, text: kind === 'reply' ? text.trim() : '', author, at: new Date().toISOString() }] }
}

export function canDeleteObservationMessage(author: string, session: { email: string; role: string }): boolean {
  return session.role === 'admin' || author === session.email
}

/** Erase the reply text while recording who removed it, without losing other interventions. */
export function deleteObservationReply(observation: ReviewObservation, replyId: string, session: { email: string; role: string }): ReviewObservation {
  const index = observation.events.findIndex(event => event.id === replyId && event.kind === 'reply')
  if (index < 0) throw new Error('La respuesta ya no está disponible. Actualiza la conversación.')
  const target = observation.events[index]
  if (!canDeleteObservationMessage(target.author, session)) throw new Error('Solo el autor o un administrador puede eliminar este mensaje.')
  return { ...observation, events: [...observation.events.filter((_, position) => position !== index), {
    id: crypto.randomUUID(), kind: 'delete-reply', text: '', author: session.email, at: new Date().toISOString(), targetId: replyId, targetIndex: index,
  }] }
}
