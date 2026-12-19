import type { AccountStatus, UserRole } from '../types/uem';

export type ModuleKey =
  | 'overview'
  | 'recruitmentDashboard'
  | 'users'
  | 'professionals'
  | 'establishments'
  | 'students'
  | 'jobOffers'
  | 'applications'
  | 'interviews'
  | 'recruitments'
  | 'placements'
  | 'replacements'
  | 'contracts'
  | 'trainings'
  | 'internships'
  | 'evaluations'
  | 'partnerships'
  | 'finance'
  | 'documents'
  | 'messages'
  | 'claims'
  | 'reports'
  | 'auditLogs'
  | 'adminSuite'
  | 'settings'
  | 'myProfile';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Administrateur général',
  direction_generale: 'Direction générale',
  direction_administrative: 'Direction administrative',
  admin_rh: 'Responsable des ressources humaines',
  responsable_recrutement: 'Responsable du recrutement',
  responsable_formation: 'Responsable de formation',
  direction_financiere: 'Responsable financier',
  agent_administratif: 'Agent administratif',
  professionnel: 'Professionnel de santé',
  etablissement: 'Établissement partenaire',
  etudiant: 'Étudiant et stagiaire',
};

export const ADMIN_ROLE_LIST: UserRole[] = [
  'super_admin',
  'direction_generale',
  'direction_administrative',
  'admin_rh',
  'responsable_recrutement',
  'responsable_formation',
  'direction_financiere',
  'agent_administratif',
];

export const ROLE_MODULES: Record<UserRole, ModuleKey[]> = {
  super_admin: [
    'overview', 'adminSuite', 'recruitmentDashboard', 'myProfile', 'users', 'professionals', 'establishments', 'students',
    'jobOffers', 'applications', 'interviews', 'recruitments', 'placements', 'replacements',
    'contracts', 'trainings', 'internships', 'evaluations', 'partnerships',
    'finance', 'documents', 'messages', 'claims', 'reports', 'auditLogs', 'settings',
  ],
  direction_generale: [
    'overview', 'adminSuite', 'recruitmentDashboard', 'myProfile', 'users', 'professionals', 'establishments', 'students',
    'jobOffers', 'applications', 'interviews', 'recruitments', 'placements', 'replacements',
    'contracts', 'trainings', 'internships', 'evaluations', 'partnerships',
    'finance', 'documents', 'messages', 'claims', 'reports', 'auditLogs',
  ],
  direction_administrative: [
    'overview', 'adminSuite', 'recruitmentDashboard', 'myProfile', 'professionals', 'establishments', 'students', 'contracts',
    'partnerships', 'documents', 'messages', 'claims', 'reports',
  ],
  admin_rh: [
    'overview', 'adminSuite', 'recruitmentDashboard', 'myProfile', 'professionals', 'establishments', 'students', 'jobOffers',
    'applications', 'interviews', 'recruitments', 'placements', 'replacements', 'contracts',
    'trainings', 'internships', 'evaluations', 'partnerships', 'documents',
    'messages', 'claims', 'reports',
  ],
  responsable_recrutement: [
    'overview', 'adminSuite', 'recruitmentDashboard', 'myProfile', 'professionals', 'establishments', 'jobOffers', 'applications',
    'interviews', 'recruitments', 'placements', 'replacements', 'contracts', 'documents',
    'messages', 'reports',
  ],
  responsable_formation: [
    'overview', 'adminSuite', 'myProfile', 'trainings', 'students', 'internships', 'evaluations',
    'documents', 'messages', 'reports',
  ],
  direction_financiere: [
    'overview', 'adminSuite', 'myProfile', 'finance', 'trainings', 'contracts', 'placements', 'reports', 'messages',
  ],
  agent_administratif: [
    'overview', 'adminSuite', 'myProfile', 'professionals', 'establishments', 'documents', 'messages', 'claims',
  ],
  professionnel: [
    'overview', 'myProfile', 'jobOffers', 'applications', 'interviews', 'placements',
    'contracts', 'trainings', 'evaluations', 'documents', 'messages', 'claims',
  ],
  etablissement: [
    'overview', 'myProfile', 'jobOffers', 'recruitments', 'replacements',
    'applications', 'interviews', 'placements', 'contracts', 'trainings', 'messages', 'claims',
  ],
  etudiant: [
    'overview', 'myProfile', 'internships', 'trainings', 'jobOffers', 'applications',
    'evaluations', 'documents', 'messages', 'claims',
  ],
};

export function isSuperAdminRole(role?: UserRole): boolean {
  return role === 'super_admin';
}

export function isDirectionRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'direction_generale' ||
    role === 'direction_administrative'
  );
}

export function isHRRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'direction_generale' ||
    role === 'direction_administrative' ||
    role === 'admin_rh' ||
    role === 'responsable_recrutement' ||
    role === 'responsable_formation' ||
    role === 'agent_administratif'
  );
}

export function isRecruitmentRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'direction_generale' ||
    role === 'direction_administrative' ||
    role === 'admin_rh' ||
    role === 'responsable_recrutement'
  );
}

export function isTrainingRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'direction_generale' ||
    role === 'admin_rh' ||
    role === 'responsable_formation'
  );
}

export function isFinanceRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'direction_generale' ||
    role === 'direction_financiere'
  );
}

export function isStaffRole(role?: UserRole): boolean {
  return isHRRole(role) || isFinanceRole(role);
}

export function canAccessModule(role: UserRole | undefined, moduleKey: ModuleKey): boolean {
  if (!role) return false;
  return ROLE_MODULES[role].includes(moduleKey);
}

export const ACCOUNT_STATUS_LIST: AccountStatus[] = [
  'pending',
  'active',
  'verified',
  'suspended',
  'blocked',
  'disabled',
];

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  pending: 'En attente de validation',
  active: 'Actif',
  verified: 'Vérifié',
  suspended: 'Suspendu',
  blocked: 'Bloqué',
  disabled: 'Désactivé',
};

export function isAccountRestricted(status?: string): boolean {
  return status === 'suspended' || status === 'blocked' || status === 'disabled';
}

export const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  active: 'Actif',
  verified: 'Vérifié',
  suspended: 'Suspendu',
  suspendu: 'Suspendu',
  blocked: 'Bloqué',
  disabled: 'Désactivé',
  approved: 'Approuvé',
  rejected: 'Refusé',
  refuse: 'Refusé',
  available: 'Disponible',
  placed: 'Placé',
  place: 'Placé',
  unavailable: 'Indisponible',
  in_internship: 'En stage',
  graduated: 'Diplômé',
  draft: 'Brouillon',
  published: 'Publié',
  closed: 'Clôturé',
  submitted: 'Nouvelle demande',
  nouvelle_demande: 'Nouvelle demande',
  reviewing: 'En étude',
  en_etude: 'En étude',
  candidature_en_cours: 'Candidature en cours',
  entretien_programme: 'Entretien programmé',
  interviewing: 'Entretien programmé',
  shortlisted: 'Sélectionné',
  selectionne: 'Sélectionné',
  accepted: 'Placé',
  open: 'Nouvelle demande',
  sourcing: 'Candidature en cours',
  completed: 'Terminé',
  cancelled: 'Annulé',
  planned: 'Planifié',
  terminated: 'Résilié',
  matching: 'Mise en relation',
  assigned: 'Affecté',
  expired: 'Expiré',
  requested: 'Demandé',
  confirmed: 'Confirmé',
  received: 'Reçu',
  overdue: 'En retard',
  negotiation: 'Négociation',
  in_progress: 'En cours',
  resolved: 'Résolu',
  normal: 'Normale',
  high: 'Élevée',
  urgent: 'Urgente',
  paused: 'En attente',
  archived: 'Archivé',
  prospect: 'Prospect',
  actif: 'Actif',
  archive: 'Archivé',
  // Recruitment request statuses
  en_attente_examen: "En attente d'examen",
  en_cours_traitement: 'En cours de traitement',
  recherche_candidats: 'Recherche de candidats',
  candidats_proposes: 'Candidats proposés',
  entretien_en_cours: 'Entretien en cours',
  candidat_selectionne: 'Candidat sélectionné',
  demande_satisfaite: 'Demande satisfaite',
  demande_suspendue: 'Demande suspendue',
  demande_annulee: 'Demande annulée',
  // Application statuses
  candidature_envoyee: 'Candidature envoyée',
  en_attente: 'En attente',
  en_cours_examen: "En cours d'examen",
  preselectionnee: 'Présélectionnée',
  retenue: 'Retenue',
  non_retenue: 'Non retenue',
  retiree_candidat: 'Retirée par le candidat',
  // Interview statuses
  programme: 'Programmé',
  confirme: 'Confirmé',
  realise: 'Réalisé',
  reporte: 'Reporté',
  annule: 'Annulé',
  a_revoir: 'À revoir',
  retenu: 'Retenu',
  non_retenu: 'Non retenu',
  // Placement statuses
  en_preparation: 'En préparation',
  en_attente_validation: 'En attente de validation',
  placement_confirme: 'Placement confirmé',
  attente_prise_service: 'En attente de prise de service',
  en_activite: 'En activité',
  termine: 'Terminé',
  remplacement_necessaire: 'Remplacement nécessaire',
  // Follow-up statuses
  planifie: 'Planifié',
  en_retard: 'En retard',
  // Replacement statuses
  nouveau: 'Nouveau signalement',
  analyse: "En cours d'analyse",
  recherche_remplacant: 'Recherche de remplaçant',
  propose: 'Remplaçant proposé',
  remplace: 'Remplacé',
  cloture: 'Clôturé',
};

export function statusColorClass(status: string): string {
  switch (status) {
    case 'active':
    case 'actif':
    case 'verified':
    case 'approved':
    case 'published':
    case 'accepted':
    case 'place':
    case 'completed':
    case 'termine':
    case 'confirmed':
    case 'confirme':
    case 'realise':
    case 'received':
    case 'resolved':
    case 'placed':
    case 'assigned':
    case 'available':
    case 'selectionne':
    case 'candidat_selectionne':
    case 'retenue':
    case 'retenu':
    case 'demande_satisfaite':
    case 'placement_confirme':
    case 'en_activite':
    case 'remplace':
      return 'text-[#088A26]';
    case 'pending':
    case 'paused':
    case 'reviewing':
    case 'en_etude':
    case 'en_attente':
    case 'en_attente_examen':
    case 'en_cours_traitement':
    case 'en_cours_examen':
    case 'recherche_candidats':
    case 'candidats_proposes':
    case 'entretien_en_cours':
    case 'nouvelle_demande':
    case 'candidature_envoyee':
    case 'candidature_en_cours':
    case 'preselectionnee':
    case 'entretien_programme':
    case 'programme':
    case 'reporte':
    case 'shortlisted':
    case 'sourcing':
    case 'interviewing':
    case 'planned':
    case 'planifie':
    case 'en_preparation':
    case 'en_attente_validation':
    case 'attente_prise_service':
    case 'matching':
    case 'requested':
    case 'negotiation':
    case 'in_progress':
    case 'nouveau':
    case 'analyse':
    case 'recherche_remplacant':
    case 'propose':
    case 'high':
    case 'open':
    case 'submitted':
    case 'a_revoir':
      return 'text-[#2567E8]';
    case 'rejected':
    case 'refuse':
    case 'non_retenue':
    case 'non_retenu':
    case 'retiree_candidat':
    case 'suspended':
    case 'suspendu':
    case 'demande_suspendue':
    case 'demande_annulee':
    case 'remplacement_necessaire':
    case 'blocked':
    case 'disabled':
    case 'terminated':
    case 'cancelled':
    case 'annule':
    case 'expired':
    case 'overdue':
    case 'en_retard':
    case 'urgent':
      return 'text-[#B42318]';
    default:
      return 'text-slate-600';
  }
}
