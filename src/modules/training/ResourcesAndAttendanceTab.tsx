import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { BookOpen, CheckSquare, ExternalLink, Plus, Printer, Trash2, Upload } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { sendTrainingNotification } from '../../lib/notifications';
import { escapeHtml, printOfficialDocument } from '../../lib/printUtils';
import { useAuth } from '../../contexts/AuthContext';
import {
  EmptyState,
  Field,
  greenBtnClass,
  inputClass,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/DataPrimitives';
import {
  isSafeHttpUrl,
  isTrainingAdminRole,
  TRAINING_STATUS_LABELS,
  type AttendanceRecordDoc,
  type AttendanceStatus,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingResourceDoc,
  type TrainingResourceType,
  type TrainingSessionDoc,
} from '../../types/training';
import { TrainingStatusBadge, uploadTrainingFile } from './trainingHelpers';

interface ResourcesAndAttendanceTabProps {
  programs: TrainingProgramV2Doc[];
  sessions: TrainingSessionDoc[];
  registrations: TrainingRegistrationDoc[];
  resources: TrainingResourceDoc[];
  attendance: AttendanceRecordDoc[];
  isTrainer: boolean;
  onReload: () => Promise<void>;
}

const RESOURCE_TYPES: TrainingResourceType[] = [
  'pdf',
  'support_cours',
  'presentation',
  'image',
  'video',
  'exercice',
  'travaux_pratiques',
  'document_complementaire',
];

export const ResourcesAndAttendanceTab: React.FC<ResourcesAndAttendanceTabProps> = ({
  programs,
  sessions,
  registrations,
  resources,
  attendance,
  isTrainer,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isTrainingAdminRole(profile?.role) || isTrainer;
  const [subTab, setSubTab] = useState<'resources' | 'attendance'>('resources');
  const [notice, setNotice] = useState<string | null>(null);

  // Resource modal
  const [resOpen, setResOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [resForm, setResForm] = useState({
    programId: '',
    title: '',
    resourceType: 'pdf' as TrainingResourceType,
    fileUrl: '',
    fileName: '',
    description: '',
    visibleToParticipants: true,
  });

  // Attendance modal
  const [attOpen, setAttOpen] = useState(false);
  const [attProgramId, setAttProgramId] = useState('');
  const [attForm, setAttForm] = useState({
    programId: '',
    sessionId: '',
    sessionLabel: '',
    attendanceDate: new Date().toISOString().slice(0, 10),
    participantUserId: '',
    status: 'present' as AttendanceStatus,
    note: '',
  });

  const attendanceRates = useMemo(() => {
    const map: Record<string, { name: string; total: number; presentCount: number }> = {};
    attendance.forEach((a) => {
      if (attProgramId && a.programId !== attProgramId) return;
      const key = `${a.programId}_${a.participantUserId}`;
      if (!map[key]) map[key] = { name: a.participantName, total: 0, presentCount: 0 };
      map[key].total += 1;
      if (a.status === 'present' || a.status === 'retard') map[key].presentCount += 1;
    });
    return map;
  }, [attendance, attProgramId]);

  const filteredAttendance = useMemo(
    () => attendance.filter((a) => !attProgramId || a.programId === attProgramId),
    [attendance, attProgramId]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setUploadMsg(null);
    const res = await uploadTrainingFile(file, 'training_resources', firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) {
      setResForm((prev) => ({
        ...prev,
        title: prev.title || file.name.replace(/\.[^.]+$/, ''),
        fileUrl: res.url!,
        fileName: file.name,
      }));
      setUploadMsg(`Fichier téléversé : ${file.name}`);
    } else if (res.error) {
      setUploadMsg(res.error);
    }
  };

  const saveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const prog = programs.find((p) => p.id === resForm.programId);
    if (!prog?.id) return;
    try {
      await setDoc(doc(db, 'training_resources', newDocId('tres')), {
        programId: prog.id,
        programTitle: prog.title.slice(0, 160),
        trainerUserId: prog.trainerUserId || firebaseUser.uid,
        title: resForm.title.trim().slice(0, 160),
        resourceType: resForm.resourceType,
        fileUrl: resForm.fileUrl.trim().slice(0, 600),
        fileName: resForm.fileName.trim().slice(0, 160),
        description: resForm.description.trim().slice(0, 1000),
        visibleToParticipants: resForm.visibleToParticipants,
        uploadedBy: firebaseUser.uid,
        uploadedByName: profile.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setResOpen(false);
      setNotice('Support pédagogique publié.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'training_resources');
    }
  };

  const deleteResource = async (id?: string) => {
    if (!id || !canManage) return;
    try {
      await deleteDoc(doc(db, 'training_resources', id));
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `training_resources/${id}`);
    }
  };

  const saveAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const prog = programs.find((p) => p.id === attForm.programId);
    const reg = registrations.find(
      (r) => r.programId === attForm.programId && r.userId === attForm.participantUserId
    );
    if (!prog?.id || !reg) return;
    try {
      await setDoc(doc(db, 'attendance_records', newDocId('att')), {
        programId: prog.id,
        programTitle: prog.title.slice(0, 160),
        sessionId: attForm.sessionId,
        sessionLabel: (attForm.sessionLabel || `Séance du ${attForm.attendanceDate}`).slice(0, 140),
        attendanceDate: attForm.attendanceDate.slice(0, 30),
        participantUserId: reg.userId,
        participantName: reg.fullName.slice(0, 120),
        trainerUserId: prog.trainerUserId || firebaseUser.uid,
        recordedBy: firebaseUser.uid,
        recordedByName: profile.displayName.slice(0, 120),
        note: attForm.note.trim().slice(0, 400),
        status: attForm.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (attForm.status === 'absent') {
        void sendTrainingNotification({
          recipientId: reg.userId,
          senderId: firebaseUser.uid,
          programId: prog.id,
          eventType: 'absence_enregistree',
          title: `Absence enregistrée — ${prog.title}`,
          body: `Votre absence a été pointée pour la séance du ${attForm.attendanceDate}. Contactez le responsable pédagogique si nécessaire.`,
        });
      }
      setAttOpen(false);
      setNotice('Présence enregistrée.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'attendance_records');
    }
  };

  const printAttendanceSheet = () => {
    const prog = programs.find((p) => p.id === attProgramId);
    const rowsHtml = filteredAttendance
      .map(
        (a) =>
          `<tr>
            <td class="cell-v">${escapeHtml(a.attendanceDate)}</td>
            <td class="cell-v">${escapeHtml(a.sessionLabel)}</td>
            <td class="cell-v">${escapeHtml(a.participantName)}</td>
            <td class="cell-v">${escapeHtml(TRAINING_STATUS_LABELS[a.status] || a.status)}</td>
            <td class="cell-v">${escapeHtml(a.recordedByName)}</td>
          </tr>`
      )
      .join('');
    const html = `
      <h1>Feuille de présence — Formation U.E.M.</h1>
      <p class="sub">${escapeHtml(prog ? `${prog.title} (${prog.code})` : 'Toutes les formations')}</p>
      <table class="grid">
        <tr>
          <th class="cell-k">Date</th>
          <th class="cell-k">Séance</th>
          <th class="cell-k">Participant</th>
          <th class="cell-k">Statut</th>
          <th class="cell-k">Pointé par</th>
        </tr>
        ${rowsHtml}
      </table>
      <div class="sig">
        <div>Formateur / Pointeur</div>
        <div>Direction pédagogique U.E.M.</div>
      </div>
    `;
    printOfficialDocument('Feuille de presence UEM', html);
  };

  const attParticipants = useMemo(
    () => registrations.filter((r) => r.programId === attForm.programId && r.status !== 'refuse' && r.status !== 'desistement'),
    [registrations, attForm.programId]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('resources')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold ${
              subTab === 'resources' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Supports pédagogiques ({resources.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold ${
              subTab === 'attendance' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>Suivi des présences ({attendance.length})</span>
          </button>
        </div>

        {subTab === 'resources' && canManage && (
          <button
            type="button"
            onClick={() => {
              setUploadMsg(null);
              setResForm({
                programId: programs[0]?.id || '',
                title: '',
                resourceType: 'pdf',
                fileUrl: '',
                fileName: '',
                description: '',
                visibleToParticipants: true,
              });
              setResOpen(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            <span>Publier un support</span>
          </button>
        )}

        {subTab === 'attendance' && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={printAttendanceSheet} className={secondaryBtnClass}>
              <Printer className="h-4 w-4" />
              <span>Imprimer feuille</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  const pId = attProgramId || programs[0]?.id || '';
                  setAttForm({
                    programId: pId,
                    sessionId: '',
                    sessionLabel: '',
                    attendanceDate: new Date().toISOString().slice(0, 10),
                    participantUserId: '',
                    status: 'present',
                    note: '',
                  });
                  setAttOpen(true);
                }}
                className={greenBtnClass}
              >
                <Plus className="h-4 w-4" />
                <span>Pointer une présence</span>
              </button>
            )}
          </div>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'resources' ? (
        resources.length === 0 ? (
          <EmptyState
            title="Aucun support pédagogique publié"
            description="Publiez vos documents PDF, présentations, exercices, images ou vidéos via Firebase Storage."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {resources.map((res) => (
              <article key={res.id} className="border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-[#2567E8]">
                      {TRAINING_STATUS_LABELS[res.resourceType] || res.resourceType} · {res.programTitle}
                    </p>
                    <h4 className="mt-1 font-display text-sm font-semibold text-slate-900">{res.title}</h4>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void deleteResource(res.id)}
                      aria-label="Supprimer le support"
                      className="p-1 text-slate-400 hover:text-[#B42318]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {res.description && <p className="mt-1.5 text-xs text-slate-600">{res.description}</p>}
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                  <span className="text-slate-500">Par {res.uploadedByName}</span>
                  {isSafeHttpUrl(res.fileUrl) ? (
                    <a
                      href={res.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#088A26] hover:underline"
                    >
                      <span>Ouvrir / Télécharger</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="font-mono text-slate-500">{res.fileUrl || '—'}</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={attProgramId} onChange={(e) => setAttProgramId(e.target.value)} className={`${inputClass} w-72`} aria-label="Filtrer par programme">
              <option value="">Toutes les formations</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </div>

          {Object.keys(attendanceRates).length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(attendanceRates).map(([k, info]) => {
                const rate = info.total > 0 ? Math.round((info.presentCount / info.total) * 100) : 0;
                return (
                  <div key={k} className="border border-slate-200 bg-white p-3">
                    <p className="truncate text-xs font-medium text-slate-700">{info.name}</p>
                    <p className={`mt-1 font-mono text-lg font-bold tabular-nums ${rate >= 75 ? 'text-[#088A26]' : 'text-[#B42318]'}`}>
                      {rate}%
                    </p>
                    <p className="text-[11px] text-slate-500">{info.presentCount}/{info.total} séance(s) suivie(s)</p>
                  </div>
                );
              })}
            </div>
          )}

          {filteredAttendance.length === 0 ? (
            <EmptyState title="Aucun pointage enregistré" description="Commencez à enregistrer les présences par séance." />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Formation / Séance</th>
                    <th className="px-4 py-3">Participant</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3">Pointé par</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredAttendance.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{a.attendanceDate}</td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-900">{a.programTitle}</p>
                        <p className="text-slate-500">{a.sessionLabel}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">{a.participantName}</td>
                      <td className="px-4 py-3"><TrainingStatusBadge status={a.status} /></td>
                      <td className="px-4 py-3 text-xs text-slate-500">{a.recordedByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ModalDialog open={resOpen} title="Publier un support pédagogique" onClose={() => setResOpen(false)}>
        <form onSubmit={saveResource} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Programme" required>
              <select required value={resForm.programId} onChange={(e) => setResForm({ ...resForm, programId: e.target.value })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Type de support" required>
              <select value={resForm.resourceType} onChange={(e) => setResForm({ ...resForm, resourceType: e.target.value as TrainingResourceType })} className={inputClass}>
                {RESOURCE_TYPES.map((t) => (
                  <option key={t} value={t}>{TRAINING_STATUS_LABELS[t]}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Titre du support" required>
            <input required value={resForm.title} onChange={(e) => setResForm({ ...resForm, title: e.target.value })} className={inputClass} />
          </Field>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Téléversement...' : 'Téléverser vers Firebase Storage'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.mp4,.webm" className="sr-only" onChange={(e) => void handleFileUpload(e)} />
            </label>
            <p className="mt-1 text-[11px] text-slate-500">Maximum 10 Mo.</p>
            {uploadMsg && <p className="mt-1 text-xs text-slate-700">{uploadMsg}</p>}
          </div>
          <Field label="Lien sécurisé / référence" required>
            <input required value={resForm.fileUrl} onChange={(e) => setResForm({ ...resForm, fileUrl: e.target.value })} placeholder="https://..." className={inputClass} />
          </Field>
          <Field label="Description">
            <textarea rows={2} value={resForm.description} onChange={(e) => setResForm({ ...resForm, description: e.target.value })} className={inputClass} />
          </Field>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={resForm.visibleToParticipants} onChange={(e) => setResForm({ ...resForm, visibleToParticipants: e.target.checked })} className="h-4 w-4 accent-[#088A26]" />
            <span>Visible et téléchargeable par les participants inscrits</span>
          </label>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setResOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Publier</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={attOpen} title="Pointer une présence" onClose={() => setAttOpen(false)}>
        <form onSubmit={saveAttendance} className="space-y-4">
          <Field label="Formation" required>
            <select required value={attForm.programId} onChange={(e) => setAttForm({ ...attForm, programId: e.target.value, participantUserId: '' })} className={inputClass}>
              <option value="">— Sélectionner —</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Session (optionnel)">
              <select value={attForm.sessionId} onChange={(e) => setAttForm({ ...attForm, sessionId: e.target.value })} className={inputClass}>
                <option value="">— Séance libre —</option>
                {sessions.filter((s) => s.programId === attForm.programId).map((s) => (
                  <option key={s.id} value={s.id}>{s.code} ({s.startDate})</option>
                ))}
              </select>
            </Field>
            <Field label="Date" required>
              <input type="date" required value={attForm.attendanceDate} onChange={(e) => setAttForm({ ...attForm, attendanceDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Libellé de la séance">
            <input value={attForm.sessionLabel} onChange={(e) => setAttForm({ ...attForm, sessionLabel: e.target.value })} placeholder="Ex. Module 1 — Gestes d'urgence" className={inputClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Participant" required>
              <select required value={attForm.participantUserId} onChange={(e) => setAttForm({ ...attForm, participantUserId: e.target.value })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {attParticipants.map((r) => (
                  <option key={r.id} value={r.userId}>{r.fullName} ({r.code})</option>
                ))}
              </select>
            </Field>
            <Field label="Statut de présence" required>
              <select value={attForm.status} onChange={(e) => setAttForm({ ...attForm, status: e.target.value as AttendanceStatus })} className={inputClass}>
                <option value="present">Présent</option>
                <option value="absent">Absent</option>
                <option value="retard">Retard</option>
                <option value="absence_justifiee">Absence justifiée</option>
              </select>
            </Field>
          </div>
          <Field label="Observation">
            <input value={attForm.note} onChange={(e) => setAttForm({ ...attForm, note: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setAttOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
