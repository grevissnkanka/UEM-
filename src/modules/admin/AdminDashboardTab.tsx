import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { formatTimestamp } from '../../lib/firebase';
import { EmptyState } from '../../components/ui/DataPrimitives';
import {
  isExpiringSoon,
  type AdminAuditLogDoc,
  type AdminContractDoc,
  type AdministrativeDocumentDoc,
  type AdminTaskDoc,
  type DocumentArchiveDoc,
  type IncomingMailDoc,
  type OutgoingMailDoc,
  type PartnerDoc,
  type PartnershipAgreementDoc,
} from '../../types/admin';

interface AdminDashboardTabProps {
  documents: AdministrativeDocumentDoc[];
  contracts: AdminContractDoc[];
  partners: PartnerDoc[];
  agreements: PartnershipAgreementDoc[];
  archives: DocumentArchiveDoc[];
  incomingMail: IncomingMailDoc[];
  outgoingMail: OutgoingMailDoc[];
  tasks: AdminTaskDoc[];
  auditLogs: AdminAuditLogDoc[];
  onNavigateTab: (tab: string) => void;
}

export const AdminDashboardTab: React.FC<AdminDashboardTabProps> = ({
  documents,
  contracts,
  partners,
  agreements,
  archives,
  incomingMail,
  outgoingMail,
  tasks,
  auditLogs,
  onNavigateTab,
}) => {
  const totalDocs = documents.length;
  const activeContracts = contracts.filter(
    (c) => c.status === 'actif' || c.status === 'active' || c.status === 'signe'
  ).length;
  const pendingSigContracts = contracts.filter((c) => c.status === 'en_attente_signature').length;
  const activeAgreements = agreements.filter((a) => a.status === 'actif').length;
  const totalPartners = partners.filter((p) => p.status !== 'archive').length;
  const archivedCount = archives.length + documents.filter((d) => d.archived).length;
  const receivedMail = incomingMail.length;
  const sentMail = outgoingMail.filter((m) => m.status === 'envoye').length;
  const expiringCount =
    documents.filter((d) => !d.archived && isExpiringSoon(d.expirationDate, 30)).length +
    contracts.filter((c) => !c.archived && isExpiringSoon(c.endDate, 30)).length +
    agreements.filter((a) => a.status !== 'archive' && isExpiringSoon(a.endDate, 30)).length;
  const pendingTasks = tasks.filter(
    (t) => t.status === 'nouvelle' || t.status === 'attribuee' || t.status === 'en_cours' || t.status === 'en_attente'
  ).length;
  const incompleteDossiers = documents.filter((d) => d.incomplete && !d.archived).length;

  const kpis = [
    { label: 'Total documents', value: totalDocs, color: 'text-slate-900', tab: 'documents' },
    { label: 'Contrats actifs', value: activeContracts, color: 'text-[#088A26]', tab: 'contracts' },
    { label: 'En attente de signature', value: pendingSigContracts, color: pendingSigContracts > 0 ? 'text-[#2567E8]' : 'text-slate-700', tab: 'contracts' },
    { label: 'Conventions actives', value: activeAgreements, color: 'text-[#088A26]', tab: 'partnerships' },
    { label: 'Partenariats', value: totalPartners, color: 'text-[#2567E8]', tab: 'partnerships' },
    { label: 'Documents archivés', value: archivedCount, color: 'text-slate-700', tab: 'documents' },
    { label: 'Courriers reçus', value: receivedMail, color: 'text-[#2567E8]', tab: 'mail' },
    { label: 'Courriers envoyés', value: sentMail, color: 'text-[#088A26]', tab: 'mail' },
    { label: 'Arrivant à expiration', value: expiringCount, color: expiringCount > 0 ? 'text-[#B42318]' : 'text-slate-700', tab: 'contracts' },
    { label: 'Tâches en attente', value: pendingTasks, color: pendingTasks > 0 ? 'text-[#2567E8]' : 'text-slate-700', tab: 'tasks' },
    { label: 'Dossiers incomplets', value: incompleteDossiers, color: incompleteDossiers > 0 ? 'text-[#B42318]' : 'text-slate-700', tab: 'documents' },
  ];

  const chartData = [
    { label: 'Documents', valeur: totalDocs },
    { label: 'Contrats', valeur: activeContracts },
    { label: 'Signatures', valeur: pendingSigContracts },
    { label: 'Conventions', valeur: activeAgreements },
    { label: 'Entrants', valeur: receivedMail },
    { label: 'Sortants', valeur: sentMail },
    { label: 'Tâches', valeur: pendingTasks },
    { label: 'Archives', valeur: archivedCount },
  ];

  return (
    <div className="space-y-6">
      {(expiringCount > 0 || pendingSigContracts > 0 || incompleteDossiers > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2567E8]/30 bg-[#EDF4FF] px-4 py-3 text-xs text-[#1A4EC2]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              <strong>{expiringCount}</strong> échéance(s) ≤ 30 jours ·{' '}
              <strong>{pendingSigContracts}</strong> contrat(s) en attente de signature ·{' '}
              <strong>{incompleteDossiers}</strong> dossier(s) incomplet(s).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab(expiringCount > 0 ? 'contracts' : 'documents')}
            className="inline-flex items-center gap-1 font-semibold hover:underline"
          >
            <span>Vérifier</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onNavigateTab(k.tab)}
            className="border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#2567E8]/50 hover:bg-slate-50/70"
          >
            <p className="text-xs text-slate-500">{k.label}</p>
            <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${k.color}`}>{k.value}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Volume administratif en temps réel
          </h3>
          {totalDocs === 0 && contracts.length === 0 && receivedMail === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="Aucune activité administrative enregistrée"
                description="Enregistrez vos premiers documents, contrats, courriers ou partenariats pour activer les graphiques."
              />
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="valeur" fill="#2567E8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Dernières activités administratives
          </h3>
          {auditLogs.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">Aucune activité journalisée pour le moment.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {auditLogs.slice(0, 7).map((log) => (
                <li key={log.id} className="py-2.5">
                  <p className="font-medium text-slate-900">{log.summary}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {log.actorName} · {formatTimestamp(log.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
