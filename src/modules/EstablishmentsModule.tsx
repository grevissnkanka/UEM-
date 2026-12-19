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
} from 'firebase/firestore';
import { Briefcase, Pencil, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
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
import { generateUemCode, type EstablishmentDoc } from '../types/uem';

const FACILITY_TYPES = [
  'Hôpital général',
  'Clinique',
  'Centre médical',
  'Centre de santé',
  'Cabinet médical',
  'Maternité',
  'Laboratoire',
  'Pharmacie',
  'ONG / Structure sanitaire',
];

const RDC_PROVINCES = [
  'Kinshasa',
  'Kongo-Central',
  'Haut-Katanga',
  'Nord-Kivu',
  'Sud-Kivu',
  'Lualaba',
  'Kasaï',
  'Kasaï-Central',
  'Kasaï-Oriental',
  'Équateur',
  'Tshopo',
  'Kwilu',
  'Autre province',
];

const EMPTY_FORM = {
  name: '',
  facilityType: 'Clinique',
  registrationNumber: '',
  address: '',
  commune: '',
  city: 'Kinshasa',
  province: 'Kinshasa',
  responsibleName: '',
  responsibleRole: 'Directeur médical',
  contactPerson: '',
  contactPhone: '',
  contactEmail: '',
  services: '',
  staffNeeds: '',
  openPositions: 0,
  desiredProfiles: '',
  desiredSpecialties: '',
  desiredContractType: 'CDD',
  recruitmentConditions: '',
  partnershipStatus: 'actif' as NonNullable<EstablishmentDoc['partnershipStatus']>,
  documentsRef: '',
  status: 'approved' as EstablishmentDoc['status'],
};

interface EstablishmentsModuleProps {
  onRequestRecruitment?: (establishmentName: string) => void;
}

export const EstablishmentsModule: React.FC<EstablishmentsModuleProps> = ({
  onRequestRecruitment,
}) => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<EstablishmentDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterPartnership, setFilterPartnership] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EstablishmentDoc | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canManage = isHRRole(profile?.role);
  const canDelete = isDirectionRole(profile?.role);
  const canOpenRecruitment = isRecruitmentRole(profile?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'establishments'), limit(200)));
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as EstablishmentDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'establishments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const cities = useMemo(() => {
    const vals = new Set<string>();
    rows.forEach((r) => {
      if (r.city) vals.add(r.city);
      if (r.province) vals.add(r.province);
    });
    return Array.from(vals).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterType && r.facilityType !== filterType) return false;
      if (filterCity && r.city !== filterCity && r.province !== filterCity) return false;
      if (filterStatus && r.status !== filterStatus) return false;
      if (filterPartnership && (r.partnershipStatus || 'prospect') !== filterPartnership) return false;
      if (!q) return true;
      return [
        r.uemId,
        r.name,
        r.facilityType,
        r.commune,
        r.city,
        r.province,
        r.responsibleName,
        r.contactPerson,
        r.desiredProfiles,
        r.desiredSpecialties,
        r.services,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, filterType, filterCity, filterStatus, filterPartnership]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (row: EstablishmentDoc) => {
    setEditing(row);
    setForm({
      name: row.name || '',
      facilityType: row.facilityType || 'Clinique',
      registrationNumber: row.registrationNumber || '',
      address: row.address || '',
      commune: row.commune || '',
      city: row.city || 'Kinshasa',
      province: row.province || 'Kinshasa',
      responsibleName: row.responsibleName || '',
      responsibleRole: row.responsibleRole || '',
      contactPerson: row.contactPerson || '',
      contactPhone: row.contactPhone || '',
      contactEmail: row.contactEmail || '',
      services: row.services || '',
      staffNeeds: row.staffNeeds || '',
      openPositions: row.openPositions ?? 0,
      desiredProfiles: row.desiredProfiles || '',
      desiredSpecialties: row.desiredSpecialties || '',
      desiredContractType: row.desiredContractType || 'CDD',
      recruitmentConditions: row.recruitmentConditions || '',
      partnershipStatus: row.partnershipStatus || (row.status === 'approved' ? 'actif' : 'prospect'),
      documentsRef: row.documentsRef || '',
      status: row.status || 'pending',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    setSaving(true);
    setNotice(null);
    try {
      const common = {
        name: form.name.trim().slice(0, 160),
        facilityType: form.facilityType.trim().slice(0, 80),
        registrationNumber: form.registrationNumber.trim().slice(0, 80),
        address: form.address.trim().slice(0, 240),
        commune: form.commune.trim().slice(0, 80),
        city: form.city.trim().slice(0, 80),
        province: form.province.trim().slice(0, 80),
        responsibleName: form.responsibleName.trim().slice(0, 120),
        responsibleRole: form.responsibleRole.trim().slice(0, 80),
        contactPerson: form.contactPerson.trim().slice(0, 120),
        contactPhone: form.contactPhone.trim().slice(0, 40),
        contactEmail: form.contactEmail.trim().slice(0, 160),
        services: form.services.trim().slice(0, 1000),
        staffNeeds: form.staffNeeds.trim().slice(0, 1000),
        openPositions: Math.max(0, Math.min(500, Number(form.openPositions) || 0)),
        desiredProfiles: form.desiredProfiles.trim().slice(0, 800),
        desiredSpecialties: form.desiredSpecialties.trim().slice(0, 800),
        desiredContractType: form.desiredContractType.trim().slice(0, 80),
        recruitmentConditions: form.recruitmentConditions.trim().slice(0, 1000),
        partnershipStatus: form.partnershipStatus,
        documentsRef: form.documentsRef.trim().slice(0, 1000),
        status: form.status,
        updatedAt: serverTimestamp(),
      };

      if (editing?.id) {
        const uemId = editing.uemId || generateUemCode('EST');
        await updateDoc(doc(db, 'establishments', editing.id), { ...common, uemId });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_ETABLISSEMENT',
          targetCollection: 'establishments',
          targetId: editing.id,
          summary: `Établissement modifié : ${common.name} (${uemId})`,
        });
        setNotice(`Fiche établissement mise à jour : ${common.name} (${uemId}).`);
      } else {
        const id = newDocId('est');
        const uemId = generateUemCode('EST');
        await setDoc(doc(db, 'establishments', id), {
          ownerId: firebaseUser.uid,
          uemId,
          ...common,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'INSCRIPTION_ETABLISSEMENT',
          targetCollection: 'establishments',
          targetId: id,
          summary: `Nouvel établissement : ${common.name} (${uemId})`,
        });
        setNotice(`Établissement enregistré avec l'identifiant ${uemId}.`);
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'establishments');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (row: EstablishmentDoc, status: EstablishmentDoc['status']) => {
    if (!row.id || !canManage) return;
    try {
      await updateDoc(doc(db, 'establishments', row.id), { status, updatedAt: serverTimestamp() });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `establishments/${row.id}`);
    }
  };

  const handleDelete = async (row: EstablishmentDoc) => {
    if (!row.id || !canDelete || !firebaseUser || !profile) return;
    try {
      await deleteDoc(doc(db, 'establishments', row.id));
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'SUPPRESSION_ETABLISSEMENT',
        targetCollection: 'establishments',
        targetId: row.id,
        summary: `Suppression établissement : ${row.name}`,
      });
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `establishments/${row.id}`);
    }
  };

  const printSheet = (row: EstablishmentDoc) => {
    const code = row.uemId || 'Non attribué';
    const html = `
      <h1>Fiche d'inscription — Établissement de soins</h1>
      <p class="sub">N° d'identification U.E.M. : ${escapeHtml(code)}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Nom de la structure</div><div class="cell-v">${escapeHtml(row.name)}</div></div>
        <div class="row"><div class="cell-k">Type d'établissement</div><div class="cell-v">${escapeHtml(row.facilityType)}</div></div>
        <div class="row"><div class="cell-k">N° d'enregistrement officiel</div><div class="cell-v">${escapeHtml(row.registrationNumber || '—')}</div></div>
        <div class="row"><div class="cell-k">Adresse</div><div class="cell-v">${escapeHtml(row.address || '—')}</div></div>
        <div class="row"><div class="cell-k">Commune / Ville / Province</div><div class="cell-v">${escapeHtml([row.commune, row.city, row.province].filter(Boolean).join(', ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Responsable</div><div class="cell-v">${escapeHtml(row.responsibleName)}${row.responsibleRole ? ` (${escapeHtml(row.responsibleRole)})` : ''}</div></div>
        <div class="row"><div class="cell-k">Personne de contact</div><div class="cell-v">${escapeHtml(row.contactPerson || '—')}</div></div>
        <div class="row"><div class="cell-k">Téléphone / E-mail</div><div class="cell-v">${escapeHtml([row.contactPhone, row.contactEmail].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Postes disponibles</div><div class="cell-v">${row.openPositions ?? 0}</div></div>
        <div class="row"><div class="cell-k">Type de contrat souhaité</div><div class="cell-v">${escapeHtml(row.desiredContractType || '—')}</div></div>
        <div class="row"><div class="cell-k">Statut partenariat</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.partnershipStatus || row.status] || row.status)}</div></div>
      </div>
      ${row.services ? `<div class="block"><h2>Services médicaux disponibles</h2><p>${escapeHtml(row.services)}</p></div>` : ''}
      ${row.staffNeeds ? `<div class="block"><h2>Besoins en personnel</h2><p>${escapeHtml(row.staffNeeds)}</p></div>` : ''}
      ${row.desiredProfiles ? `<div class="block"><h2>Profils recherchés</h2><p>${escapeHtml(row.desiredProfiles)}</p></div>` : ''}
      ${row.desiredSpecialties ? `<div class="block"><h2>Spécialités recherchées</h2><p>${escapeHtml(row.desiredSpecialties)}</p></div>` : ''}
      ${row.recruitmentConditions ? `<div class="block"><h2>Conditions de recrutement</h2><p>${escapeHtml(row.recruitmentConditions)}</p></div>` : ''}
      ${row.documentsRef ? `<div class="block"><h2>Documents &amp; références</h2><p>${escapeHtml(row.documentsRef)}</p></div>` : ''}
      <div class="sig">
        <div>Signature &amp; Cachet de l'établissement</div>
        <div>Cachet &amp; Visa U.E.M.</div>
      </div>
    `;
    printOfficialDocument(`Fiche Etablissement - ${row.name}`, html);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestion des établissements de soins"
        subtitle="Structures sanitaires partenaires, spécialités recherchées, partenariat et accès direct aux demandes de recrutement."
        action={
          canManage ? (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Ajouter un établissement</span>
            </button>
          ) : undefined
        }
      />

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Structure, ID U.E.M., commune, spécialité..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className={inputClass} aria-label="Filtrer par type">
          <option value="">Tous les types</option>
          {FACILITY_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputClass} aria-label="Filtrer par statut">
          <option value="">Statut dossier</option>
          <option value="pending">En attente</option>
          <option value="approved">Approuvé</option>
          <option value="suspended">Suspendu</option>
        </select>
        <select value={filterPartnership} onChange={(e) => setFilterPartnership(e.target.value)} className={inputClass} aria-label="Filtrer par partenariat">
          <option value="">Partenariat</option>
          <option value="prospect">Prospect</option>
          <option value="actif">Actif</option>
          <option value="suspendu">Suspendu</option>
          <option value="archive">Archivé</option>
        </select>
        <select value={filterCity} onChange={(e) => setFilterCity(e.target.value)} className={inputClass} aria-label="Filtrer par ville ou province">
          <option value="">Villes / Provinces</option>
          {cities.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun établissement enregistré"
          description="Ajoutez les cliniques, hôpitaux, centres médicaux et cabinets partenaires."
          action={
            canManage ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                Ajouter le premier établissement
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Établissement &amp; ID U.E.M.</th>
                <th className="px-4 py-3">Type · Localisation</th>
                <th className="px-4 py-3">Responsable &amp; contact</th>
                <th className="px-4 py-3">Postes</th>
                <th className="px-4 py-3">Partenariat</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{row.name}</p>
                    <p className="font-mono text-[11px] tabular-nums text-slate-500">
                      {row.uemId || 'ID en attente'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p>{row.facilityType}</p>
                    <p className="text-slate-500">
                      {[row.commune, row.city, row.province].filter(Boolean).join(', ') || '—'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p className="font-medium text-slate-800">{row.contactPerson || row.responsibleName}</p>
                    <p className="font-mono tabular-nums text-slate-500">{row.contactPhone || row.contactEmail || '—'}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-800">
                    {row.openPositions ?? 0}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <StatusText status={row.partnershipStatus || (row.status === 'approved' ? 'actif' : 'prospect')} />
                  </td>
                  <td className="px-4 py-3">
                    {canManage ? (
                      <select
                        value={row.status}
                        onChange={(e) => void quickStatus(row, e.target.value as EstablishmentDoc['status'])}
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Statut établissement"
                      >
                        <option value="pending">En attente</option>
                        <option value="approved">Approuvé</option>
                        <option value="suspended">Suspendu</option>
                      </select>
                    ) : (
                      <StatusText status={row.status} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {canOpenRecruitment && onRequestRecruitment && (
                        <button
                          type="button"
                          onClick={() => onRequestRecruitment(row.name)}
                          title="Soumettre une demande de recrutement"
                          className="inline-flex items-center gap-1 border border-[#088A26]/40 bg-[#E8FCEC] px-2 py-1 text-xs font-medium text-[#088A26] hover:bg-[#d7f7df]"
                        >
                          <Briefcase className="h-3.5 w-3.5" />
                          <span>Demande</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => printSheet(row)}
                        className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Fiche U.E.M.</span>
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          aria-label="Modifier l'établissement"
                          className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(row)}
                          aria-label="Supprimer l'établissement"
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
        title={editing ? `Modifier l'établissement — ${editing.uemId || ''}` : 'Inscrire un établissement de soins'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom de l'établissement" required>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Type d'établissement" required>
              <select value={form.facilityType} onChange={(e) => setForm({ ...form, facilityType: e.target.value })} className={inputClass}>
                {FACILITY_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="N° d'enregistrement">
              <input value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut du partenariat">
              <select
                value={form.partnershipStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    partnershipStatus: e.target.value as NonNullable<EstablishmentDoc['partnershipStatus']>,
                  })
                }
                className={inputClass}
              >
                <option value="prospect">Prospect</option>
                <option value="actif">Actif</option>
                <option value="suspendu">Suspendu</option>
                <option value="archive">Archivé</option>
              </select>
            </Field>
            <Field label="Adresse complète">
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Commune">
              <input value={form.commune} onChange={(e) => setForm({ ...form, commune: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Ville">
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Province">
              <select value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })} className={inputClass}>
                {RDC_PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>
            <Field label="Nom du responsable" required>
              <input required value={form.responsibleName} onChange={(e) => setForm({ ...form, responsibleName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Fonction du responsable">
              <input value={form.responsibleRole} onChange={(e) => setForm({ ...form, responsibleRole: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Personne de contact RH">
              <input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Téléphone">
              <input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} placeholder="+243 ..." className={inputClass} />
            </Field>
            <Field label="E-mail">
              <input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Nombre de postes disponibles">
              <input type="number" min={0} max={500} value={form.openPositions} onChange={(e) => setForm({ ...form, openPositions: Number(e.target.value) })} className={`${inputClass} font-mono tabular-nums`} />
            </Field>
            <Field label="Type de contrat souhaité">
              <select value={form.desiredContractType} onChange={(e) => setForm({ ...form, desiredContractType: e.target.value })} className={inputClass}>
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Vacation">Vacation</option>
                <option value="Remplacement">Remplacement</option>
                <option value="Stage">Stage</option>
              </select>
            </Field>
          </div>

          <Field label="Services médicaux disponibles">
            <textarea rows={2} value={form.services} onChange={(e) => setForm({ ...form, services: e.target.value })} placeholder="Urgences, pédiatrie, chirurgie, laboratoire, maternité..." className={inputClass} />
          </Field>
          <Field label="Besoins en personnel">
            <textarea rows={2} value={form.staffNeeds} onChange={(e) => setForm({ ...form, staffNeeds: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Profils recherchés">
            <textarea rows={2} value={form.desiredProfiles} onChange={(e) => setForm({ ...form, desiredProfiles: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Spécialités recherchées">
            <textarea rows={2} value={form.desiredSpecialties} onChange={(e) => setForm({ ...form, desiredSpecialties: e.target.value })} placeholder="Ex. Anesthésie, Pédiatrie, Biologie clinique..." className={inputClass} />
          </Field>
          <Field label="Conditions de recrutement">
            <textarea rows={2} value={form.recruitmentConditions} onChange={(e) => setForm({ ...form, recruitmentConditions: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Documents et conventions (références)">
            <textarea rows={2} value={form.documentsRef} onChange={(e) => setForm({ ...form, documentsRef: e.target.value })} className={inputClass} />
          </Field>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" disabled={saving} className={greenBtnClass}>
              {saving ? 'Enregistrement...' : editing ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
