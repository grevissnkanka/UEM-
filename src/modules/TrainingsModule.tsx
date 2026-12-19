import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { isFinanceRole } from '../lib/permissions';
import { useAuth } from '../contexts/AuthContext';
import { LoadingRows, SectionHeader } from '../components/ui/DataPrimitives';
import {
  isTrainingAdminRole,
  isTrainingStaffRole,
  type AttendanceRecordDoc,
  type PracticalInternshipDoc,
  type TrainerDoc,
  type TrainingAssessmentDoc,
  type TrainingCertificateDoc,
  type TrainingDomainDoc,
  type TrainingNotificationDoc,
  type TrainingPaymentDoc,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingResourceDoc,
  type TrainingResultDoc,
  type TrainingScheduleDoc,
  type TrainingSessionDoc,
} from '../types/training';
import { TrainingDashboardTab } from './training/TrainingDashboardTab';
import { TrainingProgramsTab } from './training/TrainingProgramsTab';
import { TrainersTab } from './training/TrainersTab';
import { RegistrationsTab } from './training/RegistrationsTab';
import { SessionsAndScheduleTab } from './training/SessionsAndScheduleTab';
import { ResourcesAndAttendanceTab } from './training/ResourcesAndAttendanceTab';
import { AssessmentsAndInternshipsTab } from './training/AssessmentsAndInternshipsTab';
import { CertificatesAndVerifyTab } from './training/CertificatesAndVerifyTab';
import { TrainingFinanceTab, TrainingReportsTab } from './training/TrainingFinanceAndReportsTab';
import { ParticipantSpaceTab, TrainerSpaceTab } from './training/TrainerAndParticipantSpaces';

type TrainingTabKey =
  | 'dashboard'
  | 'participant'
  | 'trainer'
  | 'programs'
  | 'trainers'
  | 'registrations'
  | 'sessions'
  | 'resources'
  | 'assessments'
  | 'certificates'
  | 'finance'
  | 'reports';

export const TrainingsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const uid = firebaseUser?.uid || '';
  const role = profile?.role;
  const isStaff = isTrainingStaffRole(role);
  const isAdmin = isTrainingAdminRole(role);
  const isFinance = isFinanceRole(role);

  const [tab, setTab] = useState<TrainingTabKey>(isStaff || isFinance ? 'dashboard' : 'participant');
  const [loading, setLoading] = useState(true);
  const [preselectedProgram, setPreselectedProgram] = useState<TrainingProgramV2Doc | null>(null);

  const [programs, setPrograms] = useState<TrainingProgramV2Doc[]>([]);
  const [domains, setDomains] = useState<TrainingDomainDoc[]>([]);
  const [trainers, setTrainers] = useState<TrainerDoc[]>([]);
  const [registrations, setRegistrations] = useState<TrainingRegistrationDoc[]>([]);
  const [sessions, setSessions] = useState<TrainingSessionDoc[]>([]);
  const [schedule, setSchedule] = useState<TrainingScheduleDoc[]>([]);
  const [resources, setResources] = useState<TrainingResourceDoc[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecordDoc[]>([]);
  const [assessments, setAssessments] = useState<TrainingAssessmentDoc[]>([]);
  const [results, setResults] = useState<TrainingResultDoc[]>([]);
  const [internships, setInternships] = useState<PracticalInternshipDoc[]>([]);
  const [certificates, setCertificates] = useState<TrainingCertificateDoc[]>([]);
  const [payments, setPayments] = useState<TrainingPaymentDoc[]>([]);
  const [notifications, setNotifications] = useState<TrainingNotificationDoc[]>([]);

  const myTrainerProfile = useMemo(
    () => trainers.find((t) => t.userId === uid) || null,
    [trainers, uid]
  );
  const isTrainer = Boolean(myTrainerProfile && myTrainerProfile.status === 'actif');

  const safeFetch = useCallback(async <T,>(qRef: ReturnType<typeof query>): Promise<T[]> => {
    try {
      const snap = await getDocs(qRef);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
    } catch {
      return [];
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!uid || !role) return;
    setLoading(true);
    try {
      // Role-scoped queries guarantee zero unauthorized reads and protect privacy
      const pQ = isStaff || isFinance
        ? query(collection(db, 'training_programs'), limit(150))
        : query(collection(db, 'training_programs'), where('status', 'in', ['publie', 'programme', 'en_cours', 'termine', 'cloture']), limit(150));

      const dQ = query(collection(db, 'training_domains'), limit(100));

      const trQ = isStaff
        ? query(collection(db, 'trainers'), limit(150))
        : query(collection(db, 'trainers'), where('userId', '==', uid), limit(10));

      const regQ = isStaff
        ? query(collection(db, 'training_registrations'), limit(200))
        : query(collection(db, 'training_registrations'), where('userId', '==', uid), limit(100));

      const sesQ = query(collection(db, 'training_sessions'), limit(150));
      const schQ = query(collection(db, 'training_schedule'), limit(150));
      const resQ = isStaff
        ? query(collection(db, 'training_resources'), limit(150))
        : query(collection(db, 'training_resources'), where('visibleToParticipants', '==', true), limit(150));

      const attQ = isStaff
        ? query(collection(db, 'attendance_records'), limit(300))
        : query(collection(db, 'attendance_records'), where('participantUserId', '==', uid), limit(150));

      const assQ = query(collection(db, 'training_assessments'), limit(150));

      const rstQ = isStaff
        ? query(collection(db, 'training_results'), limit(250))
        : query(collection(db, 'training_results'), where('participantUserId', '==', uid), limit(100));

      const intQ = isStaff
        ? query(collection(db, 'practical_internships'), limit(150))
        : query(collection(db, 'practical_internships'), where('participantUserId', '==', uid), limit(100));

      const certQ = isStaff
        ? query(collection(db, 'training_certificates'), limit(200))
        : query(collection(db, 'training_certificates'), where('beneficiaryUserId', '==', uid), limit(100));

      const notifQ = query(collection(db, 'training_notifications'), where('recipientId', '==', uid), limit(100));

      const payQ = isFinance
        ? query(collection(db, 'training_payments'), limit(200))
        : null;

      const [
        pList,
        dList,
        trList,
        regList,
        sesList,
        schList,
        resList,
        attList,
        assList,
        rstList,
        intList,
        certList,
        notifList,
        payList,
      ] = await Promise.all([
        safeFetch<TrainingProgramV2Doc>(pQ),
        safeFetch<TrainingDomainDoc>(dQ),
        safeFetch<TrainerDoc>(trQ),
        safeFetch<TrainingRegistrationDoc>(regQ),
        safeFetch<TrainingSessionDoc>(sesQ),
        safeFetch<TrainingScheduleDoc>(schQ),
        safeFetch<TrainingResourceDoc>(resQ),
        safeFetch<AttendanceRecordDoc>(attQ),
        safeFetch<TrainingAssessmentDoc>(assQ),
        safeFetch<TrainingResultDoc>(rstQ),
        safeFetch<PracticalInternshipDoc>(intQ),
        safeFetch<TrainingCertificateDoc>(certQ),
        safeFetch<TrainingNotificationDoc>(notifQ),
        payQ ? safeFetch<TrainingPaymentDoc>(payQ) : Promise.resolve([]),
      ]);

      setPrograms(pList);
      setDomains(dList);
      setTrainers(trList);
      setRegistrations(regList);
      setSessions(sesList);
      setSchedule(schList);
      setResources(resList);
      setAttendance(attList);
      setAssessments(assList);
      setResults(rstList);
      setInternships(intList);
      setCertificates(certList);
      setNotifications(notifList);
      setPayments(payList);

      // If this user is a linked trainer (non-staff), also pull trainer-scoped records
      const linked = trList.find((t) => t.userId === uid && t.status === 'actif');
      if (linked && !isStaff) {
        const [tRegs, tAtt, tRes, tInts] = await Promise.all([
          safeFetch<TrainingRegistrationDoc>(query(collection(db, 'training_registrations'), where('trainerUserId', '==', uid), limit(150))),
          safeFetch<AttendanceRecordDoc>(query(collection(db, 'attendance_records'), where('trainerUserId', '==', uid), limit(250))),
          safeFetch<TrainingResultDoc>(query(collection(db, 'training_results'), where('trainerUserId', '==', uid), limit(200))),
          safeFetch<PracticalInternshipDoc>(query(collection(db, 'practical_internships'), where('trainerUserId', '==', uid), limit(100))),
        ]);
        const mergeById = <T extends { id?: string }>(a: T[], b: T[]) => {
          const map = new Map<string, T>();
          [...a, ...b].forEach((x) => {
            if (x.id) map.set(x.id, x);
          });
          return Array.from(map.values());
        };
        setRegistrations((prev) => mergeById(prev, tRegs));
        setAttendance((prev) => mergeById(prev, tAtt));
        setResults((prev) => mergeById(prev, tRes));
        setInternships((prev) => mergeById(prev, tInts));
      }
    } finally {
      setLoading(false);
    }
  }, [isFinance, isStaff, role, safeFetch, uid]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const tabs: { key: TrainingTabKey; label: string; show: boolean }[] = [
    { key: 'dashboard', label: 'Tableau de bord', show: isStaff || isFinance },
    { key: 'participant', label: 'Espace participant', show: true },
    { key: 'trainer', label: 'Espace formateur', show: isTrainer || isAdmin },
    { key: 'programs', label: 'Programmes & Domaines', show: true },
    { key: 'trainers', label: 'Formateurs', show: isStaff },
    { key: 'registrations', label: 'Inscriptions', show: true },
    { key: 'sessions', label: 'Sessions & Calendrier', show: true },
    { key: 'resources', label: 'Supports & Présences', show: true },
    { key: 'assessments', label: 'Évaluations & Stages', show: isStaff || isTrainer },
    { key: 'certificates', label: 'Attestations & Vérification', show: true },
    { key: 'finance', label: 'Finance formations', show: isFinance },
    { key: 'reports', label: 'Rapports', show: isStaff || isFinance },
  ];

  const visibleTabs = tabs.filter((t) => t.show);
  const currentTab: TrainingTabKey = visibleTabs.some((t) => t.key === tab)
    ? tab
    : visibleTabs[0]?.key || 'programs';

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Formation et perfectionnement professionnel"
        subtitle="Système pédagogique, administratif et de certification U.E.M. connecté à Cloud Firestore."
      />

      <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
        {visibleTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              currentTab === t.key
                ? 'bg-[#2567E8] text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : (
        <>
          {currentTab === 'dashboard' && (
            <TrainingDashboardTab
              programs={programs}
              trainers={trainers}
              registrations={registrations}
              internships={internships}
              certificates={certificates}
              onNavigateTab={(key) => setTab(key as TrainingTabKey)}
            />
          )}
          {currentTab === 'participant' && (
            <ParticipantSpaceTab
              registrations={registrations}
              schedule={schedule}
              resources={resources}
              attendance={attendance}
              results={results}
              certificates={certificates}
              notifications={notifications}
              onReload={loadAll}
            />
          )}
          {currentTab === 'trainer' && (
            <TrainerSpaceTab
              trainerProfile={myTrainerProfile}
              programs={programs}
              registrations={registrations}
              onReload={loadAll}
            />
          )}
          {currentTab === 'programs' && (
            <TrainingProgramsTab
              programs={programs}
              domains={domains}
              trainers={trainers}
              registrations={registrations}
              onReload={loadAll}
              onOpenEnroll={(prog) => {
                setPreselectedProgram(prog);
                setTab('registrations');
              }}
            />
          )}
          {currentTab === 'trainers' && (
            <TrainersTab trainers={trainers} programs={programs} onReload={loadAll} />
          )}
          {currentTab === 'registrations' && (
            <RegistrationsTab
              programs={programs}
              registrations={registrations}
              preselectedProgram={preselectedProgram}
              onClearPreselected={() => setPreselectedProgram(null)}
              onReload={loadAll}
            />
          )}
          {currentTab === 'sessions' && (
            <SessionsAndScheduleTab
              programs={programs}
              trainers={trainers}
              registrations={registrations}
              sessions={sessions}
              schedule={schedule}
              isTrainer={isTrainer}
              onReload={loadAll}
            />
          )}
          {currentTab === 'resources' && (
            <ResourcesAndAttendanceTab
              programs={programs}
              sessions={sessions}
              registrations={registrations}
              resources={resources}
              attendance={attendance}
              isTrainer={isTrainer}
              onReload={loadAll}
            />
          )}
          {currentTab === 'assessments' && (
            <AssessmentsAndInternshipsTab
              programs={programs}
              registrations={registrations}
              assessments={assessments}
              results={results}
              internships={internships}
              isTrainer={isTrainer}
              onReload={loadAll}
            />
          )}
          {currentTab === 'certificates' && (
            <CertificatesAndVerifyTab
              programs={programs}
              registrations={registrations}
              results={results}
              certificates={certificates}
              onReload={loadAll}
            />
          )}
          {currentTab === 'finance' && (
            <TrainingFinanceTab
              programs={programs}
              registrations={registrations}
              payments={payments}
              onReload={loadAll}
            />
          )}
          {currentTab === 'reports' && (
            <TrainingReportsTab
              programs={programs}
              trainers={trainers}
              registrations={registrations}
              attendance={attendance}
              results={results}
              certificates={certificates}
            />
          )}
        </>
      )}
    </div>
  );
};
