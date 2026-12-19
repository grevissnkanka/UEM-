import React, { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { isDirectionRole, isFinanceRole, isHRRole } from '../lib/permissions';
import { useAuth } from '../contexts/AuthContext';
import { secondaryBtnClass } from '../components/ui/DataPrimitives';
import type {
  AdminAuditLogDoc,
  AdminContractDoc,
  AdministrativeDocumentDoc,
  AdministrativeNotificationDoc,
  AdminMeetingDoc,
  AdminServiceDoc,
  AdminTaskDoc,
  ContractSignatureDoc,
  ContractTemplateDoc,
  DocumentArchiveDoc,
  DocumentCategoryDoc,
  IncomingMailDoc,
  InternalMemoDoc,
  MeetingMinuteDoc,
  OutgoingMailDoc,
  PartnerDoc,
  PartnershipActivityDoc,
  PartnershipAgreementDoc,
} from '../types/admin';
import { AdminDashboardTab } from './admin/AdminDashboardTab';
import { DocumentsAndArchivesTab } from './admin/DocumentsAndArchivesTab';
import { ContractsAndTemplatesTab } from './admin/ContractsAndTemplatesTab';
import { PartnershipsTab } from './admin/PartnershipsTab';
import { MailAndMemosTab } from './admin/MailAndMemosTab';
import { TasksMeetingsServicesTab } from './admin/TasksMeetingsServicesTab';
import { AdminSearchAndReportsTab } from './admin/AdminSearchAndReportsTab';
import { RefreshCw } from 'lucide-react';

type AdminTabKey =
  | 'dashboard'
  | 'documents'
  | 'contracts'
  | 'partnerships'
  | 'mail'
  | 'tasks'
  | 'search';

const TABS: { key: AdminTabKey; label: string }[] = [
  { key: 'dashboard', label: 'Tableau de bord' },
  { key: 'documents', label: 'Documents & Archives' },
  { key: 'contracts', label: 'Contrats & Modèles' },
  { key: 'partnerships', label: 'Partenariats & Conventions' },
  { key: 'mail', label: 'Courriers & Notes' },
  { key: 'tasks', label: 'Tâches, Réunions & Services' },
  { key: 'search', label: 'Recherche, Exports & Audit' },
];

async function safeFetch<T>(fn: () => Promise<T[]>): Promise<T[]> {
  try {
    return await fn();
  } catch {
    return [];
  }
}

export const AdminSuiteModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTabKey>('dashboard');
  const [loading, setLoading] = useState(true);

  const [documents, setDocuments] = useState<AdministrativeDocumentDoc[]>([]);
  const [categories, setCategories] = useState<DocumentCategoryDoc[]>([]);
  const [archives, setArchives] = useState<DocumentArchiveDoc[]>([]);
  const [contracts, setContracts] = useState<AdminContractDoc[]>([]);
  const [templates, setTemplates] = useState<ContractTemplateDoc[]>([]);
  const [signatures, setSignatures] = useState<ContractSignatureDoc[]>([]);
  const [partners, setPartners] = useState<PartnerDoc[]>([]);
  const [agreements, setAgreements] = useState<PartnershipAgreementDoc[]>([]);
  const [activities, setActivities] = useState<PartnershipActivityDoc[]>([]);
  const [incomingMail, setIncomingMail] = useState<IncomingMailDoc[]>([]);
  const [outgoingMail, setOutgoingMail] = useState<OutgoingMailDoc[]>([]);
  const [memos, setMemos] = useState<InternalMemoDoc[]>([]);
  const [tasks, setTasks] = useState<AdminTaskDoc[]>([]);
  const [meetings, setMeetings] = useState<AdminMeetingDoc[]>([]);
  const [minutes, setMinutes] = useState<MeetingMinuteDoc[]>([]);
  const [services, setServices] = useState<AdminServiceDoc[]>([]);
  const [notifications, setNotifications] = useState<AdministrativeNotificationDoc[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogDoc[]>([]);

  const uid = firebaseUser?.uid || '';
  const role = profile?.role;
  const canDirection = isDirectionRole(role);
  const canHR = isHRRole(role);
  const canFinance = isFinanceRole(role);

  const fetchList = useCallback(async <T,>(colName: string, maxRows = 120): Promise<T[]> => {
    const snap = await getDocs(query(collection(db, colName), orderBy('updatedAt', 'desc'), limit(maxRows)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) } as T));
  }, []);

  const loadAll = useCallback(async () => {
    if (!uid || !role) return;
    setLoading(true);
    const [
      docsData,
      catData,
      arcData,
      ctrData,
      tplData,
      sigData,
      prtData,
      agrData,
      actData,
      inData,
      outData,
      memoData,
      tskData,
      mtgData,
      minData,
      srvData,
      notData,
      audData,
    ] = await Promise.all([
      safeFetch<AdministrativeDocumentDoc>(async () => {
        if (canFinance) {
          return fetchList<AdministrativeDocumentDoc>('administrative_documents');
        }
        if (canDirection) {
          const snap = await getDocs(
            query(
              collection(db, 'administrative_documents'),
              where('category', '!=', 'Documents financiers confidentiels'),
              limit(120)
            )
          );
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdministrativeDocumentDoc, 'id'>) }));
        }
        const allowedLevels = role === 'admin_rh' ? ['public_interne', 'interne', 'confidentiel'] : ['public_interne', 'interne'];
        const snap = await getDocs(
          query(
            collection(db, 'administrative_documents'),
            where('confidentiality', 'in', allowedLevels),
            limit(120)
          )
        );
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdministrativeDocumentDoc, 'id'>) }))
          .filter((d) => d.category !== 'Documents financiers confidentiels');
      }),
      safeFetch<DocumentCategoryDoc>(() => fetchList<DocumentCategoryDoc>('document_categories', 60)),
      safeFetch<DocumentArchiveDoc>(async () => {
        if (canFinance) {
          const snap = await getDocs(query(collection(db, 'document_archives'), orderBy('archivedAt', 'desc'), limit(120)));
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DocumentArchiveDoc, 'id'>) }));
        }
        if (canDirection) {
          const snap = await getDocs(
            query(
              collection(db, 'document_archives'),
              where('category', '!=', 'Documents financiers confidentiels'),
              limit(120)
            )
          );
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DocumentArchiveDoc, 'id'>) }));
        }
        const allowedLevels = role === 'admin_rh' ? ['public_interne', 'interne', 'confidentiel'] : ['public_interne', 'interne'];
        const snap = await getDocs(
          query(
            collection(db, 'document_archives'),
            where('confidentiality', 'in', allowedLevels),
            limit(120)
          )
        );
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<DocumentArchiveDoc, 'id'>) }))
          .filter((d) => d.category !== 'Documents financiers confidentiels');
      }),
      safeFetch<AdminContractDoc>(() => fetchList<AdminContractDoc>('contracts')),
      safeFetch<ContractTemplateDoc>(() => fetchList<ContractTemplateDoc>('contract_templates', 60)),
      safeFetch<ContractSignatureDoc>(() => fetchList<ContractSignatureDoc>('contract_signatures')),
      safeFetch<PartnerDoc>(() => (canHR ? fetchList<PartnerDoc>('partners') : Promise.resolve([]))),
      safeFetch<PartnershipAgreementDoc>(() =>
        canHR ? fetchList<PartnershipAgreementDoc>('partnership_agreements') : Promise.resolve([])
      ),
      safeFetch<PartnershipActivityDoc>(() =>
        canHR ? fetchList<PartnershipActivityDoc>('partnership_activities') : Promise.resolve([])
      ),
      safeFetch<IncomingMailDoc>(() => (canHR ? fetchList<IncomingMailDoc>('incoming_mail') : Promise.resolve([]))),
      safeFetch<OutgoingMailDoc>(() => (canHR ? fetchList<OutgoingMailDoc>('outgoing_mail') : Promise.resolve([]))),
      safeFetch<InternalMemoDoc>(async () => {
        if (canDirection) {
          return fetchList<InternalMemoDoc>('internal_memos');
        }
        const snap = await getDocs(
          query(
            collection(db, 'internal_memos'),
            where('confidentiality', 'in', ['public_interne', 'interne']),
            limit(80)
          )
        );
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InternalMemoDoc, 'id'>) }));
      }),
      safeFetch<AdminTaskDoc>(() => fetchList<AdminTaskDoc>('administrative_tasks')),
      safeFetch<AdminMeetingDoc>(() => fetchList<AdminMeetingDoc>('administrative_meetings')),
      safeFetch<MeetingMinuteDoc>(() => fetchList<MeetingMinuteDoc>('meeting_minutes')),
      safeFetch<AdminServiceDoc>(async () => {
        const snap = await getDocs(query(collection(db, 'admin_services'), limit(40)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminServiceDoc, 'id'>) }));
      }),
      safeFetch<AdministrativeNotificationDoc>(async () => {
        const snap = await getDocs(
          query(
            collection(db, 'administrative_notifications'),
            where('recipientId', '==', uid),
            limit(80)
          )
        );
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdministrativeNotificationDoc, 'id'>) }));
      }),
      safeFetch<AdminAuditLogDoc>(async () => {
        if (!canDirection) return [];
        const snap = await getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(120)));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAuditLogDoc, 'id'>) }));
      }),
    ]);

    setDocuments(docsData);
    setCategories(catData);
    setArchives(arcData);
    setContracts(ctrData);
    setTemplates(tplData);
    setSignatures(sigData);
    setPartners(prtData);
    setAgreements(agrData);
    setActivities(actData);
    setIncomingMail(inData);
    setOutgoingMail(outData);
    setMemos(memoData);
    setTasks(tskData);
    setMeetings(mtgData);
    setMinutes(minData);
    setServices(srvData);
    setNotifications(notData);
    setAuditLogs(audData);
    setLoading(false);
  }, [uid, role, canDirection, canHR, canFinance, fetchList]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Administration U.E.M.</h2>
          <p className="mt-1 text-sm text-slate-600">
            Gestion documentaire, contractuelle, partenariats, correspondances, réunions, archives électroniques et journal d&apos;audit.
          </p>
        </div>
        <button type="button" onClick={() => void loadAll()} className={secondaryBtnClass}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-white px-2 pt-2">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                isActive
                  ? 'border-[#2567E8] text-[#2567E8]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Chargement des données administratives sécurisées...
        </div>
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <AdminDashboardTab
              documents={documents}
              contracts={contracts}
              partners={partners}
              agreements={agreements}
              archives={archives}
              incomingMail={incomingMail}
              outgoingMail={outgoingMail}
              tasks={tasks}
              auditLogs={auditLogs}
              onNavigateTab={(t) => setActiveTab(t as AdminTabKey)}
            />
          )}
          {activeTab === 'documents' && (
            <DocumentsAndArchivesTab
              documents={documents}
              categories={categories}
              archives={archives}
              onReload={loadAll}
            />
          )}
          {activeTab === 'contracts' && (
            <ContractsAndTemplatesTab
              contracts={contracts}
              templates={templates}
              signatures={signatures}
              onReload={loadAll}
            />
          )}
          {activeTab === 'partnerships' && (
            <PartnershipsTab
              partners={partners}
              agreements={agreements}
              activities={activities}
              onReload={loadAll}
            />
          )}
          {activeTab === 'mail' && (
            <MailAndMemosTab
              incomingMail={incomingMail}
              outgoingMail={outgoingMail}
              memos={memos}
              onReload={loadAll}
            />
          )}
          {activeTab === 'tasks' && (
            <TasksMeetingsServicesTab
              tasks={tasks}
              meetings={meetings}
              minutes={minutes}
              services={services}
              onReload={loadAll}
            />
          )}
          {activeTab === 'search' && (
            <AdminSearchAndReportsTab
              documents={documents}
              contracts={contracts}
              agreements={agreements}
              incomingMail={incomingMail}
              outgoingMail={outgoingMail}
              memos={memos}
              archives={archives}
              notifications={notifications}
              auditLogs={auditLogs}
              onReload={loadAll}
            />
          )}
        </>
      )}
    </div>
  );
};
