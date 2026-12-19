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
import { Calendar, ExternalLink, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { sendNotification } from '../lib/notifications';
import { isDirectionRole, isHRRole, isRecruitmentRole, STATUS_LABELS } from '../lib/permissions';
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
import type { InterviewDoc, InterviewStatus } from '../types/uem';

const INTERVIEW_STATUSES: { value: InterviewStatus; label: string }[] = [
  { value: 'programme', label: 'Programmé' },
  { value: 'confirme', label: 'Confirmé' },
  { value: 'realise', label: 'Réalisé' },
  { value: 'reporte', label: 'Reporté' },
  { value: 'annule', label: 'Annulé' },
];

const EMPTY_FORM = {
  candidateId: '',
  candidateName: '',
  establishmentOwnerId: '',
  establishmentName: '',
  jobTitle: '',
  scheduledAt: '',
  locationOrLink: 'Siège U.E.M. — Kinshasa',
  participants: '',
  results: '',
  observations: '',
  finalDecision: 'en_attente' as NonNullable<InterviewDoc['finalDecision']>,
  status: 'programme' as InterviewStatus,
};

function isSafeHttpsUrl(val?: string): boolean {
  if (!val) return false;
  try {
    const u = new URL(val.trim());
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const InterviewsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<InterviewDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InterviewDoc | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const hr = isHRRole(profile?.role);
  const canManage = isRecruitmentRole(profile?.role) || profile?.role === 'etablissement';
  const canDelete = isDirectionRole(profile?.role);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const q = hr
        ? query(collection(db, 'interviews'), limit(150))
        : profile.role === 'etablissement'
        ? query(collection(db, 'interviews'), where('establishmentOwnerId', '==', firebaseUser.uid), limit(100))
        : query(collection(db, 'interviews'), where('candidateId', '==', firebaseUser.uid), limit(100));
      const snap = await getDocs(q);
      const data = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as InterviewDoc) }))
        .sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || ''));
      setRows(data);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'interviews');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, hr, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterStatus && r.status !== filterStatus) return false;
      if (!q) return true;
      return [r.candidateName, r.jobTitle, r.establishmentName, r.locationOrLink, r.participants]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, filterStatus]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      establishmentOwnerId: profile?.role === 'etablissement' ? firebaseUser?.uid || '' : '',
      establishmentName: profile?.role === 'etablissement' ? profile.organization || '' : '',
    });
    setModalOpen(true);
  };

  const openEdit = (row: InterviewDoc) => {
    setEditing(row);
    setForm({
      candidateId: row.candidateId || '',
      candidateName: row.candidateName || '',
      establishmentOwnerId: row.establishmentOwnerId || '',
      establishmentName: row.establishmentName || '',
      jobTitle: row.jobTitle || '',
      scheduledAt: row.scheduledAt || '',
      locationOrLink: row.locationOrLink || '',
      participants: row.participants || '',
      results: row.results || '',
      observations: row.observations || '',
      finalDecision: row.finalDecision || 'en_attente',
      status: row.status || 'programme',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        candidateId: form.candidateId.trim() || firebaseUser.uid,
        candidateName: form.candidateName.trim().slice(0, 120),
        establishmentOwnerId: form.establishmentOwnerId.trim() || firebaseUser.uid,
        establishmentName: form.establishmentName.trim().slice(0, 160),
        jobTitle: form.jobTitle.trim().slice(0, 140),
        scheduledAt: form.scheduledAt.trim().slice(0, 40),
        locationOrLink: form.locationOrLink.trim().slice(0, 240),
        participants: form.participants.trim().slice(0, 400),
        results: form.results.trim().slice(0, 1000),
        observations: form.observations.trim().slice(0, 1000),
        finalDecision: form.finalDecision,
        status: form.status,
        updatedAt: serverTimestamp(),
      };

      if (editing?.id) {
        await updateDoc(doc(db, 'interviews', editing.id), payload);
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_ENTRETIEN',
          targetCollection: 'interviews',
          targetId: editing.id,
          summary: `Entretien mis à jour : ${payload.candidateName} (${payload.status})`,
        });
        if (payload.candidateId && payload.candidateId !== firebaseUser.uid) {
          await sendNotification({
            recipientId: payload.candidateId,
            senderId: firebaseUser.uid,
            title: `Entretien mis à jour — ${payload.jobTitle}`,
            body: `Statut : ${STATUS_LABELS[payload.status] || payload.status} · Date : ${payload.scheduledAt.replace('T', ' ')}.`,
          });
        }
        setNotice(`Entretien avec ${payload.candidateName} mis à jour.`);
      } else {
        const id = newDocId('int');
        await setDoc(doc(db, 'interviews', id), {
          ...payload,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'PLANIFICATION_ENTRETIEN',
          targetCollection: 'interviews',
          targetId: id,
          summary: `Entretien planifié : ${payload.candidateName} pour ${payload.jobTitle}`,
        });
        setNotice(`Entretien planifié pour ${payload.candidateName}.`);
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'interviews');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (row: InterviewDoc, status: InterviewStatus) => {
    if (!row.id || !canManage || !firebaseUser) return;
    try {
      await updateDoc(doc(db, 'interviews', row.id), { status, updatedAt: serverTimestamp() });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
      if (row.candidateId && row.candidateId !== firebaseUser.uid) {
        await sendNotification({
          recipientId: row.candidateId,
          senderId: firebaseUser.uid,
          title: `Statut d'entretien : ${STATUS_LABELS[status] || status}`,
          body: `${row.jobTitle} — prévu le ${(row.scheduledAt || '').replace('T', ' ')}.`,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `interviews/${row.id}`);
    }
  };

  const handleDelete = async (row: InterviewDoc) => {
    if (!row.id || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'interviews', row.id));
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `interviews/${row.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Calendrier & gestion des entretiens"
        subtitle="Planification, suivi des participants, comptes rendus et décisions finales humaines."
        action={
          canManage ? (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Planifier un entretien</span>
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
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Candidat, poste, établissement, participants..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className={inputClass}
          aria-label="Filtrer par statut"
        >
          <option value="">Tous les statuts</option>
          {INTERVIEW_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingRows rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun entretien programmé"
          description="Planifiez un entretien depuis le module Candidatures ou via le bouton ci-dessus."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((row) => (
            <article key={row.id} className="border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#2567E8]">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>{(row.scheduledAt || '').replace('T', ' ') || 'Date à préciser'}</span>
                </div>
                <StatusText status={row.status} />
              </div>

              <h3 className="mt-2 font-display text-base font-semibold text-slate-900">
                {row.candidateName}
              </h3>
              <p className="text-xs text-slate-600">
                {row.jobTitle}
                {row.establishmentName ? ` · ${row.establishmentName}` : ''}
              </p>

              <p className="mt-2 text-xs text-slate-700">
                Lieu / lien :{' '}
                {isSafeHttpsUrl(row.locationOrLink) ? (
                  <a
                    href={row.locationOrLink}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1 text-[#2567E8] underline"
                  >
                    <span>Rejoindre la visio</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span>{row.locationOrLink}</span>
                )}
              </p>

              {row.participants && (
                <p className="mt-1 text-xs text-slate-500">Participants : {row.participants}</p>
              )}
              {row.results && (
                <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-700">
                  <strong>Résultat :</strong> {row.results}
                </p>
              )}
              {row.observations && (
                <p className="mt-1 text-xs text-slate-600">{row.observations}</p>
              )}
              {row.finalDecision && row.finalDecision !== 'en_attente' && (
                <p className="mt-2 text-xs font-medium text-slate-800">
                  Décision finale : <StatusText status={row.finalDecision} />
                </p>
              )}

              {canManage && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <select
                    value={row.status}
                    onChange={(e) => void quickStatus(row, e.target.value as InterviewStatus)}
                    className="border border-slate-300 bg-white px-2 py-1 text-xs"
                    aria-label="Statut entretien"
                  >
                    {INTERVIEW_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(row)}
                      className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Modifier / Évaluer</span>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(row)}
                        aria-label="Supprimer l'entretien"
                        className="p-1.5 text-slate-500 hover:text-[#B42318]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        title={editing ? `Entretien — ${editing.candidateName}` : 'Planifier un entretien'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom du candidat" required>
              <input required value={form.candidateName} onChange={(e) => setForm({ ...form, candidateName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Poste concerné" required>
              <input required value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Établissement">
              <input value={form.establishmentName} onChange={(e) => setForm({ ...form, establishmentName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date et heure" required>
              <input type="datetime-local" required value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Lieu ou lien HTTPS" required>
              <input required value={form.locationOrLink} onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as InterviewStatus })} className={inputClass}>
                {INTERVIEW_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Participants">
            <input value={form.participants} onChange={(e) => setForm({ ...form, participants: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Résultats de l'entretien">
            <textarea rows={2} value={form.results} onChange={(e) => setForm({ ...form, results: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Observations">
            <textarea rows={2} value={form.observations} onChange={(e) => setForm({ ...form, observations: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Décision finale (validation humaine)">
            <select
              value={form.finalDecision}
              onChange={(e) =>
                setForm({
                  ...form,
                  finalDecision: e.target.value as NonNullable<InterviewDoc['finalDecision']>,
                })
              }
              className={inputClass}
            >
              <option value="en_attente">En attente</option>
              <option value="retenu">Retenu</option>
              <option value="non_retenu">Non retenu</option>
              <option value="a_revoir">À revoir</option>
            </select>
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" disabled={saving} className={greenBtnClass}>
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
