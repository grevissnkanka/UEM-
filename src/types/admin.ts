export type ConfidentialityLevel =
  | 'public_interne'
  | 'interne'
  | 'confidentiel'
  | 'direction_strict';

export type AdminDocStatus =
  | 'brouillon'
  | 'en_revision'
  | 'valide'
  | 'actif'
  | 'expire'
  | 'archive';

export type ContractCategoryCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export type ContractStatusV2 =
  | 'draft'
  | 'active'
  | 'expired'
  | 'terminated'
  | 'brouillon'
  | 'en_revision'
  | 'en_attente_signature'
  | 'signe'
  | 'actif'
  | 'suspendu'
  | 'expire'
  | 'resilie'
  | 'archive';

export type SignatureMethod =
  | 'prepare'
  | 'en_attente_signature'
  | 'imprime_signe_main'
  | 'signature_electronique';

export type MailStatus =
  | 'recu'
  | 'en_attente'
  | 'en_cours'
  | 'traite'
  | 'transmis'
  | 'archive';

export type OutgoingMailStatus =
  | 'brouillon'
  | 'en_revision'
  | 'pret_envoi'
  | 'envoye'
  | 'archive';

export type MemoType =
  | 'note_service'
  | 'instruction'
  | 'decision'
  | 'circulaire'
  | 'communication_interne'
  | 'convocation'
  | 'avis_officiel';

export type AdminTaskStatus =
  | 'nouvelle'
  | 'attribuee'
  | 'en_cours'
  | 'en_attente'
  | 'terminee'
  | 'annulee';

export interface DocumentCategoryDoc {
  id?: string;
  name: string;
  description?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdministrativeDocumentDoc {
  id?: string;
  reference: string;
  title: string;
  category: string;
  description?: string;
  creationDate: string;
  receivedDate?: string;
  authorId: string;
  authorName: string;
  service?: string;
  partnerName?: string;
  professionalName?: string;
  establishmentName?: string;
  fileUrl?: string;
  fileName?: string;
  confidentiality: ConfidentialityLevel;
  expirationDate?: string;
  version?: number;
  modificationHistory?: string;
  incomplete?: boolean;
  archived?: boolean;
  status: AdminDocStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContractTemplateDoc {
  id?: string;
  code: string;
  title: string;
  categoryCode: ContractCategoryCode;
  categoryLabel: string;
  bodyTemplate: string;
  variablesHint?: string;
  validated?: boolean;
  lockedOriginal?: boolean;
  version: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminContractDoc {
  id?: string;
  reference: string;
  categoryCode?: ContractCategoryCode;
  contractType: string;
  professionalId?: string;
  professionalName?: string;
  establishmentOwnerId?: string;
  establishmentName?: string;
  parties?: string;
  partiesContacts?: string;
  subject?: string;
  startDate: string;
  endDate?: string;
  duration?: string;
  specialConditions?: string;
  annexesRef?: string;
  generatedBody?: string;
  templateId?: string;
  ownerName?: string;
  ownerId?: string;
  service?: string;
  signatureStatus?: SignatureMethod;
  confidentiality?: ConfidentialityLevel;
  archived?: boolean;
  status: ContractStatusV2;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContractSignatureDoc {
  id?: string;
  contractId: string;
  contractRef: string;
  contractTitle: string;
  signerName: string;
  signerRole: string;
  signerOrder: number;
  method: SignatureMethod;
  sentDate?: string;
  signedDate?: string;
  signedFileUrl?: string;
  notes?: string;
  status: 'en_attente' | 'signe' | 'refuse' | 'annule';
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnerDoc {
  id?: string;
  code: string;
  organizationName: string;
  partnerType: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  contactName: string;
  contactRole?: string;
  collaborationDomain?: string;
  firstContactDate?: string;
  agreementRef?: string;
  exchangeHistory?: string;
  commonProjects?: string;
  assignedOwnerName?: string;
  assignedOwnerId?: string;
  status: 'prospect' | 'negociation' | 'actif' | 'suspendu' | 'cloture' | 'archive';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnershipAgreementDoc {
  id?: string;
  reference: string;
  partnerId: string;
  partnerName: string;
  title: string;
  commitments?: string;
  objectives?: string;
  responsibilities?: string;
  startDate: string;
  endDate?: string;
  duration?: string;
  fileUrl?: string;
  difficulties?: string;
  status: 'brouillon' | 'en_revision' | 'actif' | 'a_renouveler' | 'expire' | 'cloture' | 'archive';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnershipActivityDoc {
  id?: string;
  agreementId?: string;
  partnerId: string;
  partnerName: string;
  activityType: 'activite' | 'reunion' | 'compte_rendu' | 'difficulte' | 'suivi';
  title: string;
  activityDate: string;
  summary: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IncomingMailDoc {
  id?: string;
  registrationNumber: string;
  receivedDate: string;
  senderName: string;
  organization?: string;
  subject: string;
  category: string;
  fileUrl?: string;
  assignedToName?: string;
  assignedToId?: string;
  priority: 'normale' | 'haute' | 'urgente';
  notes?: string;
  archived?: boolean;
  status: MailStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OutgoingMailDoc {
  id?: string;
  reference: string;
  sentDate: string;
  recipientName: string;
  organization?: string;
  subject: string;
  content: string;
  attachmentUrl?: string;
  responsibleName: string;
  responsibleId: string;
  archived?: boolean;
  status: OutgoingMailStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InternalMemoDoc {
  id?: string;
  reference: string;
  memoType: MemoType;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  recipientsText: string;
  publishedDate: string;
  service?: string;
  fileUrl?: string;
  confidentiality: ConfidentialityLevel;
  status: 'brouillon' | 'publie' | 'archive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminTaskDoc {
  id?: string;
  code: string;
  title: string;
  description?: string;
  assigneeId?: string;
  assigneeName: string;
  service: string;
  dueDate?: string;
  priority: 'normale' | 'haute' | 'urgente';
  attachmentUrl?: string;
  followUpNotes?: string;
  status: AdminTaskStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminMeetingDoc {
  id?: string;
  code: string;
  subject: string;
  meetingDateTime: string;
  location: string;
  participants: string;
  agenda: string;
  prepDocsUrl?: string;
  decisions?: string;
  actionOwners?: string;
  followUpDate?: string;
  status: 'planifiee' | 'confirmee' | 'realisee' | 'reportee' | 'annulee';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeetingMinuteDoc {
  id?: string;
  reference: string;
  meetingId: string;
  meetingSubject: string;
  meetingDate: string;
  content: string;
  decisions?: string;
  actionItems?: string;
  authorId: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentArchiveDoc {
  id?: string;
  sourceCollection: string;
  sourceId: string;
  reference: string;
  title: string;
  category: string;
  year: string;
  service?: string;
  partnerName?: string;
  professionalName?: string;
  establishmentName?: string;
  contractType?: string;
  confidentiality: ConfidentialityLevel;
  snapshotSummary: string;
  fileUrl?: string;
  version: number;
  archivedBy: string;
  archivedByName: string;
  archivedAt?: unknown;
}

export interface AdminServiceDoc {
  id?: string;
  name: string;
  headName: string;
  description?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AdministrativeNotificationDoc {
  id?: string;
  recipientId: string;
  senderId: string;
  eventType:
    | 'courrier_recu'
    | 'courrier_a_traiter'
    | 'contrat_signature'
    | 'contrat_expiration'
    | 'convention_renouvellement'
    | 'nouveau_partenariat'
    | 'document_manquant'
    | 'tache_retard'
    | 'reunion_programmee'
    | 'note_service'
    | 'decision_publiee'
    | 'general';
  title: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminAuditLogDoc {
  id?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export const DEFAULT_DOCUMENT_CATEGORIES: string[] = [
  'Statuts de U.E.M.',
  'Règlement intérieur',
  'Documents administratifs',
  'Documents de personnalité juridique',
  "Documents d'identification",
  'Lettres officielles',
  "Rapports d'activités",
  'Procès-verbaux',
  'Notes de service',
  'Décisions administratives',
  'Documents de partenariat',
  'Documents de recrutement',
  'Documents de formation',
  'Documents financiers confidentiels',
];

export const CONTRACT_CATEGORIES: { code: ContractCategoryCode; label: string }[] = [
  { code: 'A', label: 'A. Contrats U.E.M. – Établissements de soins' },
  { code: 'B', label: 'B. Contrats U.E.M. – Professionnels de santé' },
  { code: 'C', label: "C. Contrats d'accompagnement et de placement" },
  { code: 'D', label: 'D. Contrats de formation' },
  { code: 'E', label: 'E. Contrats de collaboration' },
  { code: 'F', label: 'F. Contrats de prestation de services' },
  { code: 'G', label: 'G. Autres contrats administratifs' },
];

export const PARTNER_TYPES: string[] = [
  'Hôpital',
  'Clinique',
  'Centre médical',
  'Cabinet médical',
  'Centre de formation',
  'Université / Institut supérieur',
  'Association',
  'Organisation non gouvernementale (ONG)',
  'Institution publique',
  'Entreprise privée',
  'Partenaire technique et financier',
];

export const DEFAULT_ADMIN_SERVICES: { name: string; headName: string; description: string }[] = [
  { name: 'Direction générale', headName: 'Gm Grevis Nkanka', description: 'Supervision stratégique et validation générale.' },
  { name: 'Direction administrative et financière', headName: '', description: 'Administration générale, budget et comptabilité.' },
  { name: 'Ressources humaines', headName: '', description: 'Gestion des dossiers du personnel et évaluation.' },
  { name: 'Service recrutement et placement', headName: '', description: 'Sélection, entretiens et affectations médicales.' },
  { name: 'Service formation', headName: '', description: 'Programmes pédagogiques, stages et attestations.' },
  { name: 'Service communication et partenariats', headName: '', description: 'Relations institutionnelles et conventions.' },
  { name: 'Service informatique', headName: '', description: 'Infrastructure numérique, sécurité et support.' },
  { name: 'Coordination administrative', headName: '', description: 'Courriers, réunions, archives et suivi des tâches.' },
];

export const DEFAULT_CONTRACT_TEMPLATE_SEEDS: {
  code: string;
  title: string;
  categoryCode: ContractCategoryCode;
  categoryLabel: string;
  variablesHint: string;
  bodyTemplate: string;
}[] = [
  {
    code: 'MOD-CTR-EST',
    title: 'Contrat de collaboration U.E.M. — Établissement de soins',
    categoryCode: 'A',
    categoryLabel: 'A. Contrats U.E.M. – Établissements de soins',
    variablesHint: '{{REFERENCE}}, {{ETABLISSEMENT}}, {{REPRESENTANT}}, {{OBJET}}, {{DATE_DEBUT}}, {{DATE_FIN}}, {{CONDITIONS}}',
    bodyTemplate: `CONTRAT DE COLLABORATION INSTITUTIONNELLE\nRéférence : {{REFERENCE}}\n\nEntre :\nL'Unité d'Emploi Médical (U.E.M.), basée à Kinshasa, RDC,\nEt :\n{{ETABLISSEMENT}}, représenté(e) par {{REPRESENTANT}}.\n\nObjet :\n{{OBJET}}\n\nDurée et prise d'effet :\nDu {{DATE_DEBUT}} au {{DATE_FIN}}.\n\nConditions particulières (à compléter et faire valider avant signature) :\n{{CONDITIONS}}\n\n[Modèle indicatif : les clauses juridiques définitives doivent être vérifiées et validées par la Direction U.E.M. et les parties avant toute signature.]`,
  },
  {
    code: 'MOD-CTR-PLC',
    title: "Contrat d'accompagnement et de placement en emploi",
    categoryCode: 'C',
    categoryLabel: "C. Contrats d'accompagnement et de placement",
    variablesHint: '{{REFERENCE}}, {{PROFESSIONNEL}}, {{ETABLISSEMENT}}, {{POSTE}}, {{DATE_DEBUT}}, {{CONDITIONS}}',
    bodyTemplate: `CONTRAT D'ACCOMPAGNEMENT ET DE PLACEMENT\nRéférence : {{REFERENCE}}\n\nProfessionnel accompagné : {{PROFESSIONNEL}}\nÉtablissement d'accueil : {{ETABLISSEMENT}}\nPoste / Fonction : {{POSTE}}\nDate de prise d'effet : {{DATE_DEBUT}}\n\nEngagements et modalités (à compléter selon accord validé) :\n{{CONDITIONS}}\n\n[Modèle indicatif : aucune signature ni clause financière n'est pré-validée automatiquement.]`,
  },
  {
    code: 'MOD-REG-PRO',
    title: 'Règlement intérieur destiné aux professionnels placés',
    categoryCode: 'B',
    categoryLabel: 'B. Contrats U.E.M. – Professionnels de santé',
    variablesHint: '{{REFERENCE}}, {{PROFESSIONNEL}}, {{ETABLISSEMENT}}, {{DATE_DEBUT}}, {{CONDITIONS}}',
    bodyTemplate: `RÈGLEMENT INTÉRIEUR — PERSONNEL PLACÉ U.E.M.\nRéférence : {{REFERENCE}}\n\nConcerné(e) : {{PROFESSIONNEL}}\nStructure d'affectation : {{ETABLISSEMENT}}\nDate d'entrée en vigueur : {{DATE_DEBUT}}\n\nDispositions applicables :\n{{CONDITIONS}}\n\n[Texte de référence soumis à l'acceptation expresse et signée des parties.]`,
  },
  {
    code: 'MOD-CTR-FRM',
    title: 'Contrat de formation U.E.M.',
    categoryCode: 'D',
    categoryLabel: 'D. Contrats de formation',
    variablesHint: '{{REFERENCE}}, {{PROFESSIONNEL}}, {{FORMATION}}, {{DATE_DEBUT}}, {{DATE_FIN}}, {{CONDITIONS}}',
    bodyTemplate: `CONTRAT DE FORMATION\nRéférence : {{REFERENCE}}\n\nBénéficiaire : {{PROFESSIONNEL}}\nIntitulé du programme : {{FORMATION}}\nPériode : du {{DATE_DEBUT}} au {{DATE_FIN}}\n\nModalités pédagogiques et administratives :\n{{CONDITIONS}}\n\n[Modèle de base à compléter avant validation.]`,
  },
  {
    code: 'MOD-CNV-PRT',
    title: 'Convention de partenariat institutionnel',
    categoryCode: 'E',
    categoryLabel: 'E. Contrats de collaboration',
    variablesHint: '{{REFERENCE}}, {{PARTENAIRE}}, {{OBJET}}, {{DATE_DEBUT}}, {{DATE_FIN}}, {{CONDITIONS}}',
    bodyTemplate: `CONVENTION DE PARTENARIAT\nRéférence : {{REFERENCE}}\n\nEntre l'Unité d'Emploi Médical (U.E.M.) et {{PARTENAIRE}}.\n\nObjet de la convention :\n{{OBJET}}\n\nDurée : du {{DATE_DEBUT}} au {{DATE_FIN}}.\n\nEngagements et responsabilités :\n{{CONDITIONS}}\n\n[Document de travail à soumettre à relecture et signature des parties autorisées.]`,
  },
  {
    code: 'MOD-CTR-PRS',
    title: 'Contrat de prestation de services',
    categoryCode: 'F',
    categoryLabel: 'F. Contrats de prestation de services',
    variablesHint: '{{REFERENCE}}, {{PRESTATAIRE}}, {{OBJET}}, {{DATE_DEBUT}}, {{DATE_FIN}}, {{CONDITIONS}}',
    bodyTemplate: `CONTRAT DE PRESTATION DE SERVICES\nRéférence : {{REFERENCE}}\n\nPrestataire : {{PRESTATAIRE}}\nObjet de la prestation : {{OBJET}}\nPériode d'exécution : du {{DATE_DEBUT}} au {{DATE_FIN}}\n\nConditions convenues :\n{{CONDITIONS}}`,
  },
];

export const ADMIN_STATUS_LABELS: Record<string, string> = {
  // Confidentiality
  public_interne: 'Public interne',
  interne: 'Interne',
  confidentiel: 'Confidentiel',
  direction_strict: 'Direction strictement confidentiel',
  // Doc status
  brouillon: 'Brouillon',
  en_revision: 'En révision',
  valide: 'Validé',
  actif: 'Actif',
  active: 'Actif',
  draft: 'Brouillon',
  expired: 'Expiré',
  expire: 'Arrivé à expiration',
  terminated: 'Résilié',
  resilie: 'Résilié',
  archive: 'Archivé',
  // Contract status
  en_attente_signature: 'En attente de signature',
  signe: 'Signé',
  suspendu: 'Suspendu',
  // Signatures
  prepare: 'Document préparé',
  imprime_signe_main: 'Imprimé et signé à la main',
  signature_electronique: 'Signé électroniquement',
  en_attente: 'En attente',
  refuse: 'Refusé',
  annule: 'Annulé',
  // Partners & agreements
  prospect: 'Prospect',
  negociation: 'En négociation',
  a_renouveler: 'À renouveler',
  cloture: 'Clôturé',
  // Mail
  recu: 'Reçu',
  en_cours: 'En cours',
  traite: 'Traité',
  transmis: 'Transmis',
  pret_envoi: 'Prêt pour envoi',
  envoye: 'Envoyé',
  // Memos
  note_service: 'Note de service',
  instruction: 'Instruction administrative',
  decision: 'Décision',
  circulaire: 'Circulaire',
  communication_interne: 'Communication interne',
  convocation: 'Convocation',
  avis_officiel: 'Avis officiel',
  publie: 'Publié',
  // Tasks
  nouvelle: 'Nouvelle',
  attribuee: 'Attribuée',
  terminee: 'Terminée',
  annulee: 'Annulée',
  // Priority
  normale: 'Normale',
  haute: 'Haute',
  urgente: 'Urgente',
  // Meetings
  planifiee: 'Planifiée',
  confirmee: 'Confirmée',
  realisee: 'Réalisée',
  reportee: 'Reportée',
};

export function adminStatusColor(status: string): string {
  switch (status) {
    case 'valide':
    case 'actif':
    case 'active':
    case 'signe':
    case 'traite':
    case 'envoye':
    case 'publie':
    case 'terminee':
    case 'confirmee':
    case 'realisee':
      return 'text-[#088A26]';
    case 'en_revision':
    case 'en_attente_signature':
    case 'en_attente':
    case 'recu':
    case 'en_cours':
    case 'transmis':
    case 'pret_envoi':
    case 'nouvelle':
    case 'attribuee':
    case 'planifiee':
    case 'reportee':
    case 'negociation':
    case 'a_renouveler':
    case 'haute':
      return 'text-[#2567E8]';
    case 'expire':
    case 'expired':
    case 'resilie':
    case 'terminated':
    case 'suspendu':
    case 'refuse':
    case 'annule':
    case 'annulee':
    case 'urgente':
    case 'direction_strict':
      return 'text-[#B42318]';
    default:
      return 'text-slate-600';
  }
}

export function generateAdminCode(
  prefix: 'DOC' | 'CTR' | 'PRT' | 'CNV' | 'CE' | 'CS' | 'NS' | 'TSK' | 'REU' | 'PV' | 'ARC' | 'MOD'
): string {
  const year = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  return `UEM-${prefix}-${year}-${num}`;
}

export function daysUntilDate(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function isExpiringSoon(dateStr?: string, withinDays = 30): boolean {
  const diff = daysUntilDate(dateStr);
  return diff !== null && diff >= 0 && diff <= withinDays;
}

export function isPastDate(dateStr?: string): boolean {
  const diff = daysUntilDate(dateStr);
  return diff !== null && diff < 0;
}

export function fillTemplateVariables(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key: string) => values[key] || `[${key}]`);
}
