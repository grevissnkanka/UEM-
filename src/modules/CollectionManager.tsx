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
  type QueryConstraint,
} from 'firebase/firestore';
import { Plus, Search, Trash2 } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { STATUS_LABELS } from '../lib/permissions';
import { useAuth } from '../contexts/AuthContext';
import {
  EmptyState,
  Field,
  inputClass,
  LoadingRows,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
  SectionHeader,
  StatusText,
} from '../components/ui/DataPrimitives';

export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'select' | 'date';
  required?: boolean;
  options?: { value: string; label: string }[];
  placeholder?: string;
  maxLength?: number;
}

export interface ColumnDef {
  key: string;
  label: string;
  type?: 'text' | 'status' | 'date' | 'number';
}

interface CollectionManagerProps {
  title: string;
  subtitle: string;
  collectionName: string;
  idPrefix: string;
  columns: ColumnDef[];
  fields: FieldDef[];
  queryConstraints?: QueryConstraint[];
  canCreate?: boolean;
  createLabel?: string;
  canDelete?: boolean;
  statusOptions?: string[];
  buildCreatePayload?: (
    values: Record<string, string | number>,
    uid: string,
    displayName: string
  ) => Record<string, unknown>;
}

export const CollectionManager: React.FC<CollectionManagerProps> = ({
  title,
  subtitle,
  collectionName,
  idPrefix,
  columns,
  fields,
  queryConstraints,
  canCreate = true,
  createLabel = 'Ajouter',
  canDelete = false,
  statusOptions,
  buildCreatePayload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<Array<Record<string, unknown> & { id: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string | number>>({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRows = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const constraints = queryConstraints ? [...queryConstraints, limit(100)] : [limit(100)];
      const q = query(collection(db, collectionName), ...constraints);
      const snap = await getDocs(q);
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    } finally {
      setLoading(false);
    }
  }, [collectionName, firebaseUser, queryConstraints]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter && row.verificationStatus !== statusFilter) {
        return false;
      }
      if (!search.trim()) return true;
      const needle = search.toLowerCase();
      return Object.values(row).some((val) =>
        typeof val === 'string' ? val.toLowerCase().includes(needle) : false
      );
    });
  }, [rows, search, statusFilter]);

  const openCreate = () => {
    const initial: Record<string, string | number> = {};
    fields.forEach((f) => {
      if (f.type === 'select' && f.options?.length) initial[f.key] = f.options[0].value;
      else if (f.type === 'number') initial[f.key] = 1;
      else initial[f.key] = '';
    });
    setValues(initial);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const id = newDocId(idPrefix);
      const base = buildCreatePayload
        ? buildCreatePayload(values, firebaseUser.uid, profile.displayName)
        : { ...values };
      await setDoc(doc(db, collectionName, id), {
        ...base,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: `CREATION_${collectionName.toUpperCase()}`,
        targetCollection: collectionName,
        targetId: id,
        summary: `Nouvel enregistrement créé dans ${collectionName}`,
      });
      setModalOpen(false);
      await loadRows();
    } catch (error) {
      setErrorMsg('Enregistrement refusé. Vérifiez les champs obligatoires et vos permissions.');
      console.error(error);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (rowId: string, fieldName: string, nextStatus: string) => {
    if (!firebaseUser || !profile) return;
    try {
      await updateDoc(doc(db, collectionName, rowId), {
        [fieldName]: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: `STATUT_${collectionName.toUpperCase()}`,
        targetCollection: collectionName,
        targetId: rowId,
        summary: `Statut mis à jour vers ${nextStatus}`,
      });
      setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, [fieldName]: nextStatus } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${rowId}`);
    }
  };

  const handleDelete = async (rowId: string) => {
    if (!firebaseUser || !profile) return;
    try {
      await deleteDoc(doc(db, collectionName, rowId));
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: `SUPPRESSION_${collectionName.toUpperCase()}`,
        targetCollection: collectionName,
        targetId: rowId,
        summary: `Suppression dans ${collectionName}`,
      });
      setRows((prev) => prev.filter((r) => r.id !== rowId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${rowId}`);
    }
  };

  const statusFieldKey = columns.find((c) => c.type === 'status')?.key || 'status';

  return (
    <div>
      <SectionHeader
        title={title}
        subtitle={subtitle}
        action={
          canCreate ? (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{createLabel}</span>
            </button>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher..."
            className="w-full border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-[#2567E8] focus:outline-none focus:ring-2 focus:ring-[#2567E8]/20"
          />
        </div>
        {statusOptions && statusOptions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium ${
                statusFilter === 'all' ? 'bg-[#2567E8] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tous
            </button>
            {statusOptions.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`whitespace-nowrap px-2.5 py-1 text-xs font-medium ${
                  statusFilter === st ? 'bg-[#2567E8] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {STATUS_LABELS[st] || st}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun enregistrement trouvé"
          description="Aucun élément ne correspond actuellement à cette vue dans Cloud Firestore."
          action={
            canCreate ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{createLabel}</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                {columns.map((col) => (
                  <th key={col.key} className="px-4 py-3 whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
                {(statusOptions || canDelete) && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  {columns.map((col) => {
                    const val = row[col.key];
                    if (col.type === 'status') {
                      return (
                        <td key={col.key} className="px-4 py-3 whitespace-nowrap">
                          <StatusText status={String(val || '')} />
                        </td>
                      );
                    }
                    if (col.type === 'date') {
                      return (
                        <td key={col.key} className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {formatTimestamp(val)}
                        </td>
                      );
                    }
                    if (col.type === 'number') {
                      return (
                        <td key={col.key} className="px-4 py-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {val !== undefined && val !== null ? String(val) : '—'}
                        </td>
                      );
                    }
                    return (
                      <td key={col.key} className="max-w-[260px] truncate px-4 py-3 text-slate-800">
                        {val !== undefined && val !== null && String(val) !== '' ? String(val) : '—'}
                      </td>
                    );
                  })}
                  {(statusOptions || canDelete) && (
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {statusOptions && (
                          <select
                            aria-label="Changer le statut"
                            value={String(row[statusFieldKey] || statusOptions[0])}
                            onChange={(e) => void handleStatusChange(row.id, statusFieldKey, e.target.value)}
                            className="border border-slate-300 bg-white px-2 py-1 text-xs focus:border-[#2567E8] focus:outline-none"
                          >
                            {statusOptions.map((st) => (
                              <option key={st} value={st}>
                                {STATUS_LABELS[st] || st}
                              </option>
                            ))}
                          </select>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(row.id)}
                            aria-label="Supprimer"
                            className="p-1.5 text-slate-500 transition-colors hover:text-[#B42318]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog open={modalOpen} title={`${createLabel} — ${title}`} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <div key={field.key} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
                <Field label={field.label} required={field.required}>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={3}
                      required={field.required}
                      maxLength={field.maxLength}
                      value={String(values[field.key] ?? '')}
                      onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                      placeholder={field.placeholder}
                      className={inputClass}
                    />
                  ) : field.type === 'select' ? (
                    <select
                      required={field.required}
                      value={String(values[field.key] ?? '')}
                      onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                      className={inputClass}
                    >
                      {field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type}
                      required={field.required}
                      maxLength={field.maxLength}
                      value={String(values[field.key] ?? '')}
                      onChange={(e) =>
                        setValues({
                          ...values,
                          [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value,
                        })
                      }
                      placeholder={field.placeholder}
                      className={inputClass}
                    />
                  )}
                </Field>
              </div>
            ))}
          </div>
          {errorMsg && (
            <p className="border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
              {errorMsg}
            </p>
          )}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

// Convenience export to avoid unused import warnings in callers
export { where };
