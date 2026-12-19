import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Archive, Pencil, Plus, Search, Trash2, UserPlus } from 'lucide-react';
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
  DEFAULT_TRAINING_DOMAINS,
  generateTrainingCode,
  isTrainingAdminRole,
  TRAINING_STATUS_LABELS,
  type TrainerDoc,
  type TrainingDomainDoc,
  type TrainingProgramStatus,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingSessionMode,
} from '../../types/training';
import { TrainingStatusBadge } from './trainingHelpers';

interface TrainingProgramsTabProps {
  programs: TrainingProgramV2Doc[];
  domains: TrainingDomainDoc[];
  trainers: TrainerDoc[];
  registrations: TrainingRegistrationDoc[];
  onReload: () => Promise<void>;
  onOpenEnroll: (program: TrainingProgramV2Doc) => void;
}

const PROGRAM_STATUSES: TrainingProgramStatus[] = [
  'brouillon',
  'en_attente_validation',
  'programme',
  'publie',
  'en_cours',
  'suspendu',
  'cloture',
  'termine',
  'archive',
];

export const TrainingProgramsTab: React.FC<TrainingProgramsTabProps> = ({
  programs,
  domains,
  trainers,
  registrations,
  onReload,
  onOpenEnroll,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isTrainingAdminRole(profile?.role);
  const [subTab, setSubTab] = useState<'programs' | 'domains'>('programs');
  const [search, setSearch] = useState('');
  const [filterDomain, setFilterDomain] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Program modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TrainingProgramV2Doc | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    domainName: DEFAULT_TRAINING_DOMAINS[0],
    objectives: '',
    description: '',
    skillsToAcquire: '',
    admissionConditions: '',
    targetAudience: '',
    prerequisites: '',
    duration: '3 jours',
    hoursVolume: 24,
    pedagogicalMethod: 'Présentiel pratique et études de cas',
    syllabus: '',
    availableSeats: 30,
    participationMode: 'presentiel' as TrainingSessionMode,
    isPaid: false,
    registrationFee: 0,
    tuitionFee: 0,
    feeCurrency: 'USD' as 'USD' | 'CDF',
    startDate: '',
    endDate: '',
    location: 'Kinshasa',
    trainerId: '',
    status: 'brouillon' as TrainingProgramStatus,
  });

  // Domain modal
  const [domainOpen, setDomainOpen] = useState(false);
  const [editingDomain, setEditingDomain] = useState<TrainingDomainDoc | null>(null);
  const [domainForm, setDomainForm] = useState({ name: '', description: '' });

  const allDomainOptions = useMemo(() => {
    const names = new Set<string>(domains.map((d) => d.name));
    if (names.size === 0) DEFAULT_TRAINING_DOMAINS.forEach((n) => names.add(n));
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [domains]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programs.filter((p) => {
      if (filterDomain && p.domainName !== filterDomain) return false;
      if (filterStatus && p.status !== filterStatus) return false;
      if (!q) return true;
      return [p.code, p.title, p.domainName, p.trainerName, p.location, p.targetAudience]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [programs, search, filterDomain, filterStatus]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      title: '',
      domainName: allDomainOptions[0] || DEFAULT_TRAINING_DOMAINS[0],
      objectives: '',
      description: '',
      skillsToAcquire: '',
      admissionConditions: '',
      targetAudience: '',
      prerequisites: '',
      duration: '3 jours',
      hoursVolume: 24,
      pedagogicalMethod: 'Présentiel pratique et études de cas',
      syllabus: '',
      availableSeats: 30,
      participationMode: 'presentiel',
      isPaid: false,
      registrationFee: 0,
      tuitionFee: 0,
      feeCurrency: 'USD',
      startDate: '',
      endDate: '',
      location: 'Kinshasa',
      trainerId: '',
      status: 'brouillon',
    });
    setModalOpen(true);
  };

  const openEdit = (p: TrainingProgramV2Doc) => {
    setEditing(p);
    setForm({
      title: p.title,
      domainName: p.domainName,
      objectives: p.objectives || '',
      description: p.description || '',
      skillsToAcquire: p.skillsToAcquire || '',
      admissionConditions: p.admissionConditions || '',
      targetAudience: p.targetAudience || '',
      prerequisites: p.prerequisites || '',
      duration: p.duration,
      hoursVolume: p.hoursVolume ?? 0,
      pedagogicalMethod: p.pedagogicalMethod || '',
      syllabus: p.syllabus || '',
      availableSeats: p.availableSeats ?? 30,
      participationMode: p.participationMode || 'presentiel',
      isPaid: Boolean(p.isPaid),
      registrationFee: p.registrationFee ?? 0,
      tuitionFee: p.tuitionFee ?? 0,
      feeCurrency: p.feeCurrency || 'USD',
      startDate: p.startDate,
      endDate: p.endDate || '',
      location: p.location,
      trainerId: p.trainerId || '',
      status: p.status,
    });
    setModalOpen(true);
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    setSaving(true);
    setNotice(null);
    const selectedTrainer = trainers.find((t) => t.id === form.trainerId);
    const domainObj = domains.find((d) => d.name === form.domainName);
    const payload = {
      title: form.title.trim().slice(0, 160),
      domainId: domainObj?.id || '',
      domainName: form.domainName.trim().slice(0, 120),
      objectives: form.objectives.trim().slice(0, 1500),
      description: form.description.trim().slice(0, 2000),
      skillsToAcquire: form.skillsToAcquire.trim().slice(0, 1200),
      admissionConditions: form.admissionConditions.trim().slice(0, 1000),
      targetAudience: form.targetAudience.trim().slice(0, 400),
      prerequisites: form.prerequisites.trim().slice(0, 800),
      duration: form.duration.trim().slice(0, 80),
      hoursVolume: Math.max(0, Math.min(2000, Number(form.hoursVolume) || 0)),
      pedagogicalMethod: form.pedagogicalMethod.trim().slice(0, 400),
      syllabus: form.syllabus.trim().slice(0, 2500),
      availableSeats: Math.max(1, Math.min(5000, Number(form.availableSeats) || 30)),
      participationMode: form.participationMode,
      isPaid: form.isPaid,
      registrationFee: form.isPaid ? Math.max(0, Number(form.registrationFee) || 0) : 0,
      tuitionFee: form.isPaid ? Math.max(0, Number(form.tuitionFee) || 0) : 0,
      feeCurrency: form.feeCurrency,
      startDate: form.startDate.slice(0, 30),
      endDate: form.endDate.slice(0, 30),
      location: form.location.trim().slice(0, 160),
      trainerId: selectedTrainer?.id || '',
      trainerUserId: selectedTrainer?.userId || '',
      trainerName: selectedTrainer?.fullName || '',
      status: form.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editing?.id) {
        await updateDoc(doc(db, 'training_programs', editing.id), payload);
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_PROGRAMME_FORMATION',
          targetCollection: 'training_programs',
          targetId: editing.id,
          summary: `Programme modifié : ${payload.title} (${TRAINING_STATUS_LABELS[payload.status]})`,
        });
        setNotice(`Programme « ${payload.title} » mis à jour.`);
      } else {
        const id = newDocId('tprg');
        const code = generateTrainingCode('TRN');
        await setDoc(doc(db, 'training_programs', id), {
          code,
          ...payload,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'CREATION_PROGRAMME_FORMATION',
          targetCollection: 'training_programs',
          targetId: id,
          summary: `Programme créé : ${code} — ${payload.title}`,
        });
        if (selectedTrainer?.userId) {
          await sendTrainingNotification({
            recipientId: selectedTrainer.userId,
            senderId: firebaseUser.uid,
            programId: id,
            eventType: 'publication_formation',
            title: `Affectation formation : ${payload.title}`,
            body: `Vous avez été désigné(e) formateur responsable pour « ${payload.title} » (${code}).`,
          });
        }
        setNotice(`Programme « ${payload.title} » créé (${code}).`);
      }
      setModalOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, 'training_programs');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (p: TrainingProgramV2Doc, status: TrainingProgramStatus) => {
    if (!p.id || !firebaseUser || !profile || !canManage) return;
    try {
      await updateDoc(doc(db, 'training_programs', p.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'STATUT_PROGRAMME_FORMATION',
        targetCollection: 'training_programs',
        targetId: p.id,
        summary: `${p.code} → ${TRAINING_STATUS_LABELS[status]}`,
      });
      if (status === 'publie' && p.trainerUserId) {
        await sendTrainingNotification({
          recipientId: p.trainerUserId,
          senderId: firebaseUser.uid,
          programId: p.id,
          eventType: 'ouverture_inscriptions',
          title: `Formation publiée : ${p.title}`,
          body: `Les inscriptions sont ouvertes pour « ${p.title} » (${p.code}).`,
        });
      }
      if (status === 'termine' || status === 'cloture') {
        const enrolled = registrations.filter(
          (r) => r.programId === p.id && r.status === 'inscrit_definitivement'
        );
        for (const r of enrolled) {
          void sendTrainingNotification({
            recipientId: r.userId,
            senderId: firebaseUser.uid,
            programId: p.id,
            eventType: 'fin_formation',
            title: `Fin de formation : ${p.title}`,
            body: `La formation « ${p.title} » est désormais terminée. Consultez votre espace participant pour suivre vos résultats et attestations.`,
          });
        }
      }
      setNotice(`Statut mis à jour : ${TRAINING_STATUS_LABELS[status]}.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `training_programs/${p.id}`);
    }
  };

  const seedDefaultDomains = async () => {
    if (!firebaseUser || !canManage) return;
    try {
      for (const name of DEFAULT_TRAINING_DOMAINS) {
        if (domains.some((d) => d.name.toLowerCase() === name.toLowerCase())) continue;
        const id = newDocId('tdom');
        await setDoc(doc(db, 'training_domains', id), {
          name,
          description: '',
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setNotice('Domaines standards U.E.M. ajoutés.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'training_domains');
    }
  };

  const handleSaveDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canManage) return;
    const name = domainForm.name.trim().slice(0, 120);
    if (!name) return;
    try {
      if (editingDomain?.id) {
        await updateDoc(doc(db, 'training_domains', editingDomain.id), {
          name,
          description: domainForm.description.trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'training_domains', newDocId('tdom')), {
          name,
          description: domainForm.description.trim().slice(0, 400),
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setDomainOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editingDomain ? OperationType.UPDATE : OperationType.CREATE, 'training_domains');
    }
  };

  const handleDeleteDomain = async (d: TrainingDomainDoc) => {
    if (!d.id || !canManage) return;
    try {
      await deleteDoc(doc(db, 'training_domains', d.id));
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `training_domains/${d.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('programs')}
            className={`px-4 py-1.5 text-xs font-semibold ${
              subTab === 'programs' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Programmes ({programs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('domains')}
            className={`px-4 py-1.5 text-xs font-semibold ${
              subTab === 'domains' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Domaines de formation ({domains.length})
          </button>
        </div>

        {subTab === 'programs' && canManage && (
          <button type="button" onClick={openCreate} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            <span>Nouveau programme</span>
          </button>
        )}
        {subTab === 'domains' && canManage && (
          <div className="flex flex-wrap gap-2">
            {domains.length === 0 && (
              <button type="button" onClick={() => void seedDefaultDomains()} className={secondaryBtnClass}>
                Charger les 10 domaines U.E.M.
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingDomain(null);
                setDomainForm({ name: '', description: '' });
                setDomainOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter un domaine</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'programs' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par titre, code, formateur, lieu..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              value={filterDomain}
              onChange={(e) => setFilterDomain(e.target.value)}
              className={`${inputClass} w-52`}
              aria-label="Filtrer par domaine"
            >
              <option value="">Tous les domaines</option>
              {allDomainOptions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className={`${inputClass} w-48`}
              aria-label="Filtrer par statut"
            >
              <option value="">Tous les statuts</option>
              {PROGRAM_STATUSES.map((s) => (
                <option key={s} value={s}>{TRAINING_STATUS_LABELS[s]}</option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="Aucun programme de formation"
              description="Les programmes créés ou publiés par la direction pédagogique apparaîtront ici."
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {filtered.map((p) => {
                const countEnrolled = registrations.filter(
                  (r) => r.programId === p.id && r.status !== 'refuse' && r.status !== 'desistement'
                ).length;
                const alreadyEnrolled = registrations.some(
                  (r) => r.programId === p.id && r.userId === firebaseUser?.uid && r.status !== 'desistement'
                );
                return (
                  <article key={p.id} className="flex flex-col border border-slate-200 bg-white p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] font-medium text-slate-500">
                          {p.code} · {p.domainName}
                        </p>
                        <h3 className="mt-1 font-display text-base font-semibold text-slate-900">
                          {p.title}
                        </h3>
                      </div>
                      <TrainingStatusBadge status={p.status} />
                    </div>

                    {p.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-600">{p.description}</p>
                    )}

                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-y border-slate-100 py-3 text-xs text-slate-600">
                      <div><span className="text-slate-400">Dates :</span> <span className="font-mono">{p.startDate}{p.endDate ? ` → ${p.endDate}` : ''}</span></div>
                      <div><span className="text-slate-400">Durée :</span> {p.duration}{p.hoursVolume ? ` (${p.hoursVolume}h)` : ''}</div>
                      <div><span className="text-slate-400">Lieu :</span> {p.location}</div>
                      <div><span className="text-slate-400">Mode :</span> {TRAINING_STATUS_LABELS[p.participationMode] || p.participationMode}</div>
                      <div><span className="text-slate-400">Formateur :</span> {p.trainerName || 'À affecter'}</div>
                      <div>
                        <span className="text-slate-400">Places :</span>{' '}
                        <span className="font-mono">{countEnrolled}/{p.availableSeats}</span>
                      </div>
                      {p.targetAudience && (
                        <div className="col-span-2"><span className="text-slate-400">Public cible :</span> {p.targetAudience}</div>
                      )}
                      {p.skillsToAcquire && (
                        <div className="col-span-2 line-clamp-1"><span className="text-slate-400">Compétences :</span> {p.skillsToAcquire}</div>
                      )}
                      <div className="col-span-2">
                        <span className="text-slate-400">Tarification :</span>{' '}
                        {p.isPaid
                          ? `Payante (${p.registrationFee || 0} ${p.feeCurrency || 'USD'} insc. · ${p.tuitionFee || 0} ${p.feeCurrency || 'USD'} form.)`
                          : 'Gratuite'}
                      </div>
                    </dl>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                      {!alreadyEnrolled && (p.status === 'publie' || p.status === 'programme') ? (
                        <button type="button" onClick={() => onOpenEnroll(p)} className={greenBtnClass}>
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>S&apos;inscrire</span>
                        </button>
                      ) : alreadyEnrolled ? (
                        <span className="text-xs font-semibold text-[#088A26]">Déjà inscrit</span>
                      ) : <span />}

                      {canManage && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Modifier</span>
                          </button>
                          {p.status !== 'publie' && p.status !== 'archive' && (
                            <button
                              type="button"
                              onClick={() => void changeStatus(p, 'publie')}
                              className="border border-[#088A26]/40 bg-[#E8FCEC] px-2 py-1 text-xs font-medium text-[#088A26]"
                            >
                              Publier
                            </button>
                          )}
                          {p.status === 'publie' && (
                            <button
                              type="button"
                              onClick={() => void changeStatus(p, 'en_cours')}
                              className="border border-[#2567E8]/40 bg-[#EDF4FF] px-2 py-1 text-xs font-medium text-[#2567E8]"
                            >
                              Démarrer
                            </button>
                          )}
                          {p.status !== 'suspendu' && p.status !== 'archive' && (
                            <button
                              type="button"
                              onClick={() => void changeStatus(p, 'suspendu')}
                              className="border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              Suspendre
                            </button>
                          )}
                          {(p.status === 'en_cours' || p.status === 'publie') && (
                            <button
                              type="button"
                              onClick={() => void changeStatus(p, 'cloture')}
                              className="border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              Clôturer
                            </button>
                          )}
                          {p.status !== 'archive' && (
                            <button
                              type="button"
                              onClick={() => void changeStatus(p, 'archive')}
                              title="Archiver"
                              className="p-1 text-slate-500 hover:text-slate-900"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="border border-slate-200 bg-white">
          {domains.length === 0 ? (
            <EmptyState
              title="Aucun domaine personnalisé enregistré"
              description="Utilisez « Charger les 10 domaines U.E.M. » ou ajoutez vos propres domaines pédagogiques."
            />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Domaine de formation</th>
                  <th className="px-4 py-3">Description</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {domains.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{d.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{d.description || '—'}</td>
                    {canManage && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDomain(d);
                            setDomainForm({ name: d.name, description: d.description || '' });
                            setDomainOpen(true);
                          }}
                          className="mr-2 p-1 text-slate-600 hover:text-[#2567E8]"
                          aria-label="Modifier"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDomain(d)}
                          className="p-1 text-slate-500 hover:text-[#B42318]"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Program modal */}
      <ModalDialog
        open={modalOpen}
        title={editing ? `Modifier le programme (${editing.code})` : 'Nouveau programme de formation'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveProgram} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Intitulé de la formation" required>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Domaine médical / paramédical" required>
              <select value={form.domainName} onChange={(e) => setForm({ ...form, domainName: e.target.value })} className={inputClass}>
                {allDomainOptions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </Field>
            <Field label="Date de début" required>
              <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de fin">
              <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Durée" required>
              <input required value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} placeholder="Ex. 5 jours" className={inputClass} />
            </Field>
            <Field label="Volume horaire (heures)">
              <input type="number" min={0} value={form.hoursVolume} onChange={(e) => setForm({ ...form, hoursVolume: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Places disponibles" required>
              <input type="number" min={1} required value={form.availableSeats} onChange={(e) => setForm({ ...form, availableSeats: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Modalité">
              <select value={form.participationMode} onChange={(e) => setForm({ ...form, participationMode: e.target.value as TrainingSessionMode })} className={inputClass}>
                <option value="presentiel">Présentiel</option>
                <option value="en_ligne">En ligne</option>
                <option value="hybride">Hybride</option>
              </select>
            </Field>
            <Field label="Lieu de formation" required>
              <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Formateur responsable">
              <select value={form.trainerId} onChange={(e) => setForm({ ...form, trainerId: e.target.value })} className={inputClass}>
                <option value="">— À affecter —</option>
                {trainers.filter((t) => t.status === 'actif').map((t) => (
                  <option key={t.id} value={t.id}>{t.fullName} ({t.specialty})</option>
                ))}
              </select>
            </Field>
            <Field label="Statut du programme">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TrainingProgramStatus })} className={inputClass}>
                {PROGRAM_STATUSES.map((s) => (
                  <option key={s} value={s}>{TRAINING_STATUS_LABELS[s]}</option>
                ))}
              </select>
            </Field>
            <Field label="Public cible">
              <input value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} placeholder="Médecins, infirmiers, étudiants..." className={inputClass} />
            </Field>
          </div>

          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={form.isPaid}
                onChange={(e) => setForm({ ...form, isPaid: e.target.checked })}
                className="h-4 w-4 accent-[#2567E8]"
              />
              <span>Formation payante</span>
            </label>
            {form.isPaid && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Field label="Frais d'inscription">
                  <input type="number" min={0} value={form.registrationFee} onChange={(e) => setForm({ ...form, registrationFee: Number(e.target.value) })} className={inputClass} />
                </Field>
                <Field label="Frais de formation">
                  <input type="number" min={0} value={form.tuitionFee} onChange={(e) => setForm({ ...form, tuitionFee: Number(e.target.value) })} className={inputClass} />
                </Field>
                <Field label="Devise">
                  <select value={form.feeCurrency} onChange={(e) => setForm({ ...form, feeCurrency: e.target.value as 'USD' | 'CDF' })} className={inputClass}>
                    <option value="USD">USD</option>
                    <option value="CDF">CDF</option>
                  </select>
                </Field>
              </div>
            )}
          </div>

          <Field label="Description">
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Objectifs pédagogiques">
              <textarea rows={2} value={form.objectives} onChange={(e) => setForm({ ...form, objectives: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Compétences à acquérir">
              <textarea rows={2} value={form.skillsToAcquire} onChange={(e) => setForm({ ...form, skillsToAcquire: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Conditions d'admission">
              <textarea rows={2} value={form.admissionConditions} onChange={(e) => setForm({ ...form, admissionConditions: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Prérequis">
              <textarea rows={2} value={form.prerequisites} onChange={(e) => setForm({ ...form, prerequisites: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Méthode pédagogique">
            <input value={form.pedagogicalMethod} onChange={(e) => setForm({ ...form, pedagogicalMethod: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Programme détaillé (modules / chapitres)">
            <textarea rows={3} value={form.syllabus} onChange={(e) => setForm({ ...form, syllabus: e.target.value })} className={inputClass} />
          </Field>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Domain modal */}
      <ModalDialog
        open={domainOpen}
        title={editingDomain ? 'Modifier le domaine' : 'Ajouter un domaine de formation'}
        onClose={() => setDomainOpen(false)}
      >
        <form onSubmit={handleSaveDomain} className="space-y-4">
          <Field label="Intitulé du domaine" required>
            <input required value={domainForm.name} onChange={(e) => setDomainForm({ ...domainForm, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Description">
            <textarea rows={2} value={domainForm.description} onChange={(e) => setDomainForm({ ...domainForm, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setDomainOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
