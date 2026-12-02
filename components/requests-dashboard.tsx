import { useState, useEffect } from 'react';
import { auth, db } from '@/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { loadCourseCatalog } from '@/lib/course-structure-store';
import { shortSectionSlug } from '@/lib/course-structure';
import { findSubtopicTitle } from '@/lib/course-titles';
import { workspaceButtonClass } from '@/lib/workspace-controls';
import { Loader2, FileText, ChevronRight, MessageSquare, CheckCircle2 } from 'lucide-react';

interface DraftRequest {
  id: string;
  chapterId: string;
  slug: string;
  title: string;
  sectionId?: string;
  authorEmail: string;
  updatedAt: string;
  status: string;
}

export default function RequestsDashboard() {
  const [requests, setRequests] = useState<DraftRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    try {
      setLoading(true);
      setLoadError('');
      await auth.authStateReady();
      if (!auth.currentUser) throw new Error('Inicia sesión nuevamente para cargar las solicitudes.');
      const q = query(collection(db, 'drafts'), where("status", "==", "pending_approval"));
      const [snap, currentChapters] = await Promise.all([
        getDocs(q),
        loadCourseCatalog(),
      ]);
      const reqs: DraftRequest[] = [];
      snap.forEach(d => {
        const data = d.data() as Omit<DraftRequest, 'id'>;
        const ch = currentChapters.find(c => c.number === data.chapterId);
        const sec = ch?.sections.find(s => {
          if (!s.slug) return s.id === data.slug;
          return s.slug === data.slug || shortSectionSlug(s) === data.slug || s.id === data.slug;
        });
        reqs.push({
          id: d.id,
          ...data,
          title: sec?.title || findSubtopicTitle(currentChapters, data.chapterId, data.slug) || data.title || data.slug,
          sectionId: sec?.id
        });
      });
      // Sort by newest first
      reqs.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      setRequests(reqs);
    } catch (e) {
      console.error(e);
      setLoadError(e instanceof Error ? e.message : 'No se pudieron cargar las solicitudes. Comprueba la conexión y reintenta.');
    } finally {
      setLoading(false);
    }
  };

  const formatName = (email: string) => {
    if (!email) return 'Desconocido';
    const parts = email.split('@')[0].split('.');
    if (parts.length >= 3) {
      const nombre = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
      const apellido = parts[1].charAt(0).toUpperCase() + parts[1].slice(1);
      return `${nombre} ${apellido}`;
    }
    return email.split('@')[0];
  };

  const timeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    const seconds = Math.round((new Date().getTime() - date.getTime()) / 1000);
    const minutes = Math.round(seconds / 60);
    const hours = Math.round(minutes / 60);
    const days = Math.round(hours / 24);

    if (seconds < 60) return "hace un momento";
    if (minutes < 60) return `hace ${minutes} min`;
    if (hours < 24) return `hace ${hours} horas`;
    if (days === 1) return `hace 1 día`;
    if (days < 30) return `hace ${days} días`;
    return date.toLocaleDateString('es-PE');
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-[#8B0000]" />
      </div>
    );
  }

  return (
    <div data-workspace-module className="max-w-6xl mx-auto p-6 text-[#3b2022]">
      {loadError && <div role="alert" className="mb-5 rounded-lg border border-[#d5baba] bg-[#f8eaea] p-4 text-sm"><p>{loadError}</p><button type="button" onClick={() => void fetchRequests()} className={`${workspaceButtonClass()} mt-3`}>Reintentar carga</button></div>}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-sans font-bold text-[#4b1719]">Solicitudes de Revisión</h1>
          <p className="text-sm text-[#8b6d6d] mt-1">Revisa y aprueba el contenido editado por los colaboradores.</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E5D7D4] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5D7D4] bg-[#fbf7f4] flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#8b6d6d]" />
          <h3 className="font-semibold text-[#3E3030]">Pendientes de Aprobación</h3>
          <span className="ml-2 bg-[#f8eaea] text-[#8B0000] px-2 py-0.5 rounded-full text-xs font-bold">
            {requests.length}
          </span>
        </div>
        
        <div className="divide-y divide-[#E5D7D4]">
          {requests.length === 0 && loadError ? <p className="px-6 py-12 text-sm text-[#756565]">La lista estará disponible cuando se complete la carga.</p> : requests.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <CheckCircle2 className="w-12 h-12 text-[#d1e8da] mx-auto mb-3" />
              <p className="text-[#5A4A4A] font-semibold">¡Todo al día!</p>
              <p className="text-sm text-[#756565] mt-1">No hay ninguna solicitud pendiente de revisión.</p>
            </div>
          ) : (
            requests.map(req => (
              <a 
                key={req.id}
                href={`/workspace-mc361/content/chapters/${req.chapterId}/edit?slug=${req.slug}&from=requests`}
                data-astro-reload
                className="group flex flex-col gap-4 px-4 py-3 hover:bg-[#FCF9F7] transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#f5ecec] flex items-center justify-center text-[#7d6060] shrink-0 group-hover:bg-[#8B0000] group-hover:text-white transition-colors">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="flex flex-wrap items-center gap-2 font-semibold text-[#3E3030] group-hover:text-[#8B0000] transition-colors">
                      {req.sectionId && (
                        <span className="inline-flex shrink-0 items-center justify-center rounded bg-[#8B0000]/10 px-1.5 py-0.5 font-mono text-xs font-bold text-[#8B0000] border border-[#8B0000]/20">
                          {req.sectionId}
                        </span>
                      )}
                      <span className="min-w-0 break-words">Capítulo {req.chapterId} · {req.title}</span>
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-xs font-medium text-[#756565]">
                        Editado por <strong className="text-[#5A4A4A]">{formatName(req.authorEmail)}</strong>
                      </span>
                      <span className="w-1 h-1 rounded-full bg-[#d8c2c2]" />
                      <span className="text-xs text-[#967070]">
                        {timeAgo(req.updatedAt)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3 pl-[52px] sm:pl-0">
                  <span className="px-3 py-1 bg-[#fff8ed] text-[#b47a2b] text-xs font-bold rounded-md border border-[#fce9cc]">
                    Revisar cambios
                  </span>
                  <ChevronRight className="w-5 h-5 text-[#dcc3c3] group-hover:text-[#8B0000] transition-colors" />
                </div>
              </a>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
