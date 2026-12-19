import type { UserRole } from './uem';

export type TrainingProgramStatus =
  | 'brouillon'
  | 'en_attente_validation'
  | 'programme'
  | 'publie'
  | 'en_cours'
  | 'suspendu'
  | 'cloture'
  | 'termine'
  | 'archive';

export type TrainingRegistrationStatus =
  | 'nouvelle_inscription'
  | 'en_attente_validation'
  | 'dossier_incomplet'
  | 'accepte'
  | 'refuse'
  | 'liste_attente'
  | 'inscrit_definitivement'
  | 'desistement';

export type TrainingSessionMode = 'presentiel' | 'en_ligne' | 'hybride';

export type TrainingSessionStatus =
  | 'planifiee'
  | 'confirmee'
  | 'en_cours'
  | 'reportee'
  | 'terminee'
  | 'annulee';

export type TrainingScheduleEventType =
  | 'formation'
  | 'cours'
  | 'seance_pratique'
  | 'evaluation'
  | 'examen'
  | 'reunion_pedagogique'
  | 'remise_attestation';

export type TrainingResourceType =
  | 'pdf'
  | 'support_cours'
  | 'presentation'
  | 'image'
  | 'video'
  | 'exercice'
  | 'travaux_pratiques'
  | 'document_complementaire';

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'retard'
  | 'absence_justifiee';

export type AssessmentType =
  | 'theorique'
  | 'pratique'
  | 'exercice'
  | 'travail_individuel'
  | 'travail_groupe'
  | 'resultat_final';

export type CertificateType =
  | 'attestation_participation'
  | 'attestation_formation'
  | 'certificat_reussite'
  | 'attestation_stage'
  | 'releve_resultats';

export type TrainingPaymentStatus =
  | 'en_attente'
  | 'partiel'
  | 'recu'
  | 'exonere'
  | 'annule';

export interface TrainingDomainDoc {
  id?: string;
  name: string;
  description?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingProgramV2Doc {
  id?: string;
  code: string;
  title: string;
  domainId?: string;
  domainName: string;
  objectives?: string;
  description?: string;
  skillsToAcquire?: string;
  admissionConditions?: string;
  targetAudience?: string;
  prerequisites?: string;
  duration: string;
  hoursVolume?: number;
  pedagogicalMethod?: string;
  syllabus?: string;
  availableSeats: number;
  participationMode: TrainingSessionMode;
  isPaid: boolean;
  registrationFee?: number;
  tuitionFee?: number;
  feeCurrency?: 'USD' | 'CDF';
  startDate: string;
  endDate?: string;
  location: string;
  trainerId?: string;
  trainerUserId?: string;
  trainerName?: string;
  status: TrainingProgramStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainerDoc {
  id?: string;
  code: string;
  userId?: string;
  photoUrl?: string;
  fullName: string;
  phone?: string;
  email?: string;
  address?: string;
  profession: string;
  specialty: string;
  diplomas?: string;
  qualifications?: string;
  experiences?: string;
  domains?: string;
  documentsRef?: string;
  availability?: string;
  assignedProgramIds?: string[];
  status: 'actif' | 'inactif' | 'suspendu';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingRegistrationDoc {
  id?: string;
  code: string;
  programId: string;
  programTitle: string;
  trainerUserId?: string;
  userId: string;
  fullName: string;
  photoUrl?: string;
  phone?: string;
  email?: string;
  profession?: string;
  specialty?: string;
  educationLevel?: string;
  diplomas?: string;
  experiences?: string;
  motivation?: string;
  documentsRef?: string;
  reviewNote?: string;
  status: TrainingRegistrationStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingSessionDoc {
  id?: string;
  code: string;
  programId: string;
  programTitle: string;
  trainerId?: string;
  trainerUserId?: string;
  trainerName?: string;
  startDate: string;
  endDate?: string;
  scheduleHours?: string;
  participantCount?: number;
  roomOrLocation?: string;
  address?: string;
  mode: TrainingSessionMode;
  coursePlan?: string;
  rescheduleNote?: string;
  status: TrainingSessionStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingScheduleDoc {
  id?: string;
  programId?: string;
  programTitle?: string;
  sessionId?: string;
  trainerUserId?: string;
  title: string;
  eventType: TrainingScheduleEventType;
  startDateTime: string;
  endDateTime?: string;
  locationOrLink?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingResourceDoc {
  id?: string;
  programId: string;
  programTitle: string;
  trainerUserId?: string;
  title: string;
  resourceType: TrainingResourceType;
  fileUrl: string;
  fileName?: string;
  description?: string;
  visibleToParticipants: boolean;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecordDoc {
  id?: string;
  programId: string;
  programTitle: string;
  sessionId?: string;
  sessionLabel: string;
  attendanceDate: string;
  participantUserId: string;
  participantName: string;
  trainerUserId?: string;
  recordedBy: string;
  recordedByName: string;
  note?: string;
  status: AttendanceStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingAssessmentDoc {
  id?: string;
  programId: string;
  programTitle: string;
  trainerUserId?: string;
  title: string;
  assessmentType: AssessmentType;
  maxScore: number;
  assessmentDate: string;
  instructions?: string;
  published: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingResultDoc {
  id?: string;
  assessmentId: string;
  assessmentTitle: string;
  programId: string;
  programTitle: string;
  participantUserId: string;
  participantName: string;
  trainerUserId?: string;
  score: number;
  maxScore: number;
  appreciation?: string;
  pedagogicallyValidated: boolean;
  outcome?: 'en_attente' | 'reussi' | 'ajourne' | 'a_rattraper';
  published: boolean;
  gradedBy: string;
  gradedByName: string;
  lastModifiedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PracticalInternshipDoc {
  id?: string;
  code: string;
  participantUserId: string;
  participantName: string;
  establishmentId?: string;
  establishmentName: string;
  supervisorName: string;
  trainerUserId?: string;
  practiceDomain: string;
  objectives?: string;
  startDate: string;
  endDate?: string;
  schedule?: string;
  acquiredSkills?: string;
  evaluationSheet?: string;
  supervisorObservations?: string;
  finalReport?: string;
  score?: number;
  status: 'demande' | 'planifie' | 'en_cours' | 'evalue' | 'termine' | 'annule';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingCertificateDoc {
  id?: string;
  certificateNumber: string;
  certificateType: CertificateType;
  beneficiaryUserId: string;
  beneficiaryName: string;
  programId?: string;
  programTitle: string;
  duration?: string;
  periodStart?: string;
  periodEnd?: string;
  trainerName?: string;
  responsibleName: string;
  stampLabel?: string;
  scoreSummary?: string;
  issuedDate: string;
  externalRecognitionVerified?: boolean;
  externalRecognitionNote?: string;
  status: 'valide' | 'revoque';
  issuedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingPaymentDoc {
  id?: string;
  code: string;
  registrationId?: string;
  programId: string;
  programTitle: string;
  participantUserId?: string;
  participantName: string;
  isFree: boolean;
  registrationFee: number;
  tuitionFee: number;
  discount: number;
  exemption: boolean;
  amountPaid: number;
  balanceDue: number;
  currency: 'USD' | 'CDF';
  paymentMethod?: string;
  reference?: string;
  paymentDate: string;
  notes?: string;
  status: TrainingPaymentStatus;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingNotificationDoc {
  id?: string;
  recipientId: string;
  senderId: string;
  programId?: string;
  eventType:
    | 'publication_formation'
    | 'ouverture_inscriptions'
    | 'confirmation_inscription'
    | 'decision_dossier'
    | 'modification_calendrier'
    | 'rappel_seance'
    | 'absence_enregistree'
    | 'publication_resultats'
    | 'fin_formation'
    | 'attestation_disponible'
    | 'difficulte_pedagogique'
    | 'general';
  title: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const DEFAULT_TRAINING_DOMAINS: string[] = [
  'Soins infirmiers',
  "Premiers secours et gestes d'urgence",
  'Hygiène et prévention des infections',
  'Soins maternels et néonatals',
  'Santé communautaire',
  'Gestion des structures sanitaires',
  'Surveillance et suivi des patients',
  'Éducation et sensibilisation sanitaire',
  'Accompagnement des personnes âgées et dépendantes',
  'Perfectionnement professionnel',
];

export const TRAINING_STATUS_LABELS: Record<string, string> = {
  brouillon: 'Brouillon',
  en_attente_validation: 'En attente de validation',
  programme: 'Programmé',
  publie: 'Publié',
  en_cours: 'En cours',
  suspendu: 'Suspendu',
  cloture: 'Clôturé',
  termine: 'Terminé',
  archive: 'Archivé',
  // Registrations
  nouvelle_inscription: 'Nouvelle inscription',
  dossier_incomplet: 'Dossier incomplet',
  accepte: 'Accepté',
  refuse: 'Refusé',
  liste_attente: "Liste d'attente",
  inscrit_definitivement: 'Inscrit définitivement',
  desistement: 'Désistement',
  // Trainers
  actif: 'Actif',
  inactif: 'Inactif',
  // Sessions
  presentiel: 'Présentiel',
  en_ligne: 'En ligne',
  hybride: 'Hybride',
  planifiee: 'Planifiée',
  confirmee: 'Confirmée',
  reportee: 'Reportée',
  terminee: 'Terminée',
  annulee: 'Annulée',
  // Schedule
  formation: 'Formation',
  cours: 'Cours',
  seance_pratique: 'Séance pratique',
  evaluation: 'Évaluation',
  examen: 'Examen',
  reunion_pedagogique: 'Réunion pédagogique',
  remise_attestation: 'Remise des attestations',
  // Resources
  pdf: 'Document PDF',
  support_cours: 'Support de cours',
  presentation: 'Présentation',
  image: 'Image pédagogique',
  video: 'Vidéo',
  exercice: 'Exercice',
  travaux_pratiques: 'Travaux pratiques',
  document_complementaire: 'Document complémentaire',
  // Attendance
  present: 'Présent',
  absent: 'Absent',
  retard: 'Retard',
  absence_justifiee: 'Absence justifiée',
  // Assessments
  theorique: 'Évaluation théorique',
  pratique: 'Évaluation pratique',
  travail_individuel: 'Travail individuel',
  travail_groupe: 'Travail en groupe',
  resultat_final: 'Résultat final',
  en_attente: 'En attente',
  reussi: 'Réussi (validé)',
  ajourne: 'Ajourné',
  a_rattraper: 'À rattraper',
  // Internships
  demande: 'Demandé',
  planifie: 'Planifié',
  evalue: 'Évalué',
  annule: 'Annulé',
  // Certificates
  attestation_participation: 'Attestation de participation',
  attestation_formation: 'Attestation de formation',
  certificat_reussite: 'Certificat de réussite',
  attestation_stage: 'Attestation de stage',
  releve_resultats: 'Relevé de résultats',
  valide: 'Valide',
  revoque: 'Révoqué',
  // Payments
  partiel: 'Paiement partiel',
  recu: 'Reçu',
  exonere: 'Exonéré',
};

export function trainingStatusColor(status: string): string {
  switch (status) {
    case 'publie':
    case 'accepte':
    case 'inscrit_definitivement':
    case 'actif':
    case 'confirmee':
    case 'present':
    case 'reussi':
    case 'termine':
    case 'terminee':
    case 'valide':
    case 'recu':
    case 'exonere':
    case 'evalue':
      return 'text-[#088A26]';
    case 'en_attente_validation':
    case 'programme':
    case 'en_cours':
    case 'nouvelle_inscription':
    case 'liste_attente':
    case 'planifiee':
    case 'reportee':
    case 'retard':
    case 'absence_justifiee':
    case 'en_attente':
    case 'demande':
    case 'planifie':
    case 'partiel':
      return 'text-[#2567E8]';
    case 'suspendu':
    case 'refuse':
    case 'desistement':
    case 'dossier_incomplet':
    case 'inactif':
    case 'annulee':
    case 'annule':
    case 'absent':
    case 'ajourne':
    case 'a_rattraper':
    case 'revoque':
      return 'text-[#B42318]';
    default:
      return 'text-slate-600';
  }
}

export function generateTrainingCode(
  prefix: 'TRN' | 'FRM' | 'INS' | 'SES' | 'STG' | 'CERT' | 'PAY'
): string {
  const year = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  return `UEM-${prefix}-${year}-${num}`;
}

export function isTrainingAdminRole(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'direction_generale' ||
    role === 'admin_rh' ||
    role === 'responsable_formation'
  );
}

export function isTrainingStaffRole(role?: UserRole): boolean {
  return (
    isTrainingAdminRole(role) ||
    role === 'direction_administrative' ||
    role === 'agent_administratif'
  );
}

export function isSafeHttpUrl(value?: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeMediaSrc(value?: string): boolean {
  if (!value) return false;
  if (value.startsWith('data:image/')) return true;
  return isSafeHttpUrl(value);
}

export function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}
