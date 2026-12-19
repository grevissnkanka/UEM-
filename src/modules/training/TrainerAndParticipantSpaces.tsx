import React, { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlertTriangle, Bell, ExternalLink, Printer } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, OperationType } from '../../lib/firebase';
import { sendTrainingNotification } from '../../lib/notifications';
import { useAuth } from '../../contexts/AuthContext';
import {
  EmptyState,
  Field,
  inputClass,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/DataPrimitives';
import {
  isSafeHttpUrl,
  TRAINING_STATUS_LABELS,
  type AttendanceRecordDoc,
  type TrainerDoc,
  type TrainingCertificateDoc,
  type TrainingNotificationDoc,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingResourceDoc,
  type TrainingResultDoc,
  type TrainingScheduleDoc,
} from '../../types/training';
import { printCertificatePdf } from './CertificatesAndVerifyTab';
import { TrainingStatusBadge } from './trainingHelpers';

interface ParticipantSpaceProps {
  registrations: TrainingRegistrationDoc[];
  schedule: TrainingScheduleDoc[];
  resources: TrainingResourceDoc[];
  attendance: AttendanceRecordDoc[];
  results: TrainingResultDoc[];
  certificates: TrainingCertificateDoc[];
  notifications: TrainingNotificationDoc[];
  onReload: () => Promise<void>;
}

export const ParticipantSpaceTab: React.FC<ParticipantSpaceProps> = ({
  registrations,
  schedule,
  resources,
  attendance,
  results,
  certificates,
  notifications,
  onReload,
}) => {
  const { firebaseUser } = useAuth();
  const uid = firebaseUser?.uid || '';

  const myRegs = registrations.filter((r) => r.userId === uid);
  const myProgramIds = new Set(myRegs.map((r) => r.programId));
  const mySchedule = schedule.filter((s) => !s.programId || myProgramIds.has(s.programId));
  const myResources = resources.filter((r) => r.visibleToParticipants && myProgramIds.has(r.programId));
  const myAttendance = attendance.filter((a) => a.participantUserId === uid);
  const myResults = results.filter((r) => r.participantUserId === uid && r.published);
  const myCerts = certificates.filter((c) => c.beneficiaryUserId === uid);
  const myNotifs = notifications.filter((n) => n.recipientId === uid);

  const attRate =
    myAttendance.length > 0
      ? Math.round(
          (myAttendance.filter((a) => a.status === 'present' || a.status === 'retard').length /
            myAttendance.length) *
            100
        )
      : 0;

  const markRead = async (n: TrainingNotificationDoc) => {
    if (!n.id || n.read) return;
    try {
      await updateDoc(doc(db, 'training_notifications', n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `training_notifications/${n.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Mes inscriptions</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#2567E8]">{myRegs.length}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Mon taux de présence</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#088A26]">{attRate}%</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Résultats publiés</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{myResults.length}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Mes attestations</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#088A26]">{myCerts.length}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="border border-slate-200 bg-white p-5">
          <h4 className="font-display text-sm font-semibold text-slate-900">Mes formations &amp; dossiers</h4>
          {myRegs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Vous n&apos;êtes inscrit(e) à aucune formation pour le moment.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {myRegs.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{r.programTitle}</p>
                    <p className="font-mono text-[11px] text-slate-500">{r.code}</p>
                  </div>
                  <TrainingStatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border border-slate-200 bg-white p-5">
          <h4 className="font-display text-sm font-semibold text-slate-900">Mes supports disponibles</h4>
          {myResources.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Aucun support publié pour vos formations.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {myResources.map((res) => (
                <li key={res.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{res.title}</p>
                    <p className="text-[11px] text-slate-500">{res.programTitle}</p>
                  </div>
                  {isSafeHttpUrl(res.fileUrl) ? (
                    <a href={res.fileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#2567E8] hover:underline">
                      <span>Ouvrir</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border border-slate-200 bg-white p-5">
          <h4 className="font-display text-sm font-semibold text-slate-900">Mes résultats publiés</h4>
          {myResults.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Aucun résultat publié pour le moment.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {myResults.map((res) => (
                <li key={res.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{res.assessmentTitle}</p>
                    <p className="text-[11px] text-slate-500">{res.programTitle}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-bold text-slate-900">{res.score}/{res.maxScore}</p>
                    <TrainingStatusBadge status={res.outcome || 'en_attente'} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border border-slate-200 bg-white p-5">
          <h4 className="font-display text-sm font-semibold text-slate-900">Mes attestations</h4>
          {myCerts.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">Aucune attestation délivrée pour le moment.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs">
              {myCerts.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">{TRAINING_STATUS_LABELS[c.certificateType]}</p>
                    <p className="font-mono text-[11px] text-slate-500">{c.certificateNumber} · {c.programTitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void printCertificatePdf(c)}
                    className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#088A26]" />
                    <span>PDF</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="border border-slate-200 bg-white p-5">
        <h4 className="font-display text-sm font-semibold text-slate-900">Mon calendrier</h4>
        {mySchedule.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Aucune séance planifiée pour vos formations.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {mySchedule.slice(0, 10).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium text-slate-900">{s.title}</span>
                <span className="font-mono text-slate-500">{s.startDateTime.replace('T', ' ')} · {s.locationOrLink || '—'}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#2567E8]" />
          <h4 className="font-display text-sm font-semibold text-slate-900">Mes notifications de formation</h4>
        </div>
        {myNotifs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Aucune notification pour le moment.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {myNotifs.map((n) => (
              <li key={n.id} className={`flex items-start justify-between gap-3 py-2.5 ${n.read ? 'opacity-65' : ''}`}>
                <div>
                  <p className="font-semibold text-slate-900">{n.title}</p>
                  <p className="text-slate-600">{n.body}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{formatTimestamp(n.createdAt)}</p>
                </div>
                {!n.read && (
                  <button type="button" onClick={() => void markRead(n)} className="shrink-0 text-[11px] font-semibold text-[#2567E8] hover:underline">
                    Marquer lu
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

interface TrainerSpaceProps {
  trainerProfile: TrainerDoc | null;
  programs: TrainingProgramV2Doc[];
  registrations: TrainingRegistrationDoc[];
  onReload: () => Promise<void>;
}

export const TrainerSpaceTab: React.FC<TrainerSpaceProps> = ({
  trainerProfile,
  programs,
  registrations,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueText, setIssueText] = useState('');
  const [issueProgramId, setIssueProgramId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  if (!trainerProfile) {
    return (
      <EmptyState
        title="Aucun profil formateur lié à votre compte"
        description="La direction pédagogique peut associer votre identifiant utilisateur à votre fiche formateur dans l'onglet Formateurs."
      />
    );
  }

  const assignedPrograms = programs.filter(
    (p) => p.trainerId === trainerProfile.id || p.trainerUserId === firebaseUser?.uid
  );

  const reportIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !issueText.trim()) return;
    const prog = assignedPrograms.find((p) => p.id === issueProgramId);
    // Notify the program creator / pedagogical lead
    const targetRecipient = prog?.createdBy || firebaseUser.uid;
    await sendTrainingNotification({
      recipientId: targetRecipient,
      senderId: firebaseUser.uid,
      programId: prog?.id,
      eventType: 'difficulte_pedagogique',
      title: `Signalement pédagogique — ${prog?.title || 'Formation'}`,
      body: `De ${profile.displayName} : ${issueText.trim()}`,
    });
    setIssueOpen(false);
    setIssueText('');
    setNotice('Signalement transmis au responsable pédagogique.');
    await onReload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white p-5">
        <div>
          <p className="font-mono text-xs text-slate-500">{trainerProfile.code}</p>
          <h3 className="font-display text-base font-bold text-slate-900">
            Espace formateur — {trainerProfile.fullName}
          </h3>
          <p className="text-xs text-slate-600">
            {trainerProfile.profession} · {trainerProfile.specialty}
          </p>
        </div>
        <button type="button" onClick={() => setIssueOpen(true)} className={secondaryBtnClass}>
          <AlertTriangle className="h-4 w-4 text-[#B42318]" />
          <span>Signaler une difficulté</span>
        </button>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {assignedPrograms.length === 0 ? (
        <EmptyState
          title="Aucun programme attribué"
          description="Vos formations apparaîtront ici dès que la direction pédagogique vous les aura affectées."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assignedPrograms.map((p) => {
            const count = registrations.filter(
              (r) => r.programId === p.id && r.status !== 'refuse' && r.status !== 'desistement'
            ).length;
            return (
              <div key={p.id} className="border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] text-slate-500">{p.code}</p>
                    <h4 className="font-display text-sm font-semibold text-slate-900">{p.title}</h4>
                  </div>
                  <TrainingStatusBadge status={p.status} />
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  {p.startDate} · {p.location} · <strong>{count}</strong> participant(s)
                </p>
                <p className="mt-2 text-[11px] text-slate-500">
                  Utilisez les onglets « Sessions &amp; Calendrier », « Supports &amp; Présences » et « Évaluations &amp; Stages » pour gérer vos séances.
                </p>
              </div>
            );
          })}
        </div>
      )}

      <ModalDialog open={issueOpen} title="Signaler une difficulté pédagogique" onClose={() => setIssueOpen(false)}>
        <form onSubmit={reportIssue} className="space-y-4">
          <Field label="Programme concerné">
            <select value={issueProgramId} onChange={(e) => setIssueProgramId(e.target.value)} className={inputClass}>
              <option value="">— Général —</option>
              {assignedPrograms.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </Field>
          <Field label="Description de la difficulté" required>
            <textarea required rows={3} value={issueText} onChange={(e) => setIssueText(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setIssueOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Envoyer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
