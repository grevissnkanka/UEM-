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
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Archive, ArchiveRestore, ExternalLink, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType, storage } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { isDirectionRole, isHRRole, STATUS_LABELS } from '../lib/permissions';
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
import type { DocumentCategory, DocumentRecordDoc } from '../types/uem';

const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Contrat de placement',
  'Contrat de collaboration',
  'Contrat de formation',
  'Règlement intérieur',
  "Fiche d'inscription",
  'Lettre administrative',
  'Convention de partenariat',
  "Rapport d'activités",
  'Attestation',
  'Document du personnel',
  'CV',
  'Diplôme',
  'Contrat',
  'Administratif',
  'Autre',
];

export const DocumentsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<DocumentRecordDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadOk, setUploadOk] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    docType: 'Contrat de placement' as DocumentCategory,
    fileRef: '',
    notes: '',
  });

  const canManage = isHRRole(profile?.role);
  const canDeleteAny = isDirectionRole(profile?.role);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const q = canManage
        ? query(collection(db, 'documents'), limit(150))
        : query(collection(db, 'documents'), where('ownerId', '==', firebaseUser.uid), limit(150));
      const snap = await getDocs(q);
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentRecordDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'documents');
    } finally {
      setLoading(false);
    }
  }, [canManage, firebaseUser, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const isArch = Boolean(r.archived);
      if (tab === 'active' && isArch) return false;
      if (tab === 'archived' && !isArch) return false;
      if (filterCategory && r.docType !== filterCategory) return false;
      if (!q) return true;
      return [r.title, r.docType, r.notes, r.fileRef]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, tab, search, filterCategory]);

  const handleStorageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadError(null);
    setUploadOk(null);
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Fichier trop volumineux (maximum 10 Mo).');
      return;
    }
    const allowedExt = /\.(pdf|png|jpe?g|webp|doc|docx)$/i;
    if (!allowedExt.test(file.name)) {
      setUploadError('Formats acceptés : PDF, JPG, PNG, WEBP, DOC, DOCX.');
      return;
    }
    setUploadingFile(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
      const storageRef = ref(storage, `documents/${firebaseUser.uid}/${Date.now()}_${safeName}`);
      await uploadBytes(storageRef, file);
      const downloadUrl = await getDownloadURL(storageRef);
      setForm((prev) => ({
        ...prev,
        title: prev.title || file.name.replace(/\.[^.]+$/, ''),
        fileRef: downloadUrl,
      }));
      setUploadOk(`Fichier téléversé : ${file.name}`);
    } catch {
      setUploadError(
        "Téléversement impossible (vérifiez l'activation de Firebase Storage et les règles storage.rules dans la console). Vous pouvez saisir un lien HTTPS ou une référence manuellement."
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSaving(true);
    const id = newDocId('doc');
    try {
      await setDoc(doc(db, 'documents', id), {
        ownerId: firebaseUser.uid,
        title: form.title.trim().slice(0, 160),
        docType: form.docType,
        fileRef: form.fileRef.trim().slice(0, 500),
        notes: form.notes.trim().slice(0, 600),
        archived: false,
        verificationStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'AJOUT_DOCUMENT',
        targetCollection: 'documents',
        targetId: id,
        summary: `Document ajouté : ${form.title} (${form.docType})`,
      });
      setModalOpen(false);
      setForm({ title: '', docType: 'Contrat de placement', fileRef: '', notes: '' });
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `documents/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (row: DocumentRecordDoc) => {
    if (!row.id || !canManage) return;
    const next = !row.archived;
    try {
      await updateDoc(doc(db, 'documents', row.id), {
        archived: next,
        updatedAt: serverTimestamp(),
      });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, archived: next } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `documents/${row.id}`);
    }
  };

  const updateVerification = async (row: DocumentRecordDoc, status: DocumentRecordDoc['verificationStatus']) => {
    if (!row.id || !canManage) return;
    try {
      await updateDoc(doc(db, 'documents', row.id), {
        verificationStatus: status,
        updatedAt: serverTimestamp(),
      });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, verificationStatus: status } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `documents/${row.id}`);
    }
  };

  const handleDelete = async (row: DocumentRecordDoc) => {
    if (!row.id || !firebaseUser) return;
    if (!canDeleteAny && row.ownerId !== firebaseUser.uid) return;
    try {
      await deleteDoc(doc(db, 'documents', row.id));
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `documents/${row.id}`);
    }
  };

  const printDocSheet = (row: DocumentRecordDoc) => {
    const html = `
      <h1>Fiche documentaire U.E.M.</h1>
      <p class="sub">${escapeHtml(row.docType)}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Intitulé</div><div class="cell-v">${escapeHtml(row.title)}</div></div>
        <div class="row"><div class="cell-k">Catégorie</div><div class="cell-v">${escapeHtml(row.docType)}</div></div>
        <div class="row"><div class="cell-k">Référence / lien</div><div class="cell-v">${escapeHtml(row.fileRef || '—')}</div></div>
        <div class="row"><div class="cell-k">Vérification</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.verificationStatus] || row.verificationStatus)}</div></div>
        <div class="row"><div class="cell-k">Archivage</div><div class="cell-v">${row.archived ? 'Archivé' : 'Actif'}</div></div>
        <div class="row"><div class="cell-k">Date d'enregistrement</div><div class="cell-v">${escapeHtml(formatTimestamp(row.createdAt))}</div></div>
      </div>
      ${row.notes ? `<div class="block"><h2>Notes et résumé</h2><p>${escapeHtml(row.notes)}</p></div>` : ''}
    `;
    printOfficialDocument(`Document UEM - ${row.title}`, html);
  };

  const isSafeUrl = (value?: string) => {
    if (!value) return false;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const activeCount = rows.filter((r) => !r.archived).length;
  const archivedCount = rows.filter((r) => Boolean(r.archived)).length;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Bibliothèque documentaire & archivage"
        subtitle="Contrats, règlements, fiches d'inscription, conventions, rapports, attestations, CV et diplômes."
        action={
          <button type="button" onClick={() => setModalOpen(true)} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            <span>Ajouter un document</span>
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-4 py-1.5 text-xs font-semibold ${
              tab === 'active' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Actifs ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('archived')}
            className={`px-4 py-1.5 text-xs font-semibold ${
              tab === 'archived' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            Archivés ({archivedCount})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un document..."
              className={`${inputClass} w-56 pl-9`}
            />
          </div>
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className={`${inputClass} w-56`}
            aria-label="Filtrer par catégorie"
          >
            <option value="">Toutes catégories</option>
            {DOCUMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={tab === 'archived' ? 'Aucun document archivé' : 'Aucun document enregistré'}
          description={
            tab === 'archived'
              ? 'Les documents archivés par la direction ou les RH apparaîtront ici.'
              : 'Ajoutez vos contrats, CV, diplômes, lettres administratives ou rapports d’activités.'
          }
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Intitulé</th>
                <th className="px-4 py-3">Catégorie</th>
                <th className="px-4 py-3">Référence</th>
                <th className="px-4 py-3">Ajouté le</th>
                <th className="px-4 py-3">Vérification</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.title}</p>
                    {row.notes && <p className="line-clamp-1 text-xs text-slate-500">{row.notes}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">{row.docType}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {isSafeUrl(row.fileRef) ? (
                      <a
                        href={row.fileRef}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#2567E8] hover:underline"
                      >
                        <span>Consulter</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="font-mono">{row.fileRef || '—'}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">
                    {formatTimestamp(row.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    {canManage ? (
                      <select
                        value={row.verificationStatus}
                        onChange={(e) =>
                          void updateVerification(row, e.target.value as DocumentRecordDoc['verificationStatus'])
                        }
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Statut de vérification"
                      >
                        <option value="pending">En attente</option>
                        <option value="verified">Vérifié</option>
                        <option value="rejected">Refusé</option>
                      </select>
                    ) : (
                      <StatusText status={row.verificationStatus} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => printDocSheet(row)}
                        title="Imprimer la fiche"
                        className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => void toggleArchive(row)}
                          title={row.archived ? 'Restaurer' : 'Archiver'}
                          className="p-1.5 text-slate-600 hover:text-[#088A26]"
                        >
                          {row.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                        </button>
                      )}
                      {(canDeleteAny || row.ownerId === firebaseUser?.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(row)}
                          aria-label="Supprimer le document"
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

      <ModalDialog open={modalOpen} title="Ajouter un document à la bibliothèque" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Intitulé du document" required>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Catégorie" required>
            <select
              value={form.docType}
              onChange={(e) => setForm({ ...form, docType: e.target.value as DocumentCategory })}
              className={inputClass}
            >
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-2 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploadingFile ? 'Téléversement...' : 'Téléverser vers Firebase Storage'}</span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                onChange={(e) => void handleStorageUpload(e)}
                disabled={uploadingFile}
                className="sr-only"
              />
            </label>
            <p className="mt-1 text-[11px] text-slate-500">PDF, image ou Word — maximum 10 Mo.</p>
            {uploadOk && <p className="mt-1 text-xs font-medium text-[#088A26]">{uploadOk}</p>}
            {uploadError && <p className="mt-1 text-xs text-[#B42318]">{uploadError}</p>}
          </div>
          <Field label="Lien sécurisé / référence de classement">
            <input
              value={form.fileRef}
              onChange={(e) => setForm({ ...form, fileRef: e.target.value })}
              placeholder="https://... ou N° dossier physique"
              className={inputClass}
            />
          </Field>
          <Field label="Notes / résumé du contenu">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
            />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" disabled={saving} className={greenBtnClass}>
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
