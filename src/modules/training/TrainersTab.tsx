import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Eye, Link2, Pencil, Plus, Search, Upload } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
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
  isSafeMediaSrc,
  isTrainingAdminRole,
  type TrainerDoc,
  type TrainingProgramV2Doc,
} from '../../types/training';
import { TrainingStatusBadge, uploadTrainingFile } from './trainingHelpers';

interface TrainersTabProps {
  trainers: TrainerDoc[];
  programs: TrainingProgramV2Doc[];
  onReload: () => Promise<void>;
}

export const TrainersTab: React.FC<TrainersTabProps> = ({ trainers, programs, onReload }) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isTrainingAdminRole(profile?.role);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState<TrainerDoc | null>(null);
  const [assigning, setAssigning] = useState<TrainerDoc | null>(null);
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<TrainerDoc | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    userId: '',
    photoUrl: '',
    phone: '',
    email: '',
    address: '',
    profession: '',
    specialty: '',
    diplomas: '',
    qualifications: '',
    experiences: '',
    domains: '',
    documentsRef: '',
    availability: '',
    status: 'actif' as TrainerDoc['status'],
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trainers.filter((t) => {
      if (filterStatus && t.status !== filterStatus) return false;
      if (!q) return true;
      return [t.code, t.fullName, t.profession, t.specialty, t.domains, t.email]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [trainers, search, filterStatus]);

  const openCreate = () => {
    setEditing(null);
    setUploadMsg(null);
    setForm({
      fullName: '',
      userId: '',
      photoUrl: '',
      phone: '',
      email: '',
      address: '',
      profession: '',
      specialty: '',
      diplomas: '',
      qualifications: '',
      experiences: '',
      domains: '',
      documentsRef: '',
      availability: 'Disponible',
      status: 'actif',
    });
    setModalOpen(true);
  };

  const openEdit = (t: TrainerDoc) => {
    setEditing(t);
    setUploadMsg(null);
    setForm({
      fullName: t.fullName,
      userId: t.userId || '',
      photoUrl: t.photoUrl || '',
      phone: t.phone || '',
      email: t.email || '',
      address: t.address || '',
      profession: t.profession,
      specialty: t.specialty,
      diplomas: t.diplomas || '',
      qualifications: t.qualifications || '',
      experiences: t.experiences || '',
      domains: t.domains || '',
      documentsRef: t.documentsRef || '',
      availability: t.availability || '',
      status: t.status,
    });
    setModalOpen(true);
  };

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'photoUrl' | 'documentsRef'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setUploadMsg(null);
    const res = await uploadTrainingFile(file, 'trainers', firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) {
      setForm((prev) => ({ ...prev, [target]: res.url! }));
      setUploadMsg(`Fichier téléversé : ${file.name}`);
    } else if (res.error) {
      setUploadMsg(res.error);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const payload = {
      userId: form.userId.trim().slice(0, 128),
      photoUrl: form.photoUrl.trim().slice(0, 500),
      fullName: form.fullName.trim().slice(0, 120),
      phone: form.phone.trim().slice(0, 40),
      email: form.email.trim().slice(0, 160),
      address: form.address.trim().slice(0, 240),
      profession: form.profession.trim().slice(0, 100),
      specialty: form.specialty.trim().slice(0, 120),
      diplomas: form.diplomas.trim().slice(0, 1000),
      qualifications: form.qualifications.trim().slice(0, 1000),
      experiences: form.experiences.trim().slice(0, 1500),
      domains: form.domains.trim().slice(0, 600),
      documentsRef: form.documentsRef.trim().slice(0, 600),
      availability: form.availability.trim().slice(0, 200),
      status: form.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editing?.id) {
        await updateDoc(doc(db, 'trainers', editing.id), payload);
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_FORMATEUR',
          targetCollection: 'trainers',
          targetId: editing.id,
          summary: `Profil formateur modifié : ${payload.fullName}`,
        });
        setNotice(`Formateur « ${payload.fullName} » mis à jour.`);
      } else {
        const id = newDocId('frm');
        const code = generateTrainingCode('FRM');
        await setDoc(doc(db, 'trainers', id), {
          code,
          ...payload,
          assignedProgramIds: [],
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'CREATION_FORMATEUR',
          targetCollection: 'trainers',
          targetId: id,
          summary: `Formateur ajouté : ${code} — ${payload.fullName}`,
        });
        setNotice(`Formateur « ${payload.fullName} » enregistré (${code}).`);
      }
      setModalOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'trainers');
    }
  };

  const toggleStatus = async (t: TrainerDoc) => {
    if (!t.id || !canManage) return;
    const next: TrainerDoc['status'] = t.status === 'actif' ? 'inactif' : 'actif';
    try {
      await updateDoc(doc(db, 'trainers', t.id), { status: next, updatedAt: serverTimestamp() });
      setNotice(`Formateur ${t.fullName} : ${next === 'actif' ? 'réactivé' : 'désactivé'}.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `trainers/${t.id}`);
    }
  };

  const openAssign = (t: TrainerDoc) => {
    setAssigning(t);
    const linked = new Set<string>(t.assignedProgramIds || []);
    programs.forEach((p) => {
      if (p.id && p.trainerId === t.id) linked.add(p.id);
    });
    setSelectedProgramIds(Array.from(linked));
  };

  const saveAssignments = async () => {
    if (!assigning?.id || !firebaseUser || !canManage) return;
    try {
      await updateDoc(doc(db, 'trainers', assigning.id), {
        assignedProgramIds: selectedProgramIds,
        updatedAt: serverTimestamp(),
      });
      for (const pid of selectedProgramIds) {
        const prog = programs.find((p) => p.id === pid);
        if (prog && prog.trainerId !== assigning.id) {
          await updateDoc(doc(db, 'training_programs', pid), {
            trainerId: assigning.id,
            trainerUserId: assigning.userId || '',
            trainerName: assigning.fullName,
            updatedAt: serverTimestamp(),
          });
          if (assigning.userId) {
            await sendTrainingNotification({
              recipientId: assigning.userId,
              senderId: firebaseUser.uid,
              programId: pid,
              eventType: 'publication_formation',
              title: `Programme attribué : ${prog.title}`,
              body: `Vous êtes désormais formateur responsable pour « ${prog.title} ».`,
            });
          }
        }
      }
      setNotice(`Affectations mises à jour pour ${assigning.fullName}.`);
      setAssigning(null);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `trainers/${assigning.id}`);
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
              placeholder="Rechercher un formateur..."
              className={`${inputClass} w-60 pl-9`}
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className={`${inputClass} w-40`}
            aria-label="Filtrer par statut"
          >
            <option value="">Tous statuts</option>
            <option value="actif">Actif</option>
            <option value="inactif">Inactif</option>
            <option value="suspendu">Suspendu</option>
          </select>
        </div>

        {canManage && (
          <button type="button" onClick={openCreate} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            <span>Ajouter un formateur</span>
          </button>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="Aucun formateur enregistré"
          description="Constituez la base de données des formateurs médicaux et paramédicaux U.E.M."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Formateur</th>
                <th className="px-4 py-3">Profession / Spécialité</th>
                <th className="px-4 py-3">Domaines</th>
                <th className="px-4 py-3">Programmes</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((t) => {
                const countProg = programs.filter((p) => p.trainerId === t.id).length;
                return (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {isSafeMediaSrc(t.photoUrl) ? (
                          <img src={t.photoUrl} alt={t.fullName} className="h-9 w-9 border border-slate-200 object-cover" />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center bg-[#EDF4FF] text-xs font-bold text-[#2567E8]">
                            {t.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-medium text-slate-900">{t.fullName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{t.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-medium">{t.profession}</p>
                      <p className="text-slate-500">{t.specialty}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{t.domains || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">{countProg}</td>
                    <td className="px-4 py-3"><TrainingStatusBadge status={t.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" onClick={() => setViewing(t)} className="p-1.5 text-slate-600 hover:text-[#2567E8]" title="Consulter">
                          <Eye className="h-4 w-4" />
                        </button>
                        {canManage && (
                          <>
                            <button type="button" onClick={() => openAssign(t)} className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                              <Link2 className="h-3 w-3" />
                              <span>Affecter</span>
                            </button>
                            <button type="button" onClick={() => openEdit(t)} className="p-1.5 text-slate-600 hover:text-[#2567E8]" title="Modifier">
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleStatus(t)}
                              className="text-xs font-medium text-slate-600 hover:text-[#B42318]"
                            >
                              {t.status === 'actif' ? 'Désactiver' : 'Réactiver'}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog open={modalOpen} title={editing ? `Modifier le formateur (${editing.code})` : 'Nouveau formateur'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom et prénom" required>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="UID compte U.E.M. (accès espace formateur)">
              <input value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} placeholder="Optionnel" className={inputClass} />
            </Field>
            <Field label="Profession" required>
              <input required value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Spécialité" required>
              <input required value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Téléphone">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Adresse e-mail">
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Adresse">
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Disponibilités">
              <input value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Domaines de formation">
              <input value={form.domains} onChange={(e) => setForm({ ...form, domains: e.target.value })} placeholder="Soins infirmiers, Urgences..." className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TrainerDoc['status'] })} className={inputClass}>
                <option value="actif">Actif</option>
                <option value="inactif">Inactif</option>
                <option value="suspendu">Suspendu</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-3 border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Envoi...' : 'Photo formateur'}</span>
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
          <Field label="Qualifications">
            <textarea rows={2} value={form.qualifications} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Expériences professionnelles">
            <textarea rows={2} value={form.experiences} onChange={(e) => setForm({ ...form, experiences: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={Boolean(viewing)} title={`Fiche formateur — ${viewing?.fullName || ''}`} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-4 border-b border-slate-100 pb-3">
              {isSafeMediaSrc(viewing.photoUrl) && (
                <img src={viewing.photoUrl} alt={viewing.fullName} className="h-16 w-16 border border-slate-200 object-cover" />
              )}
              <div>
                <p className="font-mono text-xs text-slate-500">{viewing.code}</p>
                <p className="font-display text-base font-bold text-slate-900">{viewing.fullName}</p>
                <p className="text-xs text-[#2567E8]">{viewing.profession} · {viewing.specialty}</p>
              </div>
            </div>
            <p className="text-xs"><strong>Contact :</strong> {[viewing.phone, viewing.email, viewing.address].filter(Boolean).join(' · ') || '—'}</p>
            <p className="text-xs"><strong>Domaines :</strong> {viewing.domains || '—'}</p>
            <p className="text-xs"><strong>Diplômes :</strong> {viewing.diplomas || '—'}</p>
            <p className="text-xs"><strong>Qualifications :</strong> {viewing.qualifications || '—'}</p>
            <p className="text-xs"><strong>Expériences :</strong> {viewing.experiences || '—'}</p>
            <p className="text-xs"><strong>Disponibilités :</strong> {viewing.availability || '—'}</p>
          </div>
        )}
      </ModalDialog>

      <ModalDialog open={Boolean(assigning)} title={`Affecter des programmes — ${assigning?.fullName || ''}`} onClose={() => setAssigning(null)}>
        <div className="space-y-3">
          {programs.length === 0 ? (
            <p className="text-xs text-slate-500">Aucun programme disponible.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto border border-slate-200 p-3">
              {programs.map((p) => {
                if (!p.id) return null;
                const checked = selectedProgramIds.includes(p.id);
                return (
                  <label key={p.id} className="flex items-start gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedProgramIds((prev) =>
                          e.target.checked ? [...prev, p.id!] : prev.filter((id) => id !== p.id)
                        );
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#2567E8]"
                    />
                    <span>
                      <strong>{p.title}</strong> ({p.code}) — {p.domainName}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setAssigning(null)} className={secondaryBtnClass}>Annuler</button>
            <button type="button" onClick={() => void saveAssignments()} className={greenBtnClass}>Enregistrer les affectations</button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
