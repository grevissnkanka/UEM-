export type UserRole =
  | 'super_admin'
  | 'direction_generale'
  | 'direction_administrative'
  | 'admin_rh'
  | 'responsable_recrutement'
  | 'responsable_formation'
  | 'direction_financiere'
  | 'agent_administratif'
  | 'professionnel'
  | 'etablissement'
  | 'etudiant';

export type AdminRole =
  | 'super_admin'
  | 'direction_generale'
  | 'direction_administrative'
  | 'admin_rh'
  | 'responsable_recrutement'
  | 'responsable_formation'
  | 'direction_financiere'
  | 'agent_administratif';

export type PublicRole = 'professionnel' | 'etablissement' | 'etudiant';

export type AccountStatus =
  | 'pending'
  | 'active'
  | 'verified'
  | 'suspended'
  | 'blocked'
  | 'disabled';

export interface UserProfile {
  uid: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  uemCode?: string;
  jobTitle?: string;
  role: UserRole;
  status: AccountStatus;
  photoURL?: string;
  organization?: string;
  lastLoginAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  updatedAt?: unknown;
}

export interface BrandSettings {
  organizationName: string;
  slogan: string;
  founder?: string;
  email?: string;
  phone?: string;
  city?: string;
  logoDataUrl?: string;
  androidApkUrl?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface ProfessionalDoc {
  id?: string;
  ownerId: string;
  uemId?: string;
  fullName: string;
  gender?: string;
  birthDate?: string;
  email?: string;
  address?: string;
  province?: string;
  commune?: string;
  specialty: string;
  professionType?: string;
  licenseNumber?: string;
  yearsExperience?: number;
  city?: string;
  phone?: string;
  photoDataUrl?: string;
  trainingInstitutions?: string;
  academicBackground?: string;
  summary?: string;
  skills?: string;
  diplomas?: string;
  experiences?: string;
  desiredContractType?: string;
  desiredZone?: string;
  lookingForJob?: boolean;
  documentsRef?: string;
  availability: 'available' | 'placed' | 'unavailable';
  verificationStatus: 'pending' | 'verified' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EstablishmentDoc {
  id?: string;
  ownerId: string;
  uemId?: string;
  name: string;
  facilityType: string;
  registrationNumber?: string;
  address?: string;
  province?: string;
  commune?: string;
  city?: string;
  responsibleName: string;
  responsibleRole?: string;
  contactPerson?: string;
  contactPhone?: string;
  contactEmail?: string;
  services?: string;
  staffNeeds?: string;
  openPositions?: number;
  desiredProfiles?: string;
  desiredSpecialties?: string;
  desiredContractType?: string;
  recruitmentConditions?: string;
  partnershipStatus?: 'prospect' | 'actif' | 'suspendu' | 'archive';
  documentsRef?: string;
  status: 'pending' | 'approved' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentDoc {
  id?: string;
  ownerId: string;
  fullName: string;
  institution: string;
  studyLevel: string;
  fieldOfStudy: string;
  city?: string;
  status: 'active' | 'in_internship' | 'graduated';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobOfferDoc {
  id?: string;
  createdBy: string;
  establishmentName: string;
  hideEstablishmentName?: boolean;
  title: string;
  profession?: string;
  specialty: string;
  contractType: 'CDI' | 'CDD' | 'Vacation' | 'Remplacement' | 'Stage';
  location: string;
  description?: string;
  requirements?: string;
  qualifications?: string;
  minExperience?: number;
  skills?: string;
  workingConditions?: string;
  deadlineDate?: string;
  applicationInstructions?: string;
  recruitmentRef?: string;
  positions?: number;
  archived?: boolean;
  status: 'draft' | 'published' | 'paused' | 'closed' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ApplicationStatus =
  | 'submitted'
  | 'candidature_envoyee'
  | 'nouvelle_demande'
  | 'en_attente'
  | 'en_etude'
  | 'en_cours_examen'
  | 'reviewing'
  | 'candidature_en_cours'
  | 'preselectionnee'
  | 'entretien_programme'
  | 'shortlisted'
  | 'selectionne'
  | 'retenue'
  | 'place'
  | 'accepted'
  | 'non_retenue'
  | 'refuse'
  | 'rejected'
  | 'retiree_candidat'
  | 'suspendu';

export interface ApplicationDoc {
  id?: string;
  reference?: string;
  applicantId: string;
  applicantName: string;
  applicantUemId?: string;
  profession?: string;
  specialty?: string;
  jobOfferId: string;
  jobTitle: string;
  establishmentOwnerId: string;
  establishmentName?: string;
  motivation?: string;
  documentsRef?: string;
  interviewDate?: string;
  interviewLocation?: string;
  interviewNotes?: string;
  startServiceDate?: string;
  integrationNotes?: string;
  establishmentDecision?: 'pending' | 'approved' | 'rejected';
  establishmentDecisionNote?: string;
  status: ApplicationStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RecruitmentStatus =
  | 'open'
  | 'nouvelle_demande'
  | 'en_attente_examen'
  | 'en_etude'
  | 'en_cours_traitement'
  | 'recherche_candidats'
  | 'sourcing'
  | 'candidats_proposes'
  | 'entretien_en_cours'
  | 'entretien_programme'
  | 'interviewing'
  | 'candidat_selectionne'
  | 'selectionne'
  | 'demande_satisfaite'
  | 'place'
  | 'completed'
  | 'demande_suspendue'
  | 'suspendu'
  | 'demande_annulee'
  | 'refuse'
  | 'cancelled';

export interface RecruitmentDoc {
  id?: string;
  reference?: string;
  requesterId: string;
  establishmentName: string;
  positionTitle: string;
  profession?: string;
  specialty?: string;
  headcount: number;
  qualifications?: string;
  minExperience?: number;
  skills?: string;
  contractType?: string;
  schedule?: string;
  location?: string;
  compensation?: string;
  desiredStartDate?: string;
  documentsRef?: string;
  urgency: 'normal' | 'high' | 'urgent';
  notes?: string;
  status: RecruitmentStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PlacementStatus =
  | 'planned'
  | 'active'
  | 'completed'
  | 'terminated'
  | 'en_preparation'
  | 'en_attente_validation'
  | 'placement_confirme'
  | 'attente_prise_service'
  | 'en_activite'
  | 'suspendu'
  | 'termine'
  | 'remplacement_necessaire';

export interface PlacementDoc {
  id?: string;
  reference?: string;
  applicationId?: string;
  recruitmentRef?: string;
  professionalId: string;
  professionalName: string;
  establishmentOwnerId: string;
  establishmentName: string;
  roleTitle: string;
  functionTitle?: string;
  selectionDate?: string;
  startDate: string;
  endDate?: string;
  contractType?: string;
  agreedConditions?: string;
  documentsRef?: string;
  supervisorName?: string;
  status: PlacementStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ReplacementStatus =
  | 'pending'
  | 'matching'
  | 'assigned'
  | 'closed'
  | 'nouveau'
  | 'analyse'
  | 'recherche_remplacant'
  | 'propose'
  | 'remplace'
  | 'cloture';

export interface ReplacementDoc {
  id?: string;
  reference?: string;
  placementId?: string;
  placementRef?: string;
  requesterId: string;
  professionalName?: string;
  establishmentName: string;
  specialty: string;
  incidentDate?: string;
  periodStart: string;
  periodEnd?: string;
  reason?: string;
  assignedHandler?: string;
  replacementCandidate?: string;
  adoptedSolution?: string;
  status: ReplacementStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type InterviewStatus = 'programme' | 'confirme' | 'realise' | 'reporte' | 'annule';

export interface InterviewDoc {
  id?: string;
  applicationId?: string;
  candidateId: string;
  candidateName: string;
  establishmentOwnerId: string;
  establishmentName?: string;
  jobTitle: string;
  scheduledAt: string;
  locationOrLink: string;
  participants?: string;
  results?: string;
  observations?: string;
  finalDecision?: 'en_attente' | 'retenu' | 'non_retenu' | 'a_revoir';
  createdBy: string;
  status: InterviewStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FollowUpType =
  | 'prise_de_service'
  | 'evaluation_integration'
  | 'contact_professionnel'
  | 'contact_etablissement'
  | 'signalement_difficulte'
  | 'rapport_administratif';

export interface FollowUpDoc {
  id?: string;
  placementId: string;
  placementRef?: string;
  professionalId: string;
  professionalName: string;
  establishmentOwnerId: string;
  establishmentName: string;
  followUpType: FollowUpType;
  followUpDate: string;
  nextFollowUpDate?: string;
  satisfactionScore?: number;
  difficulties?: string;
  observations?: string;
  status: 'planifie' | 'realise' | 'en_retard';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContractDoc {
  id?: string;
  reference: string;
  professionalId: string;
  professionalName: string;
  establishmentOwnerId: string;
  establishmentName: string;
  contractType: 'CDI' | 'CDD' | 'Vacation' | 'Remplacement' | 'Convention';
  startDate: string;
  endDate?: string;
  status: 'draft' | 'active' | 'expired' | 'terminated';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingProgramDoc {
  id?: string;
  createdBy: string;
  title: string;
  category: string;
  instructor?: string;
  startDate: string;
  endDate?: string;
  duration: string;
  capacity?: number;
  location?: string;
  materialsRef?: string;
  description?: string;
  status: 'draft' | 'published' | 'completed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingEnrollmentDoc {
  id?: string;
  userId: string;
  userName: string;
  trainingId: string;
  trainingTitle: string;
  attended?: boolean;
  score?: number;
  certificateIssued?: boolean;
  status: 'requested' | 'confirmed' | 'completed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InternshipDoc {
  id?: string;
  studentId: string;
  studentName: string;
  institution: string;
  domain: string;
  preferredPeriod?: string;
  hostEstablishment?: string;
  notes?: string;
  status: 'requested' | 'reviewing' | 'placed' | 'completed' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentDoc {
  id?: string;
  recordedBy: string;
  payerName: string;
  category: string;
  amount: number;
  currency: 'USD' | 'CDF';
  method?: string;
  reference?: string;
  date: string;
  status: 'pending' | 'received' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlacementContributionDoc {
  id?: string;
  recordedBy: string;
  professionalName: string;
  establishmentName: string;
  netSalary: number;
  currency: 'USD' | 'CDF';
  monthlyContribution: number; // 15% of netSalary
  totalSixMonths: number;      // monthlyContribution * 6
  monthsPaid: number;          // 0..6
  startDate: string;
  status: 'active' | 'completed' | 'overdue';
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinancialTransactionDoc {
  id?: string;
  recordedBy: string;
  direction: 'income' | 'expense';
  label: string;
  category: string;
  amount: number;
  currency: 'USD' | 'CDF';
  date: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationDoc {
  id?: string;
  recipientId: string;
  senderId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MessageDoc {
  id?: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  subject: string;
  body: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnershipDoc {
  id?: string;
  createdBy: string;
  partnerName: string;
  partnerType: string;
  contactName?: string;
  signedDate?: string;
  validUntil?: string;
  scope?: string;
  activities?: string;
  status: 'negotiation' | 'active' | 'expired';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationDoc {
  id?: string;
  evaluatorId: string;
  subjectId: string;
  subjectName: string;
  context?: string;
  score: number;
  comments?: string;
  period: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DocumentCategory =
  | 'CV'
  | 'Diplôme'
  | 'Attestation'
  | 'Contrat de placement'
  | 'Contrat de collaboration'
  | 'Contrat de formation'
  | 'Règlement intérieur'
  | "Fiche d'inscription"
  | 'Lettre administrative'
  | 'Convention de partenariat'
  | "Rapport d'activités"
  | 'Document du personnel'
  | 'Contrat'
  | 'Administratif'
  | 'Autre';

export interface DocumentRecordDoc {
  id?: string;
  ownerId: string;
  title: string;
  docType: DocumentCategory;
  fileRef?: string;
  notes?: string;
  archived?: boolean;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClaimDoc {
  id?: string;
  authorId: string;
  authorName: string;
  category: string;
  subject: string;
  description: string;
  resolution?: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogDoc {
  id?: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export const BOOTSTRAP_ADMIN_EMAIL = 'unitedemploimedicaluem@gmail.com';

export const OFFICIAL_LOGO_PATH = '/assets/aistudio/UEM_logo_HQ__1___1_.1_36c5c696.png';

export const UEM_COLORS = {
  logoGreen: '#09CE33',
  greenAccessible: '#088A26',
  greenDark: '#066E1E',
  greenSoft: '#E8FCEC',
  logoBlue: '#528EFF',
  blueAccessible: '#2567E8',
  blueDark: '#1A4EC2',
  blueSoft: '#EDF4FF',
} as const;

export const UEM_IDENTITY = {
  shortName: 'U.E.M.',
  fullName: "Unité d'Emploi Médical",
  slogan: 'Ensemble, valorisons notre domaine',
  founder: 'Gm Grevis Nkanka',
  location: 'Kinshasa, République démocratique du Congo',
  email: 'unitedemploimedicaluem@gmail.com',
  phone: '+243 817359094',
} as const;

export function generateUemCode(
  prefix: 'PRO' | 'EST' | 'USR' | 'REC' | 'APP' | 'PLC' | 'RPL' | 'INT'
): string {
  const year = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  return `UEM-${prefix}-${year}-${num}`;
}
