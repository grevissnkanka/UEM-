import React, { useMemo, useState } from 'react';
import { doc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { Plus, Search, Upload } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { logAudit } from '../../lib/audit';
import { sendTrainingNotification } from '../../lib/notifications';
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
  generateTrainingCode,
  isTrainingAdminRole,
  TRAINING_STATUS_LABELS,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingRegistrationStatus,
} from '../../types/training';
import type { ProfessionalDoc } from '../../types/uem';
import { TrainingStatusBadge, uploadTrainingFile } from './trainingHelpers';

interface RegistrationsTabProps {
  programs: TrainingProgramV2Doc[];
  registrations: TrainingRegistrationDoc[];
  preselectedProgram: TrainingProgramV2Doc | null;
  onClearPreselected: () => void;
  onReload: () => Promise<void>;
}

const REGISTRATION_STATUSES: TrainingRegistrationStatus[] = [
  'nouvelle_inscription',
  'en_attente_validation',
  'dossier_incomplet',
  'accepte',
  'refuse',
  'liste_attente',
  'inscrit_definitivement',
  'desistement',
];

export const RegistrationsTab: React.FC<RegistrationsTabProps> = ({
  programs,
  registrations,
  preselectedProgram,
  onClearPreselected,
  onReload,
}) => {
  const { firebaseUser, profile, privateInfo } = useAuth();
  const canManage = isTrainingAdminRole(profile?.role);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(Boolean(preselectedProgram));
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    programId: preselectedProgram?.id || '',
    fullName: profile?.displayName || '',
    photoUrl: profile?.photoURL || '',
    phone: privateInfo?.phone || '',
    email: privateInfo?.email || firebaseUser?.email || '',
    profession: profile?.jobTitle || '',
    specialty: '',
    educationLevel: '',
    diplomas: '',
    experiences: '',
    motivation: '',
    documentsRef: '',
  });

  // Sync preselected program from Programs tab
  React.useEffect(() => {
    if (preselectedProgram?.id) {
      void openEnrollModal(preselectedProgram.id);
      onClearPreselected();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedProgram?.id]);

  const openEnrollModal = async (programId = '') => {
    setErrorMsg(null);
    setUploadMsg(null);
    let proData: Partial<ProfessionalDoc> = {};
    if (firebaseUser) {
      try {
        const snap = await getDocs(
          query(collectionRefProfessionals(), where('ownerId', '==', firebaseUser.uid), limit(1))
        );
        if (!snap.empty) proData = snap.docs[0].data() as ProfessionalDoc;
      } catch {
        // Auto-fill is best-effort
      }
    }
    setForm({
      programId: programId || programs.find((p) => p.status === 'publie' || p.status === 'programme')?.id || '',
      fullName: proData.fullName || profile?.displayName || '',
      photoUrl: proData.photoDataUrl || profile?.photoURL || '',
      phone: proData.phone || privateInfo?.phone || '',
      email: proData.email || privateInfo?.email || firebaseUser?.email || '',
      profession: proData.professionType || profile?.jobTitle || '',
      specialty: proData.specialty || '',
      educationLevel: proData.academicBackground || '',
      diplomas: proData.diplomas || '',
      experiences: proData.experiences || '',
      motivation: '',
      documentsRef: proData.documentsRef || '',
    });
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return registrations.filter((r) => {
      if (filterStatus && r.status !== filterStatus) return false;
      if (!q) return true;
      return [r.code, r.fullName, r.programTitle, r.profession, r.specialty]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [registrations, search, filterStatus]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'photoUrl' | 'documentsRef') => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setUploadMsg(null);
    const res = await uploadTrainingFile(file, 'training_registrations', firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) {
      setForm((prev) => ({ ...prev, [field]: res.url! }));
      setUploadMsg(`Fichier téléversé : ${file.name}`);
    } else if (res.error) {
      setUploadMsg(res.error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setErrorMsg(null);
    setNotice(null);
    const program = programs.find((p) => p.id === form.programId);
    if (!program || !program.id) {
      setErrorMsg('Veuillez sélectionner une formation valide.');
      return;
    }

    // Duplicate registration check
    const dup = registrations.some(
      (r) => r.programId === program.id && r.userId === firebaseUser.uid && r.status !== 'desistement'
    );
    if (dup) {
      setErrorMsg('Vous êtes déjà inscrit(e) à cette formation.');
      return;
    }

    const id = newDocId('treg');
    const code = generateTrainingCode('INS');
    try {
      await setDoc(doc(db, 'training_registrations', id), {
        code,
        programId: program.id,
        programTitle: program.title.slice(0, 160),
        trainerUserId: program.trainerUserId || '',
        userId: firebaseUser.uid,
        fullName: form.fullName.trim().slice(0, 120),
        photoUrl: form.photoUrl.trim().slice(0, 500),
        phone: form.phone.trim().slice(0, 40),
        email: form.email.trim().slice(0, 160),
        profession: form.profession.trim().slice(0, 100),
        specialty: form.specialty.trim().slice(0, 120),
        educationLevel: form.educationLevel.trim().slice(0, 200),
        diplomas: form.diplomas.trim().slice(0, 1000),
        experiences: form.experiences.trim().slice(0, 1500),
        motivation: form.motivation.trim().slice(0, 1500),
        documentsRef: form.documentsRef.trim().slice(0, 600),
        status: 'nouvelle_inscription',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await sendTrainingNotification({
        recipientId: firebaseUser.uid,
        senderId: firebaseUser.uid,
        programId: program.id,
        eventType: 'confirmation_inscription',
        title: `Inscription reçue (${code})`,
        body: `Votre demande d'inscription à « ${program.title} » a bien été enregistrée.`,
      });
      setModalOpen(false);
      setNotice(`Inscription enregistrée avec la référence ${code}.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `training_registrations/${id}`);
    }
  };

  const updateStatus = async (r: TrainingRegistrationDoc, status: TrainingRegistrationStatus) => {
    if (!r.id || !firebaseUser || !profile) return;
    try {
      await updateDoc(doc(db, 'training_registrations', r.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      if (canManage) {
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'DECISION_INSCRIPTION_FORMATION',
          targetCollection: 'training_registrations',
          targetId: r.id,
          summary: `${r.code} → ${TRAINING_STATUS_LABELS[status]}`,
        });
        await sendTrainingNotification({
          recipientId: r.userId,
          senderId: firebaseUser.uid,
          programId: r.programId,
          eventType: 'decision_dossier',
          title: `Mise à jour inscription : ${TRAINING_STATUS_LABELS[status]}`,
          body: `Votre dossier (${r.code}) pour « ${r.programTitle} » est passé au statut : ${TRAINING_STATUS_LABELS[status]}.`,
        });
      }
      setNotice(`Statut mis à jour : ${TRAINING_STATUS_LABELS[status]}.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `training_registrations/${r.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une inscription..."
              className={`${inputClass} w-60 pl-9`}
            />
          </div>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`${inputClass} w-52`} aria-label="Filtrer par statut">
            <option value="">Tous les statuts</option>
            {REGISTRATION_STATUSES.map((s) => (
              <option key={s} value={s}>{TRAINING_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>

        <button type="button" onClick={() => void openEnrollModal()} className={greenBtnClass}>
          <Plus className="h-4 w-4" />
          <span>S&apos;inscrire à une formation</span>
        </button>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucune inscription trouvée"
          description="Les inscriptions des professionnels de santé et étudiants apparaîtront ici."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Référence</th>
                <th className="px-4 py-3">Participant</th>
                <th className="px-4 py-3">Formation</th>
                <th className="px-4 py-3">Profession / Spécialité</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.code}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{r.fullName}</p>
                    <p className="text-[11px] text-slate-500">{[r.phone, r.email].filter(Boolean).join(' · ')}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-800">{r.programTitle}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {[r.profession, r.specialty].filter(Boolean).join(' · ') || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                    {formatTimestamp(r.createdAt)}
                  </td>
                  <td className="px-4 py-3"><TrainingStatusBadge status={r.status} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {canManage ? (
                      <select
                        value={r.status}
                        onChange={(e) => void updateStatus(r, e.target.value as TrainingRegistrationStatus)}
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Décision inscription"
                      >
                        {REGISTRATION_STATUSES.map((s) => (
                          <option key={s} value={s}>{TRAINING_STATUS_LABELS[s]}</option>
                        ))}
                      </select>
                    ) : r.userId === firebaseUser?.uid && r.status !== 'desistement' ? (
                      <button
                        type="button"
                        onClick={() => void updateStatus(r, 'desistement')}
                        className="text-xs font-medium text-[#B42318] hover:underline"
                      >
                        Se désister
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog open={modalOpen} title="Inscription à une formation U.E.M." onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <p className="border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
              {errorMsg}
            </p>
          )}
          <Field label="Formation souhaitée" required>
            <select required value={form.programId} onChange={(e) => setForm({ ...form, programId: e.target.value })} className={inputClass}>
              <option value="">— Sélectionner une formation —</option>
              {programs.filter((p) => p.status === 'publie' || p.status === 'programme' || canManage).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.code}) — {p.startDate}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom et prénom" required>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Téléphone">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Adresse e-mail">
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Profession">
              <input value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Spécialité">
              <input value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Niveau de formation">
              <input value={form.educationLevel} onChange={(e) => setForm({ ...form, educationLevel: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="grid gap-3 border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Envoi...' : "Photo d'identité"}</span>
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void handleUpload(e, 'photoUrl')} />
              </label>
              <input value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} placeholder="ou lien HTTPS" className={`${inputClass} mt-2`} />
            </div>
            <div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Envoi...' : 'Justificatif PDF/Image'}</span>
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" className="sr-only" onChange={(e) => void handleUpload(e, 'documentsRef')} />
              </label>
              <input value={form.documentsRef} onChange={(e) => setForm({ ...form, documentsRef: e.target.value })} placeholder="ou référence/lien" className={`${inputClass} mt-2`} />
            </div>
            {uploadMsg && <p className="col-span-2 text-xs text-slate-600">{uploadMsg}</p>}
          </div>
          <Field label="Diplômes">
            <textarea rows={2} value={form.diplomas} onChange={(e) => setForm({ ...form, diplomas: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Expériences">
            <textarea rows={2} value={form.experiences} onChange={(e) => setForm({ ...form, experiences: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Motivation">
            <textarea rows={2} value={form.motivation} onChange={(e) => setForm({ ...form, motivation: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Soumettre l&apos;inscription</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

// Local helper to keep imports tidy
import { collection } from 'firebase/firestore';
function collectionRefProfessionals() {
  return collection(db, 'professionals');
}
