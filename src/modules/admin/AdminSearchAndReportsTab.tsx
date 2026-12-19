import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Bell, Check, Download, Printer, Search } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { EmptyState, inputClass, primaryBtnClass, secondaryBtnClass } from '../../components/ui/DataPrimitives';
import {
  ADMIN_STATUS_LABELS,
  type AdminAuditLogDoc,
  type AdminContractDoc,
  type AdministrativeDocumentDoc,
  type AdministrativeNotificationDoc,
  type DocumentArchiveDoc,
  type IncomingMailDoc,
  type InternalMemoDoc,
  type OutgoingMailDoc,
  type PartnershipAgreementDoc,
} from '../../types/admin';
import { AdminStatusBadge, printAdminPdf } from './adminHelpers';

interface AdminSearchAndReportsTabProps {
  documents: AdministrativeDocumentDoc[];
  contracts: AdminContractDoc[];
  agreements: PartnershipAgreementDoc[];
  incomingMail: IncomingMailDoc[];
  outgoingMail: OutgoingMailDoc[];
  memos: InternalMemoDoc[];
  archives: DocumentArchiveDoc[];
  notifications: AdministrativeNotificationDoc[];
  auditLogs: AdminAuditLogDoc[];
  onReload: () => Promise<void>;
}

interface SearchHit {
  source: string;
  reference: string;
  title: string;
  category: string;
  date: string;
  status: string;
  related: string;
}

export const AdminSearchAndReportsTab: React.FC<AdminSearchAndReportsTabProps> = ({
  documents,
  contracts,
  agreements,
  incomingMail,
  outgoingMail,
  memos,
  archives,
  notifications,
  auditLogs,
  onReload,
}) => {
  const { firebaseUser } = useAuth();
  const [subTab, setSubTab] = useState<'search' | 'notifications' | 'audit'>('search');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const allHits = useMemo<SearchHit[]>(() => {
    const hits: SearchHit[] = [];
    documents.forEach((d) =>
      hits.push({
        source: 'Document officiel',
        reference: d.reference,
        title: d.title,
        category: d.category,
        date: d.creationDate || '',
        status: d.status,
        related: [d.partnerName, d.professionalName, d.service, d.authorName].filter(Boolean).join(' · '),
      })
    );
    contracts.forEach((c) =>
      hits.push({
        source: 'Contrat',
        reference: c.reference,
        title: c.subject || c.contractType,
        category: c.contractType,
        date: c.startDate || '',
        status: c.status,
        related: [c.establishmentName, c.professionalName, c.parties, c.ownerName].filter(Boolean).join(' · '),
      })
    );
    agreements.forEach((a) =>
      hits.push({
        source: 'Convention',
        reference: a.reference,
        title: a.title,
        category: 'Partenariat',
        date: a.startDate || '',
        status: a.status,
        related: a.partnerName,
      })
    );
    incomingMail.forEach((m) =>
      hits.push({
        source: 'Courrier entrant',
        reference: m.registrationNumber,
        title: m.subject,
        category: m.category,
        date: m.receivedDate || '',
        status: m.status,
        related: [m.senderName, m.organization].filter(Boolean).join(' · '),
      })
    );
    outgoingMail.forEach((m) =>
      hits.push({
        source: 'Courrier sortant',
        reference: m.reference,
        title: m.subject,
        category: 'Correspondance',
        date: m.sentDate || '',
        status: m.status,
        related: [m.recipientName, m.organization, m.responsibleName].filter(Boolean).join(' · '),
      })
    );
    memos.forEach((mm) =>
      hits.push({
        source: 'Note interne',
        reference: mm.reference,
        title: mm.title,
        category: ADMIN_STATUS_LABELS[mm.memoType] || mm.memoType,
        date: mm.publishedDate || '',
        status: mm.status,
        related: mm.recipientsText,
      })
    );
    archives.forEach((ar) =>
      hits.push({
        source: 'Archive',
        reference: ar.reference,
        title: ar.title,
        category: ar.category,
        date: ar.year,
        status: 'archive',
        related: [ar.partnerName, ar.professionalName, ar.service].filter(Boolean).join(' · '),
      })
    );
    return hits;
  }, [documents, contracts, agreements, incomingMail, outgoingMail, memos, archives]);

  const filteredHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allHits.filter((h) => {
      if (sourceFilter && h.source !== sourceFilter) return false;
      if (statusFilter && h.status !== statusFilter) return false;
      if (!q) return true;
      return [h.reference, h.title, h.category, h.related, h.date]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allHits, query, sourceFilter, statusFilter]);

  const exportCsv = () => {
    const header = ['Type', 'Référence', 'Titre', 'Catégorie', 'Date', 'Statut', 'Lié à'];
    const esc = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
    const rows = filteredHits.map((h) =>
      [h.source, h.reference, h.title, h.category, h.date, ADMIN_STATUS_LABELS[h.status] || h.status, h.related]
        .map(esc)
        .join(';')
    );
    const csv = `\uFEFF${[header.map(esc).join(';'), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uem_rapport_administratif_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdfSummary = () => {
    const lines = filteredHits
      .slice(0, 80)
      .map((h) => `• [${h.source}] ${h.reference} — ${h.title} (${h.date}) | ${ADMIN_STATUS_LABELS[h.status] || h.status}`)
      .join('\n');
    printAdminPdf({
      title: 'RAPPORT DOCUMENTAIRE ADMINISTRATIF U.E.M.',
      reference: `RPT-${new Date().toISOString().slice(0, 10)}`,
      subtitle: `${filteredHits.length} élément(s) exporté(s)`,
      bodyText: lines || 'Aucun élément correspondant aux filtres sélectionnés.',
    });
  };

  const markRead = async (n: AdministrativeNotificationDoc) => {
    if (!n.id || !firebaseUser || n.recipientId !== firebaseUser.uid) return;
    try {
      await updateDoc(doc(db, 'administrative_notifications', n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `administrative_notifications/${n.id}`);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button type="button" onClick={() => setSubTab('search')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'search' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Recherche &amp; Exports ({allHits.length})
          </button>
          <button type="button" onClick={() => setSubTab('notifications')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'notifications' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Notifications ({unreadCount} non lues)
          </button>
          <button type="button" onClick={() => setSubTab('audit')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'audit' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Journal d&apos;audit ({auditLogs.length})
          </button>
        </div>

        {subTab === 'search' && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportCsv} className={secondaryBtnClass}>
              <Download className="h-4 w-4" />
              <span>Export Excel (CSV)</span>
            </button>
            <button type="button" onClick={exportPdfSummary} className={primaryBtnClass}>
              <Printer className="h-4 w-4" />
              <span>Export PDF</span>
            </button>
          </div>
        )}
      </div>

      {subTab === 'search' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Référence, titre, partenaire, professionnel, date..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className={`${inputClass} w-48`} aria-label="Source">
              <option value="">Toutes les sources</option>
              <option value="Document officiel">Document officiel</option>
              <option value="Contrat">Contrat</option>
              <option value="Convention">Convention</option>
              <option value="Courrier entrant">Courrier entrant</option>
              <option value="Courrier sortant">Courrier sortant</option>
              <option value="Note interne">Note interne</option>
              <option value="Archive">Archive</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputClass} w-44`} aria-label="Statut">
              <option value="">Tous statuts</option>
              <option value="brouillon">Brouillon</option>
              <option value="valide">Validé</option>
              <option value="actif">Actif</option>
              <option value="en_attente_signature">En attente de signature</option>
              <option value="signe">Signé</option>
              <option value="archive">Archivé</option>
            </select>
          </div>

          {filteredHits.length === 0 ? (
            <EmptyState title="Aucun résultat trouvé" description="Modifiez vos filtres ou ajoutez des documents dans les onglets correspondants." />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Réf. / Titre</th>
                    <th className="px-4 py-3">Catégorie</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredHits.map((h, i) => (
                    <tr key={`${h.source}-${h.reference}-${i}`}>
                      <td className="px-4 py-3 text-xs font-medium text-[#2567E8]">{h.source}</td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono text-[11px] text-slate-500">{h.reference}</p>
                        <p className="font-medium text-slate-900">{h.title}</p>
                        {h.related && <p className="text-slate-500">{h.related}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{h.category}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{h.date || '—'}</td>
                      <td className="px-4 py-3"><AdminStatusBadge status={h.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'notifications' && (
        notifications.length === 0 ? (
          <EmptyState title="Aucune notification administrative" description="Les alertes de courriers, contrats, échéances, conventions et réunions apparaîtront ici." />
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`flex flex-wrap items-center justify-between gap-3 border px-4 py-3 text-xs ${
                  n.read ? 'border-slate-200 bg-white' : 'border-[#2567E8]/40 bg-[#EDF4FF]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#2567E8]" />
                  <div>
                    <p className="font-semibold text-slate-900">{n.title}</p>
                    <p className="text-slate-600">{n.body}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400">{formatTimestamp(n.createdAt)}</p>
                  </div>
                </div>
                {!n.read && n.recipientId === firebaseUser?.uid && (
                  <button
                    type="button"
                    onClick={() => void markRead(n)}
                    className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Check className="h-3.5 w-3.5 text-[#088A26]" />
                    <span>Marquer lue</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {subTab === 'audit' && (
        auditLogs.length === 0 ? (
          <EmptyState title="Aucune entrée d'audit" description="Toutes les opérations administratives sensibles sont enregistrées de manière immuable (lecture seule)." />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Auteur</th>
                  <th className="px-4 py-3">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">{formatTimestamp(l.createdAt)}</td>
                    <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#2567E8]">{l.action}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{l.actorName} ({l.actorRole})</td>
                    <td className="px-4 py-3 text-xs text-slate-700">{l.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
};
