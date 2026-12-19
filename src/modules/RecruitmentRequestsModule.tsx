import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { sendNotification } from '../lib/notifications';
import { isDirectionRole, isHRRole, isRecruitmentRole, STATUS_LABELS } from '../lib/permissions';
import { escapeHtml, printOfficialDocument } from '../lib/printUtils';
import { useAuth } from '../contexts/AuthContext';
import {
  EmptyState,
  Field,
  greenBtnClass,
  inputClass,
  LoadingRows,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
  SectionHeader,
  StatusText,
} from '../components/ui/DataPrimitives';
import { generateUemCode, type RecruitmentDoc, type RecruitmentStatus } from '../types/uem';

const RECRUITMENT_STATUSES: { value: RecruitmentStatus; label: string }[] = [
  { value: 'nouvelle_demande', label: 'Nouvelle demande' },
  { value: 'en_attente_examen', label: "En attente d'examen" },
  { value: 'en_cours_traitement', label: 'En cours de traitement' },
  { value: 'recherche_candidats', label: 'Recherche de candidats' },
  { value: 'candidats_proposes', label: 'Candidats proposés' },
  { value: 'entretien_en_cours', label: 'Entretien en cours' },
  { value: 'candidat_selectionne', label: 'Candidat sélectionné' },
  { value: 'demande_satisfaite', label: 'Demande satisfaite' },
  { value: 'demande_suspendue', label: 'Demande suspendue' },
  { value: 'demande_annulee', label: 'Demande annulée' },
];

const EMPTY_FORM = {
  establishmentName: '',
  positionTitle: '',
  profession: 'Médecin',
  specialty: '',
  headcount: 1,
  qualifications: '',
  minExperience: 0,
  skills: '',
  contractType: 'CDD',
  schedule: 'Temps plein',
  location: 'Kinshasa',
  compensation: '',
  desiredStartDate: '',
  documentsRef: '',
  urgency: 'normal' as RecruitmentDoc['urgency'],
  notes: '',
  status: 'nouvelle_demande' as RecruitmentStatus,
};

interface RecruitmentRequestsModuleProps {
  initialEstablishmentName?: string;
  onConsumeInitialEstablishment?: () => void;
}

export const RecruitmentRequestsModule: React.FC<RecruitmentRequestsModuleProps> = ({
  initialEstablishmentName,
  onConsumeInitialEstablishment,
}) => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<RecruitmentDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterUrgency, setFilterUrgency] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RecruitmentDoc | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const isHR = isHRRole(profile?.role);
  const canManageStatus = isRecruitmentRole(profile?.role);
  const canCreate = isRecruitmentRole(profile?.role) || profile?.role === 'etablissement';
  const canDelete = isDirectionRole(profile?.role);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const q = isHR
        ? query(collection(db, 'recruitments'), limit(150))
        : query(collection(db, 'recruitments'), where('requesterId', '==', firebaseUser.uid), limit(100));
      const snap = await getDocs(q);
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as RecruitmentDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'recruitments');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isHR, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (initialEstablishmentName && canCreate) {
      setEditing(null);
      setForm({ ...EMPTY_FORM, establishmentName: initialEstablishmentName });
      setModalOpen(true);
      onConsumeInitialEstablishment?.();
    }
  }, [initialEstablishmentName, canCreate, onConsumeInitialEstablishment]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterStatus && r.status !== filterStatus) return false;
      if (filterUrgency && r.urgency !== filterUrgency) return false;
      if (!q) return true;
      return [r.reference, r.establishmentName, r.positionTitle, r.profession, r.specialty, r.location]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, filterStatus, filterUrgency]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      establishmentName: profile?.role === 'etablissement' ? profile.organization || '' : '',
    });
    setModalOpen(true);
  };

  const openEdit = (row: RecruitmentDoc) => {
    setEditing(row);
    setForm({
      establishmentName: row.establishmentName || '',
      positionTitle: row.positionTitle || '',
      profession: row.profession || 'Médecin',
      specialty: row.specialty || '',
      headcount: row.headcount || 1,
      qualifications: row.qualifications || '',
      minExperience: row.minExperience ?? 0,
      skills: row.skills || '',
      contractType: row.contractType || 'CDD',
      schedule: row.schedule || 'Temps plein',
      location: row.location || 'Kinshasa',
      compensation: row.compensation || '',
      desiredStartDate: row.desiredStartDate || '',
      documentsRef: row.documentsRef || '',
      urgency: row.urgency || 'normal',
      notes: row.notes || '',
      status: row.status || 'nouvelle_demande',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSaving(true);
    setNotice(null);
    try {
      const common = {
        establishmentName: (form.establishmentName.trim() || profile.organization || 'Établissement partenaire').slice(0, 160),
        positionTitle: form.positionTitle.trim().slice(0, 140),
        profession: form.profession.trim().slice(0, 80),
        specialty: form.specialty.trim().slice(0, 120),
        headcount: Math.max(1, Math.min(200, Number(form.headcount) || 1)),
        qualifications: form.qualifications.trim().slice(0, 1000),
        minExperience: Math.max(0, Math.min(50, Number(form.minExperience) || 0)),
        skills: form.skills.trim().slice(0, 800),
        contractType: form.contractType.trim().slice(0, 60),
        schedule: form.schedule.trim().slice(0, 80),
        location: form.location.trim().slice(0, 120),
        compensation: form.compensation.trim().slice(0, 160),
        desiredStartDate: form.desiredStartDate.trim().slice(0, 30),
        documentsRef: form.documentsRef.trim().slice(0, 800),
        urgency: form.urgency,
        notes: form.notes.trim().slice(0, 1500),
        status: canManageStatus ? form.status : editing?.status || 'nouvelle_demande',
        updatedAt: serverTimestamp(),
      };

      if (editing?.id) {
        const reference = editing.reference || generateUemCode('REC');
        await updateDoc(doc(db, 'recruitments', editing.id), { ...common, reference });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_DEMANDE_RECRUTEMENT',
          targetCollection: 'recruitments',
          targetId: editing.id,
          summary: `Demande modifiée (${reference}) : ${common.positionTitle}`,
        });
        setNotice(`Demande ${reference} mise à jour.`);
      } else {
        const id = newDocId('rec');
        const reference = generateUemCode('REC');
        await setDoc(doc(db, 'recruitments', id), {
          requesterId: firebaseUser.uid,
          reference,
          ...common,
          status: 'nouvelle_demande',
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'CREATION_DEMANDE_RECRUTEMENT',
          targetCollection: 'recruitments',
          targetId: id,
          summary: `Nouvelle demande (${reference}) : ${common.positionTitle} — ${common.establishmentName}`,
        });
        setNotice(`Demande de recrutement soumise sous la référence ${reference}.`);
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'recruitments');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (row: RecruitmentDoc, status: RecruitmentStatus) => {
    if (!row.id || !canManageStatus || !firebaseUser || !profile) return;
    try {
      await updateDoc(doc(db, 'recruitments', row.id), { status, updatedAt: serverTimestamp() });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'STATUT_DEMANDE_RECRUTEMENT',
        targetCollection: 'recruitments',
        targetId: row.id,
        summary: `Demande ${row.reference || row.id} passée au statut ${status}`,
      });
      if (row.requesterId && row.requesterId !== firebaseUser.uid) {
        await sendNotification({
          recipientId: row.requesterId,
          senderId: firebaseUser.uid,
          title: `Demande ${row.reference || ''} mise à jour`,
          body: `Votre demande pour « ${row.positionTitle} » est désormais : ${STATUS_LABELS[status] || status}.`,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `recruitments/${row.id}`);
    }
  };

  const handleDelete = async (row: RecruitmentDoc) => {
    if (!row.id || !canDelete || !firebaseUser || !profile) return;
    try {
      await deleteDoc(doc(db, 'recruitments', row.id));
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'SUPPRESSION_DEMANDE_RECRUTEMENT',
        targetCollection: 'recruitments',
        targetId: row.id,
        summary: `Suppression demande ${row.reference || row.positionTitle}`,
      });
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `recruitments/${row.id}`);
    }
  };

  const printRequest = (row: RecruitmentDoc) => {
    const html = `
      <h1>Demande de recrutement médical</h1>
      <p class="sub">Référence : ${escapeHtml(row.reference || row.id || '—')}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Établissement</div><div class="cell-v">${escapeHtml(row.establishmentName)}</div></div>
        <div class="row"><div class="cell-k">Poste demandé</div><div class="cell-v">${escapeHtml(row.positionTitle)}</div></div>
        <div class="row"><div class="cell-k">Profession / Spécialité</div><div class="cell-v">${escapeHtml([row.profession, row.specialty].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Effectif demandé</div><div class="cell-v">${row.headcount} poste(s)</div></div>
        <div class="row"><div class="cell-k">Expérience minimale</div><div class="cell-v">${row.minExperience ?? 0} an(s)</div></div>
        <div class="row"><div class="cell-k">Type de contrat / Horaires</div><div class="cell-v">${escapeHtml([row.contractType, row.schedule].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Lieu d'affectation</div><div class="cell-v">${escapeHtml(row.location || '—')}</div></div>
        <div class="row"><div class="cell-k">Rémunération / Avantages</div><div class="cell-v">${escapeHtml(row.compensation || 'À convenir')}</div></div>
        <div class="row"><div class="cell-k">Date de début souhaitée</div><div class="cell-v">${escapeHtml(row.desiredStartDate || '—')}</div></div>
        <div class="row"><div class="cell-k">Urgence</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.urgency] || row.urgency)}</div></div>
        <div class="row"><div class="cell-k">Statut</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.status] || row.status)}</div></div>
      </div>
      ${row.qualifications ? `<div class="block"><h2>Qualifications demandées</h2><p>${escapeHtml(row.qualifications)}</p></div>` : ''}
      ${row.skills ? `<div class="block"><h2>Compétences requises</h2><p>${escapeHtml(row.skills)}</p></div>` : ''}
      ${row.notes ? `<div class="block"><h2>Observations</h2><p>${escapeHtml(row.notes)}</p></div>` : ''}
      <div class="sig">
        <div>Demandeur (${escapeHtml(row.establishmentName)})</div>
        <div>Direction Recrutement U.E.M.</div>
      </div>
    `;
    printOfficialDocument(`Demande Recrutement - ${row.reference || row.positionTitle}`, html);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Demandes de recrutement"
        subtitle="Réception, qualification et suivi complet des besoins en personnel soumis par les établissements partenaires."
        action={
          canCreate ? (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Nouvelle demande</span>
            </button>
          ) : undefined
        }
      />

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Référence, établissement, poste, spécialité..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputClass} aria-label="Filtrer par statut">
          <option value="">Tous les statuts</option>
          {RECRUITMENT_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <select value={filterUrgency} onChange={(e) => setFilterUrgency(e.target.value)} className={inputClass} aria-label="Filtrer par urgence">
          <option value="">Toute urgence</option>
          <option value="normal">Normale</option>
          <option value="high">Élevée</option>
          <option value="urgent">Urgente</option>
        </select>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucune demande de recrutement"
          description="Soumettez un besoin en personnel médical pour lancer le sourcing et la sélection."
          action={
            canCreate ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                Créer la première demande
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Référence &amp; poste</th>
                <th className="px-4 py-3">Établissement · Lieu</th>
                <th className="px-4 py-3">Effectif / Contrat</th>
                <th className="px-4 py-3">Urgence</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] tabular-nums text-[#2567E8]">
                      {row.reference || 'Réf. en attente'}
                    </p>
                    <p className="font-medium text-slate-900">{row.positionTitle}</p>
                    <p className="text-xs text-slate-500">
                      {[row.profession, row.specialty].filter(Boolean).join(' · ') || '—'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p className="font-medium text-slate-800">{row.establishmentName}</p>
                    <p className="text-slate-500">
                      {row.location || '—'} · {formatTimestamp(row.createdAt)}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p className="font-mono tabular-nums">{row.headcount} poste(s)</p>
                    <p className="text-slate-500">{row.contractType || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusText status={row.urgency} />
                  </td>
                  <td className="px-4 py-3">
                    {canManageStatus ? (
                      <select
                        value={row.status}
                        onChange={(e) => void quickStatus(row, e.target.value as RecruitmentStatus)}
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Statut demande"
                      >
                        {RECRUITMENT_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    ) : (
                      <StatusText status={row.status} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => printRequest(row)}
                        className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Fiche</span>
                      </button>
                      {(canManageStatus || row.requesterId === firebaseUser?.uid) && (
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          aria-label="Modifier la demande"
                          className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(row)}
                          aria-label="Supprimer la demande"
                          className="p-1.5 text-slate-500 hover:text-[#B42318]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        title={editing ? `Modifier la demande — ${editing.reference || ''}` : 'Nouvelle demande de recrutement'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Établissement demandeur" required>
              <input
                required
                value={form.establishmentName}
                onChange={(e) => setForm({ ...form, establishmentName: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Intitulé du poste demandé" required>
              <input
                required
                value={form.positionTitle}
                onChange={(e) => setForm({ ...form, positionTitle: e.target.value })}
                placeholder="Ex. Infirmier de bloc opératoire"
                className={inputClass}
              />
            </Field>
            <Field label="Profession">
              <input
                value={form.profession}
                onChange={(e) => setForm({ ...form, profession: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Spécialité">
              <input
                value={form.specialty}
                onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Nombre de postes" required>
              <input
                type="number"
                min={1}
                max={200}
                required
                value={form.headcount}
                onChange={(e) => setForm({ ...form, headcount: Number(e.target.value) })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Expérience minimale (années)">
              <input
                type="number"
                min={0}
                max={50}
                value={form.minExperience}
                onChange={(e) => setForm({ ...form, minExperience: Number(e.target.value) })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Type de contrat">
              <select value={form.contractType} onChange={(e) => setForm({ ...form, contractType: e.target.value })} className={inputClass}>
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Vacation">Vacation</option>
                <option value="Remplacement">Remplacement</option>
                <option value="Stage">Stage</option>
              </select>
            </Field>
            <Field label="Horaires de travail">
              <input
                value={form.schedule}
                onChange={(e) => setForm({ ...form, schedule: e.target.value })}
                placeholder="Temps plein, garde, nuit..."
                className={inputClass}
              />
            </Field>
            <Field label="Lieu d'affectation">
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Date souhaitée de début">
              <input
                type="date"
                value={form.desiredStartDate}
                onChange={(e) => setForm({ ...form, desiredStartDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Rémunération / avantages (optionnel)">
              <input
                value={form.compensation}
                onChange={(e) => setForm({ ...form, compensation: e.target.value })}
                placeholder="Ex. Selon grille / à négocier"
                className={inputClass}
              />
            </Field>
            <Field label="Niveau d'urgence">
              <select
                value={form.urgency}
                onChange={(e) => setForm({ ...form, urgency: e.target.value as RecruitmentDoc['urgency'] })}
                className={inputClass}
              >
                <option value="normal">Normale</option>
                <option value="high">Élevée</option>
                <option value="urgent">Urgente</option>
              </select>
            </Field>
          </div>

          <Field label="Qualifications demandées">
            <textarea rows={2} value={form.qualifications} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Compétences requises">
            <textarea rows={2} value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Documents / pièces de référence">
            <input value={form.documentsRef} onChange={(e) => setForm({ ...form, documentsRef: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Observations complémentaires">
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" disabled={saving} className={greenBtnClass}>
              {saving ? 'Enregistrement...' : editing ? 'Mettre à jour' : 'Soumettre la demande'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
