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
import {
  AlertTriangle,
  Banknote,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { sendNotification } from '../lib/notifications';
import {
  isDirectionRole,
  isFinanceRole,
  isHRRole,
  isRecruitmentRole,
  STATUS_LABELS,
} from '../lib/permissions';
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
import {
  generateUemCode,
  type FollowUpDoc,
  type FollowUpType,
  type PlacementDoc,
  type PlacementStatus,
  type ReplacementDoc,
  type ReplacementStatus,
} from '../types/uem';

const PLACEMENT_STATUSES: { value: PlacementStatus; label: string }[] = [
  { value: 'en_preparation', label: 'En préparation' },
  { value: 'en_attente_validation', label: 'En attente de validation' },
  { value: 'placement_confirme', label: 'Placement confirmé' },
  { value: 'attente_prise_service', label: 'En attente de prise de service' },
  { value: 'en_activite', label: 'En activité' },
  { value: 'suspendu', label: 'Suspendu' },
  { value: 'termine', label: 'Terminé' },
  { value: 'remplacement_necessaire', label: 'Remplacement nécessaire' },
];

const FOLLOW_UP_TYPES: { value: FollowUpType; label: string }[] = [
  { value: 'prise_de_service', label: 'Prise de service' },
  { value: 'evaluation_integration', label: "Évaluation d'intégration" },
  { value: 'contact_professionnel', label: 'Contact professionnel' },
  { value: 'contact_etablissement', label: 'Contact établissement' },
  { value: 'signalement_difficulte', label: 'Signalement de difficulté' },
  { value: 'rapport_administratif', label: 'Rapport administratif' },
];

const EMPTY_PLACEMENT_FORM = {
  professionalId: '',
  professionalName: '',
  establishmentOwnerId: '',
  establishmentName: '',
  recruitmentRef: '',
  roleTitle: '',
  functionTitle: '',
  contractType: 'CDD',
  selectionDate: new Date().toISOString().slice(0, 10),
  startDate: new Date().toISOString().slice(0, 10),
  endDate: '',
  supervisorName: '',
  agreedConditions: '',
  documentsRef: '',
  status: 'placement_confirme' as PlacementStatus,
  notes: '',
};

const EMPTY_FOLLOW_UP_FORM = {
  placementId: '',
  followUpType: 'prise_de_service' as FollowUpType,
  followUpDate: new Date().toISOString().slice(0, 10),
  nextFollowUpDate: '',
  satisfactionScore: 15,
  difficulties: '',
  observations: '',
  status: 'realise' as FollowUpDoc['status'],
};

export const PlacementsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [tab, setTab] = useState<'placements' | 'follow_ups'>('placements');
  const [rows, setRows] = useState<PlacementDoc[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PlacementDoc | null>(null);
  const [form, setForm] = useState(EMPTY_PLACEMENT_FORM);

  const [followModalOpen, setFollowModalOpen] = useState(false);
  const [followForm, setFollowForm] = useState(EMPTY_FOLLOW_UP_FORM);

  // Finance 15% shortcut (ONLY visible/usable by finance & direction)
  const [contribTarget, setContribTarget] = useState<PlacementDoc | null>(null);
  const [contribSalary, setContribSalary] = useState('');
  const [contribCurrency, setContribCurrency] = useState<'USD' | 'CDF'>('USD');
  const [contribNotes, setContribNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const hr = isHRRole(profile?.role);
  const canFinance = isFinanceRole(profile?.role);
  const canManage = isRecruitmentRole(profile?.role);
  const canDelete = isDirectionRole(profile?.role);
  const todayStr = new Date().toISOString().slice(0, 10);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const plcQ =
        hr || canFinance
          ? query(collection(db, 'placements'), limit(150))
          : profile.role === 'etablissement'
          ? query(collection(db, 'placements'), where('establishmentOwnerId', '==', firebaseUser.uid), limit(100))
          : query(collection(db, 'placements'), where('professionalId', '==', firebaseUser.uid), limit(100));

      const plcSnap = await getDocs(plcQ);
      setRows(plcSnap.docs.map((d) => ({ id: d.id, ...(d.data() as PlacementDoc) })));

      if (hr || profile.role === 'etablissement' || profile.role === 'professionnel') {
        const fuQ = hr
          ? query(collection(db, 'follow_ups'), limit(150))
          : profile.role === 'etablissement'
          ? query(collection(db, 'follow_ups'), where('establishmentOwnerId', '==', firebaseUser.uid), limit(100))
          : query(collection(db, 'follow_ups'), where('professionalId', '==', firebaseUser.uid), limit(100));
        const fuSnap = await getDocs(fuQ);
        setFollowUps(fuSnap.docs.map((d) => ({ id: d.id, ...(d.data() as FollowUpDoc) })));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'placements');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, hr, canFinance, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterStatus && r.status !== filterStatus) return false;
      if (!q) return true;
      return [r.reference, r.professionalName, r.establishmentName, r.roleTitle, r.recruitmentRef]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, filterStatus]);

  const overdueFollowUpsCount = useMemo(
    () =>
      followUps.filter(
        (f) => f.nextFollowUpDate && f.nextFollowUpDate < todayStr && f.status !== 'realise'
      ).length,
    [followUps, todayStr]
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_PLACEMENT_FORM);
    setModalOpen(true);
  };

  const openEdit = (row: PlacementDoc) => {
    setEditing(row);
    setForm({
      professionalId: row.professionalId || '',
      professionalName: row.professionalName || '',
      establishmentOwnerId: row.establishmentOwnerId || '',
      establishmentName: row.establishmentName || '',
      recruitmentRef: row.recruitmentRef || '',
      roleTitle: row.roleTitle || '',
      functionTitle: row.functionTitle || row.roleTitle || '',
      contractType: row.contractType || 'CDD',
      selectionDate: row.selectionDate || '',
      startDate: row.startDate || '',
      endDate: row.endDate || '',
      supervisorName: row.supervisorName || '',
      agreedConditions: row.agreedConditions || '',
      documentsRef: row.documentsRef || '',
      status: row.status || 'placement_confirme',
      notes: row.notes || '',
    });
    setModalOpen(true);
  };

  const handleSavePlacement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        professionalId: form.professionalId.trim() || firebaseUser.uid,
        professionalName: form.professionalName.trim().slice(0, 120),
        establishmentOwnerId: form.establishmentOwnerId.trim() || firebaseUser.uid,
        establishmentName: form.establishmentName.trim().slice(0, 160),
        recruitmentRef: form.recruitmentRef.trim().slice(0, 60),
        roleTitle: form.roleTitle.trim().slice(0, 140),
        functionTitle: (form.functionTitle.trim() || form.roleTitle.trim()).slice(0, 140),
        contractType: form.contractType.trim().slice(0, 60),
        selectionDate: form.selectionDate.trim().slice(0, 30),
        startDate: form.startDate.trim().slice(0, 30),
        endDate: form.endDate.trim().slice(0, 30),
        supervisorName: form.supervisorName.trim().slice(0, 120),
        agreedConditions: form.agreedConditions.trim().slice(0, 1000),
        documentsRef: form.documentsRef.trim().slice(0, 800),
        status: form.status,
        notes: form.notes.trim().slice(0, 1500),
        updatedAt: serverTimestamp(),
      };
      if (editing?.id) {
        const reference = editing.reference || generateUemCode('PLC');
        await updateDoc(doc(db, 'placements', editing.id), { ...payload, reference });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_PLACEMENT',
          targetCollection: 'placements',
          targetId: editing.id,
          summary: `Placement ${reference} modifié : ${payload.professionalName}`,
        });
        setNotice(`Placement ${reference} mis à jour.`);
      } else {
        const id = newDocId('plc');
        const reference = generateUemCode('PLC');
        await setDoc(doc(db, 'placements', id), {
          reference,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'CREATION_PLACEMENT',
          targetCollection: 'placements',
          targetId: id,
          summary: `Placement ${reference} créé : ${payload.professionalName} → ${payload.establishmentName}`,
        });
        setNotice(`Placement enregistré sous la référence ${reference}.`);
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'placements');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (row: PlacementDoc, status: PlacementStatus) => {
    if (!row.id || !canManage || !firebaseUser) return;
    try {
      await updateDoc(doc(db, 'placements', row.id), { status, updatedAt: serverTimestamp() });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `placements/${row.id}`);
    }
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !followForm.placementId) return;
    const plc = rows.find((r) => r.id === followForm.placementId);
    if (!plc?.id) return;
    setSaving(true);
    try {
      const id = newDocId('fu');
      await setDoc(doc(db, 'follow_ups', id), {
        placementId: plc.id,
        placementRef: plc.reference || '',
        professionalId: plc.professionalId,
        professionalName: plc.professionalName,
        establishmentOwnerId: plc.establishmentOwnerId,
        establishmentName: plc.establishmentName,
        followUpType: followForm.followUpType,
        followUpDate: followForm.followUpDate,
        nextFollowUpDate: followForm.nextFollowUpDate,
        satisfactionScore: Math.max(0, Math.min(20, Number(followForm.satisfactionScore) || 0)),
        difficulties: followForm.difficulties.trim().slice(0, 1000),
        observations: followForm.observations.trim().slice(0, 1500),
        status: followForm.status,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'SUIVI_POST_PLACEMENT',
        targetCollection: 'follow_ups',
        targetId: id,
        summary: `Suivi enregistré pour ${plc.professionalName} (${plc.reference || plc.id})`,
      });
      setFollowModalOpen(false);
      setFollowForm(EMPTY_FOLLOW_UP_FORM);
      setNotice(`Suivi post-placement enregistré pour ${plc.professionalName}.`);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'follow_ups');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canFinance || !firebaseUser || !profile || !contribTarget) return;
    const netSalary = Math.max(0, Number(contribSalary) || 0);
    if (netSalary <= 0) return;
    const monthly = Math.round(netSalary * 0.15 * 100) / 100;
    const total = Math.round(monthly * 6 * 100) / 100;
    const id = newDocId('ctr');
    try {
      await setDoc(doc(db, 'placementContributions', id), {
        recordedBy: firebaseUser.uid,
        professionalName: contribTarget.professionalName,
        establishmentName: contribTarget.establishmentName,
        netSalary,
        currency: contribCurrency,
        monthlyContribution: monthly,
        totalSixMonths: total,
        monthsPaid: 0,
        startDate: contribTarget.startDate || todayStr,
        status: 'active',
        notes: `${contribNotes.trim()} [Réf. placement : ${contribTarget.reference || contribTarget.id}]`.slice(0, 600),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'CREATION_CONTRIBUTION_15',
        targetCollection: 'placementContributions',
        targetId: id,
        summary: `Contribution 15% créée depuis placement ${contribTarget.reference || ''}`,
      });
      setContribTarget(null);
      setContribSalary('');
      setContribNotes('');
      setNotice(`Contribution 15% × 6 mois enregistrée dans Finance pour ${contribTarget.professionalName}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'placementContributions');
    }
  };

  const printPlacementSheet = (row: PlacementDoc) => {
    const html = `
      <h1>Fiche officielle de placement médical</h1>
      <p class="sub">Référence : ${escapeHtml(row.reference || row.id || '—')}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Professionnel placé</div><div class="cell-v">${escapeHtml(row.professionalName)}</div></div>
        <div class="row"><div class="cell-k">Établissement d'accueil</div><div class="cell-v">${escapeHtml(row.establishmentName)}</div></div>
        <div class="row"><div class="cell-k">Poste / Fonction</div><div class="cell-v">${escapeHtml(row.functionTitle || row.roleTitle)}</div></div>
        <div class="row"><div class="cell-k">Type de contrat</div><div class="cell-v">${escapeHtml(row.contractType || '—')}</div></div>
        <div class="row"><div class="cell-k">Réf. demande recrutement</div><div class="cell-v">${escapeHtml(row.recruitmentRef || '—')}</div></div>
        <div class="row"><div class="cell-k">Date de sélection</div><div class="cell-v">${escapeHtml(row.selectionDate || '—')}</div></div>
        <div class="row"><div class="cell-k">Date de prise de service</div><div class="cell-v">${escapeHtml(row.startDate)}</div></div>
        <div class="row"><div class="cell-k">Date de fin (si CDD)</div><div class="cell-v">${escapeHtml(row.endDate || 'Indéterminée')}</div></div>
        <div class="row"><div class="cell-k">Superviseur / Référent</div><div class="cell-v">${escapeHtml(row.supervisorName || '—')}</div></div>
        <div class="row"><div class="cell-k">Statut du placement</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.status] || row.status)}</div></div>
      </div>
      ${row.agreedConditions ? `<div class="block"><h2>Conditions convenues</h2><p>${escapeHtml(row.agreedConditions)}</p></div>` : ''}
      ${row.notes ? `<div class="block"><h2>Observations</h2><p>${escapeHtml(row.notes)}</p></div>` : ''}
      <div class="sig">
        <div>Le Professionnel</div>
        <div>L'Établissement d'accueil</div>
        <div>Direction U.E.M.</div>
      </div>
    `;
    printOfficialDocument(`Fiche Placement - ${row.reference || row.professionalName}`, html);
  };

  const printFollowUpReport = (fu: FollowUpDoc) => {
    const html = `
      <h1>Rapport de suivi post-placement</h1>
      <p class="sub">Placement : ${escapeHtml(fu.placementRef || fu.placementId)}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Professionnel</div><div class="cell-v">${escapeHtml(fu.professionalName)}</div></div>
        <div class="row"><div class="cell-k">Établissement</div><div class="cell-v">${escapeHtml(fu.establishmentName)}</div></div>
        <div class="row"><div class="cell-k">Type de suivi</div><div class="cell-v">${escapeHtml(FOLLOW_UP_TYPES.find((t) => t.value === fu.followUpType)?.label || fu.followUpType)}</div></div>
        <div class="row"><div class="cell-k">Date du suivi</div><div class="cell-v">${escapeHtml(fu.followUpDate)}</div></div>
        <div class="row"><div class="cell-k">Prochain suivi prévu</div><div class="cell-v">${escapeHtml(fu.nextFollowUpDate || '—')}</div></div>
        <div class="row"><div class="cell-k">Satisfaction</div><div class="cell-v">${fu.satisfactionScore ?? '—'} / 20</div></div>
      </div>
      ${fu.difficulties ? `<div class="block"><h2>Difficultés signalées</h2><p>${escapeHtml(fu.difficulties)}</p></div>` : ''}
      ${fu.observations ? `<div class="block"><h2>Observations</h2><p>${escapeHtml(fu.observations)}</p></div>` : ''}
      <div class="sig">
        <div>Chargé de suivi U.E.M.</div>
        <div>Visa Direction</div>
      </div>
    `;
    printOfficialDocument(`Suivi Placement - ${fu.professionalName}`, html);
  };

  const handleDelete = async (row: PlacementDoc) => {
    if (!row.id || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'placements', row.id));
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `placements/${row.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Placements & suivi après placement"
        subtitle="Fiches officielles de placement, historique conservé lors des remplacements et suivis périodiques d'intégration."
        action={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setFollowForm({
                    ...EMPTY_FOLLOW_UP_FORM,
                    placementId: rows[0]?.id || '',
                  });
                  setFollowModalOpen(true);
                }}
                className={secondaryBtnClass}
              >
                <Plus className="h-4 w-4" />
                <span>Ajouter un suivi</span>
              </button>
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                <Plus className="h-4 w-4" />
                <span>Nouveau placement</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('placements')}
          className={`border-b-2 px-4 py-2 text-sm font-medium ${
            tab === 'placements'
              ? 'border-[#2567E8] text-[#2567E8]'
              : 'border-transparent text-slate-600'
          }`}
        >
          Placements ({rows.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('follow_ups')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium ${
            tab === 'follow_ups'
              ? 'border-[#088A26] text-[#088A26]'
              : 'border-transparent text-slate-600'
          }`}
        >
          <span>Suivi après placement ({followUps.length})</span>
          {overdueFollowUpsCount > 0 && (
            <span className="inline-flex items-center gap-1 bg-[#FEF3F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#B42318]">
              <AlertTriangle className="h-3 w-3" />
              {overdueFollowUpsCount} en retard
            </span>
          )}
        </button>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {tab === 'placements' ? (
        <>
          <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Référence, professionnel, établissement, poste..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputClass} aria-label="Filtrer par statut">
              <option value="">Tous les statuts</option>
              {PLACEMENT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <LoadingRows rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Aucun placement enregistré"
              description="Les placements créés depuis une candidature retenue ou saisis manuellement apparaîtront ici."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Réf. &amp; Professionnel</th>
                    <th className="px-4 py-3">Établissement · Poste</th>
                    <th className="px-4 py-3">Contrat / Prise de service</th>
                    <th className="px-4 py-3">Statut</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-mono text-[11px] text-[#2567E8]">
                          {row.reference || '—'}
                        </p>
                        <p className="font-medium text-slate-900">{row.professionalName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{row.establishmentName}</p>
                        <p className="text-xs text-slate-500">{row.functionTitle || row.roleTitle}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p>{row.contractType || '—'}</p>
                        <p className="font-mono tabular-nums text-slate-500">{row.startDate}</p>
                      </td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            value={row.status}
                            onChange={(e) => void quickStatus(row, e.target.value as PlacementStatus)}
                            className="border border-slate-300 bg-white px-2 py-1 text-xs"
                            aria-label="Statut placement"
                          >
                            {PLACEMENT_STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        ) : (
                          <StatusText status={row.status} />
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canFinance && (
                            <button
                              type="button"
                              onClick={() => setContribTarget(row)}
                              title="Enregistrer contribution 15% × 6 mois (Finance uniquement)"
                              className="inline-flex items-center gap-1 border border-[#088A26]/40 bg-[#E8FCEC] px-2 py-1 text-xs font-medium text-[#088A26]"
                            >
                              <Banknote className="h-3.5 w-3.5" />
                              <span>15% Finance</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => printPlacementSheet(row)}
                            className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Fiche</span>
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              aria-label="Modifier le placement"
                              className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(row)}
                              aria-label="Supprimer le placement"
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
        </>
      ) : followUps.length === 0 ? (
        <EmptyState
          title="Aucun suivi enregistré"
          description="Documentez les prises de service, visites, difficultés éventuelles et évaluations périodiques."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Placement / Professionnel</th>
                <th className="px-4 py-3">Type de suivi</th>
                <th className="px-4 py-3">Date / Prochain</th>
                <th className="px-4 py-3">Satisfaction</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Rapport</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {followUps.map((fu) => {
                const overdue =
                  fu.nextFollowUpDate && fu.nextFollowUpDate < todayStr && fu.status !== 'realise';
                return (
                  <tr key={fu.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{fu.professionalName}</p>
                      <p className="text-xs text-slate-500">
                        {fu.establishmentName} · {fu.placementRef || ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {FOLLOW_UP_TYPES.find((t) => t.value === fu.followUpType)?.label || fu.followUpType}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono tabular-nums">
                      <p>{fu.followUpDate}</p>
                      {fu.nextFollowUpDate && (
                        <p className={overdue ? 'font-semibold text-[#B42318]' : 'text-slate-500'}>
                          Prochain : {fu.nextFollowUpDate} {overdue ? '(en retard)' : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {fu.satisfactionScore ?? '—'} / 20
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={overdue ? 'en_retard' : fu.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => printFollowUpReport(fu)}
                        className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Imprimer</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Placement Modal */}
      <ModalDialog
        open={modalOpen}
        title={editing ? `Modifier placement — ${editing.reference || ''}` : 'Nouveau placement'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSavePlacement} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom du professionnel" required>
              <input required value={form.professionalName} onChange={(e) => setForm({ ...form, professionalName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Établissement d'accueil" required>
              <input required value={form.establishmentName} onChange={(e) => setForm({ ...form, establishmentName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Poste / Titre" required>
              <input required value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} className={inputClass} />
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
            <Field label="Date de prise de service" required>
              <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de fin (si applicable)">
              <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Réf. demande de recrutement">
              <input value={form.recruitmentRef} onChange={(e) => setForm({ ...form, recruitmentRef: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Superviseur / Référent">
              <input value={form.supervisorName} onChange={(e) => setForm({ ...form, supervisorName: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Conditions convenues">
            <textarea rows={2} value={form.agreedConditions} onChange={(e) => setForm({ ...form, agreedConditions: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Observations / notes">
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" disabled={saving} className={greenBtnClass}>
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Follow-up Modal */}
      <ModalDialog
        open={followModalOpen}
        title="Nouveau suivi post-placement"
        onClose={() => setFollowModalOpen(false)}
      >
        <form onSubmit={handleSaveFollowUp} className="space-y-4">
          <Field label="Placement concerné" required>
            <select
              required
              value={followForm.placementId}
              onChange={(e) => setFollowForm({ ...followForm, placementId: e.target.value })}
              className={inputClass}
            >
              <option value="">— Sélectionner —</option>
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.reference || ''} — {r.professionalName} ({r.establishmentName})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type de suivi">
              <select
                value={followForm.followUpType}
                onChange={(e) => setFollowForm({ ...followForm, followUpType: e.target.value as FollowUpType })}
                className={inputClass}
              >
                {FOLLOW_UP_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Statut">
              <select
                value={followForm.status}
                onChange={(e) => setFollowForm({ ...followForm, status: e.target.value as FollowUpDoc['status'] })}
                className={inputClass}
              >
                <option value="planifie">Planifié</option>
                <option value="realise">Réalisé</option>
                <option value="en_retard">En retard</option>
              </select>
            </Field>
            <Field label="Date du suivi" required>
              <input type="date" required value={followForm.followUpDate} onChange={(e) => setFollowForm({ ...followForm, followUpDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Prochain suivi prévu">
              <input type="date" value={followForm.nextFollowUpDate} onChange={(e) => setFollowForm({ ...followForm, nextFollowUpDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Score de satisfaction (/20)">
              <input type="number" min={0} max={20} value={followForm.satisfactionScore} onChange={(e) => setFollowForm({ ...followForm, satisfactionScore: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Difficultés signalées">
            <textarea rows={2} value={followForm.difficulties} onChange={(e) => setFollowForm({ ...followForm, difficulties: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Observations et actions correctives">
            <textarea rows={2} value={followForm.observations} onChange={(e) => setFollowForm({ ...followForm, observations: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setFollowModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" disabled={saving} className={greenBtnClass}>Enregistrer le suivi</button>
          </div>
        </form>
      </ModalDialog>

      {/* Finance 15% Contribution Shortcut Modal */}
      {canFinance && (
        <ModalDialog
          open={Boolean(contribTarget)}
          title={`Contribution 15% Finance — ${contribTarget?.professionalName || ''}`}
          onClose={() => setContribTarget(null)}
        >
          <form onSubmit={handleCreateContribution} className="space-y-4">
            <p className="text-xs text-slate-600">
              Calcul automatique réservé à la Direction &amp; Finance : <strong>15% du salaire net × 6 mois</strong>.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Salaire net mensuel" required>
                <input
                  type="number"
                  min={1}
                  required
                  value={contribSalary}
                  onChange={(e) => setContribSalary(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Devise">
                <select
                  value={contribCurrency}
                  onChange={(e) => setContribCurrency(e.target.value as 'USD' | 'CDF')}
                  className={inputClass}
                >
                  <option value="USD">USD</option>
                  <option value="CDF">CDF</option>
                </select>
              </Field>
            </div>
            {Number(contribSalary) > 0 && (
              <div className="border border-[#088A26]/30 bg-[#E8FCEC] p-3 text-xs">
                <p>Mensualité (15%) : <strong className="font-mono">{(Number(contribSalary) * 0.15).toFixed(2)} {contribCurrency}</strong></p>
                <p>Total 6 mois : <strong className="font-mono">{(Number(contribSalary) * 0.15 * 6).toFixed(2)} {contribCurrency}</strong></p>
              </div>
            )}
            <Field label="Notes financières">
              <textarea rows={2} value={contribNotes} onChange={(e) => setContribNotes(e.target.value)} className={inputClass} />
            </Field>
            <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
              <button type="button" onClick={() => setContribTarget(null)} className={secondaryBtnClass}>Annuler</button>
              <button type="submit" className={greenBtnClass}>Enregistrer dans Finance</button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
};

const REPLACEMENT_STATUSES: { value: ReplacementStatus; label: string }[] = [
  { value: 'nouveau', label: 'Nouveau signalement' },
  { value: 'analyse', label: "En cours d'analyse" },
  { value: 'recherche_remplacant', label: 'Recherche de remplaçant' },
  { value: 'propose', label: 'Remplaçant proposé' },
  { value: 'remplace', label: 'Remplacé' },
  { value: 'cloture', label: 'Clôturé' },
];

const EMPTY_REPLACEMENT_FORM = {
  placementId: '',
  establishmentName: '',
  professionalName: '',
  specialty: '',
  incidentDate: new Date().toISOString().slice(0, 10),
  periodStart: new Date().toISOString().slice(0, 10),
  periodEnd: '',
  reason: '',
  assignedHandler: '',
  replacementCandidate: '',
  adoptedSolution: '',
  status: 'nouveau' as ReplacementStatus,
};

export const ReplacementsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<ReplacementDoc[]>([]);
  const [placements, setPlacements] = useState<PlacementDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReplacementDoc | null>(null);
  const [form, setForm] = useState(EMPTY_REPLACEMENT_FORM);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const hr = isHRRole(profile?.role);
  const canManage = isRecruitmentRole(profile?.role);
  const canDelete = isDirectionRole(profile?.role);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const rQ = hr
        ? query(collection(db, 'replacementRequests'), limit(150))
        : query(collection(db, 'replacementRequests'), where('requesterId', '==', firebaseUser.uid), limit(100));
      const pQ = hr
        ? query(collection(db, 'placements'), limit(150))
        : query(collection(db, 'placements'), where('establishmentOwnerId', '==', firebaseUser.uid), limit(100));
      const [rSnap, pSnap] = await Promise.all([getDocs(rQ), getDocs(pQ)]);
      setRows(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as ReplacementDoc) })));
      setPlacements(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as PlacementDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'replacementRequests');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, hr, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.reference, r.establishmentName, r.professionalName, r.specialty, r.replacementCandidate]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const handleSelectPlacement = (plcId: string) => {
    const plc = placements.find((p) => p.id === plcId);
    setForm((prev) => ({
      ...prev,
      placementId: plcId,
      establishmentName: plc?.establishmentName || prev.establishmentName,
      professionalName: plc?.professionalName || prev.professionalName,
      specialty: plc?.roleTitle || prev.specialty,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSaving(true);
    setNotice(null);
    try {
      const linkedPlc = placements.find((p) => p.id === form.placementId);
      const payload = {
        placementId: form.placementId,
        placementRef: linkedPlc?.reference || '',
        professionalName: form.professionalName.trim().slice(0, 120),
        establishmentName: form.establishmentName.trim().slice(0, 160),
        specialty: form.specialty.trim().slice(0, 120),
        incidentDate: form.incidentDate,
        periodStart: form.periodStart,
        periodEnd: form.periodEnd,
        reason: form.reason.trim().slice(0, 1000),
        assignedHandler: form.assignedHandler.trim().slice(0, 120),
        replacementCandidate: form.replacementCandidate.trim().slice(0, 120),
        adoptedSolution: form.adoptedSolution.trim().slice(0, 1000),
        status: canManage ? form.status : editing?.status || 'nouveau',
        updatedAt: serverTimestamp(),
      };

      if (editing?.id) {
        const reference = editing.reference || generateUemCode('RPL');
        await updateDoc(doc(db, 'replacementRequests', editing.id), { ...payload, reference });
        setNotice(`Dossier de remplacement ${reference} mis à jour.`);
      } else {
        const id = newDocId('rpl');
        const reference = generateUemCode('RPL');
        await setDoc(doc(db, 'replacementRequests', id), {
          requesterId: firebaseUser.uid,
          reference,
          ...payload,
          status: 'nouveau',
          createdAt: serverTimestamp(),
        });
        // Preserve original placement — NEVER delete it; mark status as remplacement_necessaire
        if (form.placementId && canManage) {
          await updateDoc(doc(db, 'placements', form.placementId), {
            status: 'remplacement_necessaire',
            updatedAt: serverTimestamp(),
          });
        }
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'CREATION_REMPLACEMENT',
          targetCollection: 'replacementRequests',
          targetId: id,
          summary: `Remplacement ${reference} lié au placement ${linkedPlc?.reference || form.placementId}`,
        });
        setNotice(
          `Remplacement ${reference} créé. Le placement initial reste conservé dans l'historique.`
        );
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'replacementRequests');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (row: ReplacementDoc, status: ReplacementStatus) => {
    if (!row.id || !canManage || !firebaseUser) return;
    try {
      await updateDoc(doc(db, 'replacementRequests', row.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
      if (row.requesterId && row.requesterId !== firebaseUser.uid) {
        await sendNotification({
          recipientId: row.requesterId,
          senderId: firebaseUser.uid,
          title: `Remplacement ${row.reference || ''} mis à jour`,
          body: `Nouveau statut : ${STATUS_LABELS[status] || status}.`,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `replacementRequests/${row.id}`);
    }
  };

  const handleDelete = async (row: ReplacementDoc) => {
    if (!row.id || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'replacementRequests', row.id));
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `replacementRequests/${row.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestion des remplacements"
        subtitle="Les remplacements sont liés au placement initial sans jamais supprimer son historique."
        action={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm({
                ...EMPTY_REPLACEMENT_FORM,
                establishmentName: profile?.role === 'etablissement' ? profile.organization || '' : '',
              });
              setModalOpen(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            <span>Signaler un remplacement</span>
          </button>
        }
      />

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="border border-slate-200 bg-white p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Référence, établissement, professionnel..."
            className={`${inputClass} pl-9`}
          />
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun remplacement signalé"
          description="Signalez une indisponibilité ou un remplacement tout en préservant l'historique du placement initial."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Réf. &amp; placement lié</th>
                <th className="px-4 py-3">Établissement · Poste</th>
                <th className="px-4 py-3">Incident / Période</th>
                <th className="px-4 py-3">Remplaçant / Responsable</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-[#B42318]">{row.reference || '—'}</p>
                    <p className="text-xs text-slate-600">
                      {row.placementRef ? `Placement ${row.placementRef}` : row.professionalName || '—'}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.establishmentName}</p>
                    <p className="text-xs text-slate-500">{row.specialty}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">
                    <p>{row.periodStart}{row.periodEnd ? ` → ${row.periodEnd}` : ''}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p>{row.replacementCandidate || 'À désigner'}</p>
                    <p className="text-slate-500">{row.assignedHandler || ''}</p>
                  </td>
                  <td className="px-4 py-3">
                    {canManage ? (
                      <select
                        value={row.status}
                        onChange={(e) => void quickStatus(row, e.target.value as ReplacementStatus)}
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Statut remplacement"
                      >
                        {REPLACEMENT_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    ) : (
                      <StatusText status={row.status} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(row);
                            setForm({
                              placementId: row.placementId || '',
                              establishmentName: row.establishmentName || '',
                              professionalName: row.professionalName || '',
                              specialty: row.specialty || '',
                              incidentDate: row.incidentDate || '',
                              periodStart: row.periodStart || '',
                              periodEnd: row.periodEnd || '',
                              reason: row.reason || '',
                              assignedHandler: row.assignedHandler || '',
                              replacementCandidate: row.replacementCandidate || '',
                              adoptedSolution: row.adoptedSolution || '',
                              status: row.status || 'nouveau',
                            });
                            setModalOpen(true);
                          }}
                          aria-label="Modifier le remplacement"
                          className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(row)}
                          aria-label="Supprimer le remplacement"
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
        title={editing ? `Modifier remplacement — ${editing.reference || ''}` : 'Signaler un remplacement'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Placement initial concerné (historique conservé)">
            <select
              value={form.placementId}
              onChange={(e) => handleSelectPlacement(e.target.value)}
              className={inputClass}
            >
              <option value="">— Sans lien direct / choisir un placement —</option>
              {placements.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.reference || ''} — {p.professionalName} ({p.establishmentName})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Établissement" required>
              <input required value={form.establishmentName} onChange={(e) => setForm({ ...form, establishmentName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Professionnel concerné">
              <input value={form.professionalName} onChange={(e) => setForm({ ...form, professionalName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Spécialité / Poste" required>
              <input required value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de l'incident">
              <input type="date" value={form.incidentDate} onChange={(e) => setForm({ ...form, incidentDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Début du remplacement" required>
              <input type="date" required value={form.periodStart} onChange={(e) => setForm({ ...form, periodStart: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Fin prévue">
              <input type="date" value={form.periodEnd} onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} className={inputClass} />
            </Field>
            {canManage && (
              <>
                <Field label="Responsable du dossier">
                  <input value={form.assignedHandler} onChange={(e) => setForm({ ...form, assignedHandler: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Candidat remplaçant proposé">
                  <input value={form.replacementCandidate} onChange={(e) => setForm({ ...form, replacementCandidate: e.target.value })} className={inputClass} />
                </Field>
              </>
            )}
          </div>
          <Field label="Motif du remplacement" required>
            <textarea required rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={inputClass} />
          </Field>
          {canManage && (
            <Field label="Solution adoptée">
              <textarea rows={2} value={form.adoptedSolution} onChange={(e) => setForm({ ...form, adoptedSolution: e.target.value })} className={inputClass} />
            </Field>
          )}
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
