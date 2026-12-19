import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Eye, History, Search, Users, X } from 'lucide-react';
import {
  db,
  formatDateTime,
  formatTimestamp,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { logAudit } from '../lib/audit';
import {
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_LIST,
  ADMIN_ROLE_LIST,
  isAccountRestricted,
  isDirectionRole,
  isSuperAdminRole,
  ROLE_LABELS,
  statusColorClass,
} from '../lib/permissions';
import { useAuth } from '../contexts/AuthContext';
import {
  EmptyState,
  Field,
  greenBtnClass,
  inputClass,
  LoadingRows,
  secondaryBtnClass,
  SectionHeader,
} from '../components/ui/DataPrimitives';
import type {
  AccountStatus,
  AuditLogDoc,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../types/uem';

const SENSITIVE_ACTIONS = new Set([
  'CONNEXION',
  'DECONNEXION',
  'INSCRIPTION_COMPTE',
  'INITIALISATION_SUPER_ADMIN',
  'CHANGEMENT_ROLE',
  'CHANGEMENT_STATUT_COMPTE',
  'MISE_A_JOUR_UTILISATEUR',
  'MODIFICATION_MOT_DE_PASSE',
  'VERIFICATION_EMAIL_ENVOYEE',
]);

export const UsersAdminModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [tab, setTab] = useState<'users' | 'logs'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<AuditLogDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Detail modal
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [selectedPrivate, setSelectedPrivate] = useState<UserPrivateInfo | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editOrganization, setEditOrganization] = useState('');
  const [savingDetail, setSavingDetail] = useState(false);

  const canManageRoles = isSuperAdminRole(profile?.role);
  const canManageStatus = isDirectionRole(profile?.role);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(200)));
      const list = snap.docs.map((d) => d.data() as UserProfile);
      list.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
      setUsers(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    if (!canManageStatus) return;
    setLogsLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150))
      );
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as AuditLogDoc) }))
        .filter((l) => l.targetCollection === 'users' || SENSITIVE_ACTIONS.has(l.action));
      setLogs(rows);
    } catch {
      setLogs([]);
    } finally {
      setLogsLoading(false);
    }
  }, [canManageStatus]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (tab === 'logs') {
      void loadLogs();
    }
  }, [tab, loadLogs]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        (u.uemCode || '').toLowerCase().includes(q) ||
        (u.organization || '').toLowerCase().includes(q) ||
        (u.jobTitle || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const stats = useMemo(() => {
    let activeOrVerified = 0;
    let pending = 0;
    let restricted = 0;
    for (const u of users) {
      if (u.status === 'active' || u.status === 'verified') activeOrVerified += 1;
      else if (u.status === 'pending') pending += 1;
      else if (isAccountRestricted(u.status)) restricted += 1;
    }
    return { total: users.length, activeOrVerified, pending, restricted };
  }, [users]);

  const openDetails = async (target: UserProfile) => {
    setSelectedUser(target);
    setSelectedPrivate(null);
    setEditDisplayName(target.displayName || '');
    setEditJobTitle(target.jobTitle || '');
    setEditOrganization(target.organization || '');
    if (canManageStatus) {
      try {
        const privSnap = await getDoc(doc(db, 'users', target.uid, 'private', 'info'));
        if (privSnap.exists()) {
          setSelectedPrivate(privSnap.data() as UserPrivateInfo);
        }
      } catch {
        setSelectedPrivate(null);
      }
    }
  };

  const changeRole = async (target: UserProfile, nextRole: UserRole) => {
    if (!firebaseUser || !profile || !canManageRoles) return;
    setNotice(null);
    setErrorMsg(null);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      if (ADMIN_ROLE_LIST.includes(nextRole)) {
        await setDoc(doc(db, 'admins', target.uid), {
          uid: target.uid,
          role: nextRole,
          active: true,
          grantedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        try {
          await deleteDoc(doc(db, 'admins', target.uid));
        } catch {
          // Ignore if no admin record existed
        }
      }
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'CHANGEMENT_ROLE',
        targetCollection: 'users',
        targetId: target.uid,
        summary: `Rôle de ${target.displayName} modifié en ${ROLE_LABELS[nextRole]}`,
      });
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u)));
      setSelectedUser((prev) => (prev?.uid === target.uid ? { ...prev, role: nextRole } : prev));
      setNotice(`Rôle de ${target.displayName} mis à jour : ${ROLE_LABELS[nextRole]}.`);
    } catch (error) {
      setErrorMsg('Impossible de modifier ce rôle.');
      handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const changeStatus = async (target: UserProfile, status: AccountStatus) => {
    if (!firebaseUser || !profile || !canManageStatus) return;
    if (!canManageRoles && target.role === 'super_admin') {
      setErrorMsg("Seul un Administrateur général peut modifier le statut d'un Administrateur général.");
      return;
    }
    setNotice(null);
    setErrorMsg(null);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        status,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'CHANGEMENT_STATUT_COMPTE',
        targetCollection: 'users',
        targetId: target.uid,
        summary: `Statut de ${target.displayName} passé à « ${ACCOUNT_STATUS_LABELS[status]} »`,
      });
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, status } : u)));
      setSelectedUser((prev) => (prev?.uid === target.uid ? { ...prev, status } : prev));
      setNotice(`Statut de ${target.displayName} mis à jour : ${ACCOUNT_STATUS_LABELS[status]}.`);
    } catch (error) {
      setErrorMsg('Impossible de modifier le statut de ce compte.');
      handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const saveUserDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !selectedUser || !canManageRoles) return;
    setSavingDetail(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const cleanName = editDisplayName.trim().slice(0, 120);
      if (cleanName.length < 2) {
        setErrorMsg('Le nom complet doit comporter au moins 2 caractères.');
        setSavingDetail(false);
        return;
      }
      const patch: Record<string, unknown> = {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      };
      if (editJobTitle.trim()) patch.jobTitle = editJobTitle.trim().slice(0, 100);
      if (editOrganization.trim()) patch.organization = editOrganization.trim().slice(0, 160);

      await updateDoc(doc(db, 'users', selectedUser.uid), patch);
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'MISE_A_JOUR_UTILISATEUR',
        targetCollection: 'users',
        targetId: selectedUser.uid,
        summary: `Informations mises à jour pour ${cleanName}`,
      });
      const updated: UserProfile = {
        ...selectedUser,
        displayName: cleanName,
        jobTitle: editJobTitle.trim() || selectedUser.jobTitle,
        organization: editOrganization.trim() || selectedUser.organization,
      };
      setUsers((prev) => prev.map((u) => (u.uid === selectedUser.uid ? updated : u)));
      setSelectedUser(updated);
      setNotice(`Fiche utilisateur mise à jour pour ${cleanName}.`);
    } catch (error) {
      setErrorMsg("Impossible d'enregistrer les modifications.");
      handleFirestoreError(error, OperationType.UPDATE, `users/${selectedUser.uid}`);
    } finally {
      setSavingDetail(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Utilisateurs & gestion des autorisations"
        subtitle="Supervision des comptes, validation, suspension et attribution centralisée des rôles (RBAC)."
      />

      {/* Quick stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total comptes</p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">{stats.total}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Actifs / Vérifiés</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#088A26] tabular-nums">{stats.activeOrVerified}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">En attente</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#2567E8] tabular-nums">{stats.pending}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Suspendus / Bloqués</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#B42318] tabular-nums">{stats.restricted}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-2">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
            tab === 'users'
              ? 'border-[#2567E8] text-[#2567E8]'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Comptes utilisateurs</span>
        </button>
        {canManageStatus && (
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              tab === 'logs'
                ? 'border-[#088A26] text-[#088A26]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Historique des actions sensibles</span>
          </button>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}
      {errorMsg && (
        <p className="border border-[#B42318]/30 bg-red-50 px-4 py-2 text-xs font-medium text-[#B42318]">
          {errorMsg}
        </p>
      )}

      {tab === 'users' ? (
        <div className="space-y-4">
          {/* Search and filters */}
          <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher nom, code U.E.M., organisation..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filtrer par rôle"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className={inputClass}
            >
              <option value="all">Tous les rôles</option>
              {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={inputClass}
            >
              <option value="all">Tous les statuts</option>
              {ACCOUNT_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {ACCOUNT_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <LoadingRows rows={5} />
          ) : filteredUsers.length === 0 ? (
            <EmptyState
              title="Aucun compte correspondant"
              description="Ajustez vos filtres ou attendez de nouvelles inscriptions."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Utilisateur</th>
                    <th className="px-4 py-3">Organisation / Fonction</th>
                    <th className="px-4 py-3">Rôle</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3">Dernière connexion</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{u.displayName}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {u.uemCode || u.uid}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p>{u.organization || '—'}</p>
                        {u.jobTitle && <p className="text-slate-500">{u.jobTitle}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-800">{ROLE_LABELS[u.role]}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold ${statusColorClass(u.status)}`}>
                          {ACCOUNT_STATUS_LABELS[u.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-600">
                        {formatDateTime(u.lastLoginAt || u.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void openDetails(u)}
                            className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Détails</span>
                          </button>
                          {canManageRoles && (
                            <select
                              aria-label={`Changer le rôle de ${u.displayName}`}
                              value={u.role}
                              onChange={(e) => void changeRole(u, e.target.value as UserRole)}
                              className="border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          )}
                          {canManageStatus && (canManageRoles || u.role !== 'super_admin') && (
                            <select
                              aria-label={`Changer le statut de ${u.displayName}`}
                              value={u.status}
                              onChange={(e) => void changeStatus(u, e.target.value as AccountStatus)}
                              className="border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              {ACCOUNT_STATUS_LIST.map((st) => (
                                <option key={st} value={st}>
                                  {ACCOUNT_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div>
          {logsLoading ? (
            <LoadingRows rows={5} />
          ) : logs.length === 0 ? (
            <EmptyState
              title="Aucun événement d'audit"
              description="Les connexions, inscriptions, changements de rôle et suspensions seront consignés ici."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Date & heure</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Rôle acteur</th>
                    <th className="px-4 py-3">Détail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {logs.map((log, i) => (
                    <tr key={log.id || i}>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#2567E8]">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {ROLE_LABELS[log.actorRole as UserRole] || log.actorRole}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-800">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* User Detail / Edit Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Détails du compte utilisateur"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {selectedUser.displayName}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {selectedUser.uemCode || 'Sans code U.E.M.'} · UID : {selectedUser.uid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                aria-label="Fermer"
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-slate-500">Rôle actuel</p>
                <p className="font-semibold text-slate-900">{ROLE_LABELS[selectedUser.role]}</p>
              </div>
              <div>
                <p className="text-slate-500">Statut</p>
                <p className={`font-semibold ${statusColorClass(selectedUser.status)}`}>
                  {ACCOUNT_STATUS_LABELS[selectedUser.status]}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Date de création</p>
                <p className="font-mono text-slate-800">{formatTimestamp(selectedUser.createdAt)}</p>
              </div>
              <div>
                <p className="text-slate-500">Dernière connexion</p>
                <p className="font-mono text-slate-800">{formatDateTime(selectedUser.lastLoginAt)}</p>
              </div>
              {selectedPrivate && (
                <>
                  <div>
                    <p className="text-slate-500">E-mail privé</p>
                    <p className="font-mono text-slate-800">{selectedPrivate.email || '—'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Téléphone / Ville</p>
                    <p className="text-slate-800">
                      {[selectedPrivate.phone, selectedPrivate.city].filter(Boolean).join(' · ') || '—'}
                    </p>
                  </div>
                </>
              )}
            </div>

            {canManageRoles ? (
              <form onSubmit={saveUserDetails} className="mt-5 space-y-4">
                <p className="text-xs font-semibold text-slate-800">
                  Modifier les informations autorisées
                </p>
                <Field label="Nom complet" required>
                  <input
                    required
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fonction / Profession">
                    <input
                      value={editJobTitle}
                      onChange={(e) => setEditJobTitle(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Organisation">
                    <input
                      value={editOrganization}
                      onChange={(e) => setEditOrganization(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
                  <button type="button" onClick={() => setSelectedUser(null)} className={secondaryBtnClass}>
                    Fermer
                  </button>
                  <button type="submit" disabled={savingDetail} className={greenBtnClass}>
                    {savingDetail ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-5 flex justify-end">
                <button type="button" onClick={() => setSelectedUser(null)} className={secondaryBtnClass}>
                  Fermer
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
