import React, { useMemo, useState } from 'react';
import { where } from 'firebase/firestore';
import {
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileSignature,
  FileText,
  FolderArchive,
  GraduationCap,
  Handshake,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  RefreshCw,
  ScrollText,
  Send,
  Settings,
  ShieldAlert,
  Stethoscope,
  UserCircle,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  canAccessModule,
  isDirectionRole,
  isHRRole,
  ROLE_LABELS,
  ROLE_MODULES,
  type ModuleKey,
} from '../lib/permissions';
import { UemLogo } from '../components/UemLogo';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { OverviewModule } from '../modules/OverviewModule';
import { MyProfileModule } from '../modules/MyProfileModule';
import { CollectionManager } from '../modules/CollectionManager';
import { ApplicationsModule, JobOffersModule } from '../modules/JobsAndApplicationsModule';
import { ProfessionalsModule } from '../modules/ProfessionalsModule';
import { EstablishmentsModule } from '../modules/EstablishmentsModule';
import { RecruitmentDashboardModule } from '../modules/RecruitmentDashboardModule';
import { RecruitmentRequestsModule } from '../modules/RecruitmentRequestsModule';
import { InterviewsModule } from '../modules/InterviewsModule';
import { PlacementsModule, ReplacementsModule } from '../modules/PlacementsAndReplacementsModule';
import { DocumentsModule } from '../modules/DocumentsModule';
import { TrainingsModule } from '../modules/TrainingsModule';
import { FinanceModule } from '../modules/FinanceModule';
import { MessagesModule } from '../modules/MessagesModule';
import { UsersAdminModule } from '../modules/UsersAdminModule';
import { ReportsModule } from '../modules/ReportsModule';
import { SettingsModule } from '../modules/SettingsModule';
import { AdminSuiteModule } from '../modules/AdminSuiteModule';
import { UEM_IDENTITY } from '../types/uem';

const MODULE_META: Record<ModuleKey, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  overview: { label: 'Tableau de bord', icon: LayoutDashboard },
  adminSuite: { label: 'Administration U.E.M.', icon: FolderArchive },
  recruitmentDashboard: { label: 'Recrutement & KPIs', icon: BarChart3 },
  myProfile: { label: 'Mon profil', icon: UserCircle },
  users: { label: 'Utilisateurs & rôles', icon: Users },
  professionals: { label: 'Professionnels', icon: Stethoscope },
  establishments: { label: 'Établissements', icon: Building2 },
  students: { label: 'Étudiants', icon: GraduationCap },
  jobOffers: { label: "Offres d'emploi", icon: Briefcase },
  applications: { label: 'Candidatures', icon: Send },
  interviews: { label: 'Entretiens', icon: CalendarClock },
  recruitments: { label: 'Recrutements', icon: ClipboardCheck },
  placements: { label: 'Placements', icon: Handshake },
  replacements: { label: 'Remplacements', icon: RefreshCw },
  contracts: { label: 'Contrats', icon: FileSignature },
  trainings: { label: 'Formations', icon: GraduationCap },
  internships: { label: 'Stages', icon: ClipboardCheck },
  evaluations: { label: 'Évaluations', icon: BarChart3 },
  partnerships: { label: 'Partenariats', icon: Handshake },
  finance: { label: 'Finance & compta', icon: Wallet },
  documents: { label: 'Documents', icon: FileText },
  messages: { label: 'Messagerie', icon: MessageSquare },
  claims: { label: 'Réclamations', icon: ShieldAlert },
  reports: { label: 'Rapports', icon: BarChart3 },
  auditLogs: { label: "Journal d'audit", icon: ScrollText },
  settings: { label: 'Paramètres', icon: Settings },
};

export const WorkspacePage: React.FC<{ onGoHome: () => void }> = ({ onGoHome }) => {
  const { firebaseUser, profile, brand, signOut } = useAuth();
  const [active, setActive] = useState<ModuleKey>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingRecruitmentEst, setPendingRecruitmentEst] = useState<string>('');

  const role = profile?.role;
  const uid = firebaseUser?.uid || '';
  const hr = isHRRole(role);
  const direction = isDirectionRole(role);

  const allowedModules = useMemo(
    () => (role ? ROLE_MODULES[role] : []),
    [role]
  );

  const currentModule: ModuleKey = canAccessModule(role, active) ? active : 'overview';

  // Memoized role-scoped Firestore query constraints so CollectionManager never re-fetches in a loop
  const scopedQueries = useMemo(() => {
    return {
      applications: hr
        ? []
        : role === 'etablissement'
        ? [where('establishmentOwnerId', '==', uid)]
        : [where('applicantId', '==', uid)],
      recruitments: hr ? [] : [where('requesterId', '==', uid)],
      placements: hr
        ? []
        : role === 'etablissement'
        ? [where('establishmentOwnerId', '==', uid)]
        : [where('professionalId', '==', uid)],
      replacements: hr ? [] : [where('requesterId', '==', uid)],
      contracts: hr
        ? []
        : role === 'etablissement'
        ? [where('establishmentOwnerId', '==', uid)]
        : [where('professionalId', '==', uid)],
      internships: hr ? [] : [where('studentId', '==', uid)],
      evaluations: hr ? [] : [where('subjectId', '==', uid)],
      documents: hr ? [] : [where('ownerId', '==', uid)],
      claims: hr ? [] : [where('authorId', '==', uid)],
    };
  }, [hr, role, uid]);

  if (!profile || !firebaseUser) return null;

  const renderModule = () => {
    switch (currentModule) {
      case 'overview':
        return <OverviewModule onNavigate={(m) => setActive(m)} />;
      case 'adminSuite':
        return <AdminSuiteModule />;
      case 'recruitmentDashboard':
        return <RecruitmentDashboardModule onNavigate={(m) => setActive(m)} />;
      case 'myProfile':
        return <MyProfileModule />;
      case 'users':
        return <UsersAdminModule />;
      case 'jobOffers':
        return <JobOffersModule />;
      case 'trainings':
        return <TrainingsModule />;
      case 'finance':
        return <FinanceModule />;
      case 'messages':
        return <MessagesModule />;
      case 'reports':
        return <ReportsModule />;
      case 'settings':
        return <SettingsModule />;

      case 'professionals':
        return <ProfessionalsModule />;

      case 'establishments':
        return (
          <EstablishmentsModule
            onRequestRecruitment={(estName) => {
              setPendingRecruitmentEst(estName);
              setActive('recruitments');
            }}
          />
        );

      case 'students':
        return (
          <CollectionManager
            key="students"
            title="Étudiants et stagiaires"
            subtitle="Dossiers académiques et orientation vers les stages hospitaliers."
            collectionName="students"
            idPrefix="stu"
            canCreate={hr}
            createLabel="Ajouter un étudiant"
            canDelete={direction}
            statusOptions={['active', 'in_internship', 'graduated']}
            columns={[
              { key: 'fullName', label: 'Nom complet' },
              { key: 'institution', label: 'Université / Institut' },
              { key: 'studyLevel', label: 'Niveau' },
              { key: 'fieldOfStudy', label: 'Filière' },
              { key: 'status', label: 'Statut', type: 'status' },
            ]}
            fields={[
              { key: 'fullName', label: 'Nom complet', type: 'text', required: true },
              { key: 'institution', label: 'Établissement de formation', type: 'text', required: true },
              { key: 'studyLevel', label: "Niveau d'études", type: 'text', required: true },
              { key: 'fieldOfStudy', label: 'Domaine de formation', type: 'text', required: true },
              { key: 'city', label: 'Ville', type: 'text' },
            ]}
            buildCreatePayload={(v, userId) => ({
              ownerId: userId,
              fullName: String(v.fullName || '').slice(0, 120),
              institution: String(v.institution || '').slice(0, 160),
              studyLevel: String(v.studyLevel || '').slice(0, 80),
              fieldOfStudy: String(v.fieldOfStudy || '').slice(0, 120),
              city: String(v.city || 'Kinshasa').slice(0, 80),
              status: 'active',
            })}
          />
        );

      case 'applications':
        return <ApplicationsModule />;

      case 'interviews':
        return <InterviewsModule />;

      case 'recruitments':
        return (
          <RecruitmentRequestsModule
            initialEstablishmentName={pendingRecruitmentEst}
            onConsumeInitialEstablishment={() => setPendingRecruitmentEst('')}
          />
        );

      case 'placements':
        return <PlacementsModule />;

      case 'replacements':
        return <ReplacementsModule />;

      case 'contracts':
        return (
          <CollectionManager
            key="contracts"
            title="Gestion des contrats"
            subtitle="Suivi administratif des contrats de placement et conventions."
            collectionName="contracts"
            idPrefix="ctr"
            queryConstraints={scopedQueries.contracts}
            canCreate={hr}
            createLabel="Créer un contrat"
            canDelete={direction}
            statusOptions={hr ? ['draft', 'active', 'expired', 'terminated'] : undefined}
            columns={[
              { key: 'reference', label: 'Référence' },
              { key: 'professionalName', label: 'Professionnel' },
              { key: 'establishmentName', label: 'Établissement' },
              { key: 'contractType', label: 'Type' },
              { key: 'startDate', label: 'Début' },
              { key: 'status', label: 'Statut', type: 'status' },
            ]}
            fields={[
              { key: 'reference', label: 'Référence contrat', type: 'text', required: true },
              { key: 'professionalId', label: 'UID professionnel', type: 'text', required: true },
              { key: 'professionalName', label: 'Nom professionnel', type: 'text', required: true },
              { key: 'establishmentOwnerId', label: 'UID établissement', type: 'text', required: true },
              { key: 'establishmentName', label: 'Nom établissement', type: 'text', required: true },
              {
                key: 'contractType',
                label: 'Type de contrat',
                type: 'select',
                required: true,
                options: [
                  { value: 'CDI', label: 'CDI' },
                  { value: 'CDD', label: 'CDD' },
                  { value: 'Vacation', label: 'Vacation' },
                  { value: 'Remplacement', label: 'Remplacement' },
                  { value: 'Convention', label: 'Convention' },
                ],
              },
              { key: 'startDate', label: 'Date de début', type: 'date', required: true },
              { key: 'endDate', label: 'Date de fin', type: 'date' },
            ]}
            buildCreatePayload={(v) => ({
              reference: String(v.reference || '').slice(0, 60),
              professionalId: String(v.professionalId || '').trim().slice(0, 128),
              professionalName: String(v.professionalName || '').slice(0, 120),
              establishmentOwnerId: String(v.establishmentOwnerId || '').trim().slice(0, 128),
              establishmentName: String(v.establishmentName || '').slice(0, 160),
              contractType: String(v.contractType || 'CDD'),
              startDate: String(v.startDate || '').slice(0, 20),
              endDate: String(v.endDate || '').slice(0, 20),
              status: 'draft',
            })}
          />
        );

      case 'internships':
        return (
          <CollectionManager
            key="internships"
            title="Gestion des stages"
            subtitle="Demandes de stage académique et affectation en structure sanitaire."
            collectionName="internships"
            idPrefix="stg"
            queryConstraints={scopedQueries.internships}
            canCreate={hr || role === 'etudiant'}
            createLabel="Demander un stage"
            canDelete={direction}
            statusOptions={hr ? ['requested', 'reviewing', 'placed', 'completed', 'rejected'] : undefined}
            columns={[
              { key: 'studentName', label: 'Étudiant' },
              { key: 'institution', label: 'Institution' },
              { key: 'domain', label: 'Domaine' },
              { key: 'preferredPeriod', label: 'Période' },
              { key: 'hostEstablishment', label: 'Structure d’accueil' },
              { key: 'status', label: 'Statut', type: 'status' },
            ]}
            fields={[
              { key: 'institution', label: 'Université / Institut', type: 'text', required: true },
              { key: 'domain', label: 'Domaine de stage', type: 'text', required: true },
              { key: 'preferredPeriod', label: 'Période souhaitée', type: 'text', placeholder: 'Ex. Juin – Août 2027' },
              { key: 'notes', label: 'Objectifs pédagogiques', type: 'textarea' },
            ]}
            buildCreatePayload={(v, userId, name) => ({
              studentId: userId,
              studentName: name.slice(0, 120),
              institution: String(v.institution || '').slice(0, 160),
              domain: String(v.domain || '').slice(0, 120),
              preferredPeriod: String(v.preferredPeriod || '').slice(0, 80),
              notes: String(v.notes || '').slice(0, 1200),
              status: 'requested',
            })}
          />
        );

      case 'evaluations':
        return (
          <CollectionManager
            key="evaluations"
            title="Suivi et évaluation"
            subtitle="Évaluations périodiques du personnel placé et des stagiaires (note sur 20)."
            collectionName="evaluations"
            idPrefix="evl"
            queryConstraints={scopedQueries.evaluations}
            canCreate={hr}
            createLabel="Nouvelle évaluation"
            canDelete={direction}
            columns={[
              { key: 'subjectName', label: 'Personne évaluée' },
              { key: 'context', label: 'Service / établissement' },
              { key: 'period', label: 'Période' },
              { key: 'score', label: 'Note / 20', type: 'number' },
              { key: 'createdAt', label: 'Date', type: 'date' },
            ]}
            fields={[
              { key: 'subjectId', label: 'UID évalué', type: 'text', required: true },
              { key: 'subjectName', label: 'Nom évalué', type: 'text', required: true },
              { key: 'context', label: 'Contexte / structure', type: 'text' },
              { key: 'period', label: 'Période', type: 'text', required: true, placeholder: 'T1 2027' },
              { key: 'score', label: 'Note sur 20', type: 'number', required: true },
              { key: 'comments', label: 'Observations', type: 'textarea' },
            ]}
            buildCreatePayload={(v, userId) => ({
              evaluatorId: userId,
              subjectId: String(v.subjectId || '').trim().slice(0, 128),
              subjectName: String(v.subjectName || '').slice(0, 120),
              context: String(v.context || '').slice(0, 160),
              period: String(v.period || '').slice(0, 60),
              score: Math.max(0, Math.min(20, Number(v.score) || 0)),
              comments: String(v.comments || '').slice(0, 1500),
            })}
          />
        );

      case 'partnerships':
        return (
          <CollectionManager
            key="partnerships"
            title="Partenariats institutionnels"
            subtitle="Conventions et accords de collaboration avec les établissements sanitaires."
            collectionName="partnerships"
            idPrefix="prt"
            canCreate={hr}
            createLabel="Nouveau partenariat"
            canDelete={direction}
            statusOptions={['negotiation', 'active', 'expired']}
            columns={[
              { key: 'partnerName', label: 'Partenaire' },
              { key: 'partnerType', label: 'Type' },
              { key: 'contactName', label: 'Contact' },
              { key: 'signedDate', label: 'Signature' },
              { key: 'validUntil', label: 'Valide jusqu’au' },
              { key: 'status', label: 'Statut', type: 'status' },
            ]}
            fields={[
              { key: 'partnerName', label: 'Nom du partenaire', type: 'text', required: true },
              { key: 'partnerType', label: 'Type', type: 'text', required: true, placeholder: 'Hôpital, ONG, Université...' },
              { key: 'contactName', label: 'Personne de contact', type: 'text' },
              { key: 'signedDate', label: 'Date de signature', type: 'date' },
              { key: 'validUntil', label: "Valide jusqu'au (échéance)", type: 'date' },
              { key: 'scope', label: 'Objet de la convention', type: 'textarea' },
              { key: 'activities', label: 'Activités réalisées / prévues', type: 'textarea' },
            ]}
            buildCreatePayload={(v, userId) => ({
              createdBy: userId,
              partnerName: String(v.partnerName || '').slice(0, 160),
              partnerType: String(v.partnerType || '').slice(0, 80),
              contactName: String(v.contactName || '').slice(0, 120),
              signedDate: String(v.signedDate || '').slice(0, 20),
              validUntil: String(v.validUntil || '').slice(0, 20),
              scope: String(v.scope || '').slice(0, 1000),
              activities: String(v.activities || '').slice(0, 1200),
              status: 'negotiation',
            })}
          />
        );

      case 'documents':
        return <DocumentsModule />;

      case 'claims':
        return (
          <CollectionManager
            key="claims"
            title="Gestion des réclamations"
            subtitle="Dépôt et traitement tracé des réclamations et demandes d'assistance."
            collectionName="claims"
            idPrefix="clm"
            queryConstraints={scopedQueries.claims}
            canCreate
            createLabel="Nouvelle réclamation"
            canDelete={direction}
            statusOptions={hr ? ['open', 'in_progress', 'resolved', 'closed'] : undefined}
            columns={[
              { key: 'subject', label: 'Objet' },
              { key: 'category', label: 'Catégorie' },
              { key: 'authorName', label: 'Auteur' },
              { key: 'createdAt', label: 'Date', type: 'date' },
              { key: 'status', label: 'Statut', type: 'status' },
            ]}
            fields={[
              { key: 'category', label: 'Catégorie', type: 'text', required: true, placeholder: 'Placement, Contrat, Compte...' },
              { key: 'subject', label: 'Objet', type: 'text', required: true },
              { key: 'description', label: 'Description détaillée', type: 'textarea', required: true },
            ]}
            buildCreatePayload={(v, userId, name) => ({
              authorId: userId,
              authorName: name.slice(0, 120),
              category: String(v.category || '').slice(0, 80),
              subject: String(v.subject || '').slice(0, 160),
              description: String(v.description || '').slice(0, 2000),
              status: 'open',
            })}
          />
        );

      case 'auditLogs':
        return (
          <CollectionManager
            key="auditLogs"
            title="Journal d'audit"
            subtitle="Historique immuable des opérations sensibles (lecture seule)."
            collectionName="auditLogs"
            idPrefix="log"
            canCreate={false}
            canDelete={false}
            columns={[
              { key: 'createdAt', label: 'Date', type: 'date' },
              { key: 'action', label: 'Opération' },
              { key: 'targetCollection', label: 'Collection' },
              { key: 'actorRole', label: 'Rôle' },
              { key: 'summary', label: 'Détail' },
            ]}
            fields={[]}
          />
        );

      default:
        return <OverviewModule onNavigate={(m) => setActive(m)} />;
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
        <button
          type="button"
          onClick={onGoHome}
          aria-label="U.E.M. — Accueil"
          className="flex items-center overflow-hidden"
        >
          <UemLogo logoDataUrl={brand.logoDataUrl} height={38} />
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Fermer le menu"
          className="p-1 text-slate-600 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="border-b border-slate-200 px-4 py-3">
        <p className="truncate text-sm font-semibold text-slate-900">{profile.displayName}</p>
        <p className="truncate text-xs text-[#088A26]">{ROLE_LABELS[profile.role]}</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3">
        <ul className="space-y-0.5">
          {allowedModules.map((key) => {
            const meta = MODULE_META[key];
            const Icon = meta.icon;
            const isActive = currentModule === key;
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => {
                    setActive(key);
                    setSidebarOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors ${
                    isActive
                      ? 'bg-[#EDF4FF] font-semibold text-[#2567E8]'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{meta.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="space-y-2 border-t border-slate-200 p-3">
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={onGoHome}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span>Site public</span>
        </button>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#B42318] hover:bg-red-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Se déconnecter</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F9FC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 border-r border-slate-200 bg-white">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/40" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Ouvrir le menu"
              className="p-2 text-slate-700 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="text-sm text-slate-500">
              <span>{UEM_IDENTITY.shortName}</span>
              <span aria-hidden="true"> / </span>
              <span className="font-semibold text-slate-900">{MODULE_META[currentModule].label}</span>
            </p>
          </div>
          <p className="hidden text-xs text-slate-500 sm:block">
            {ROLE_LABELS[profile.role]}
          </p>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {renderModule()}
        </main>
      </div>
    </div>
  );
};
