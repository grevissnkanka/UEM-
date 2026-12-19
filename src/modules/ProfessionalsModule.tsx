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
import { Pencil, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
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
import { generateUemCode, type ProfessionalDoc } from '../types/uem';

export const PROFESSION_CATEGORIES = [
  'Médecin',
  'Infirmier / Infirmière',
  'Sage-femme',
  'Technicien de laboratoire',
  'Kinésithérapeute',
  'Pharmacien',
  'Aide-soignant',
  'Biologiste médical',
  'Anesthésiste',
  'Radiologue',
  'Autre',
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
  'Kwango',
  'Maï-Ndombe',
  'Ituri',
  'Tanganyika',
  'Autre province',
];

const CONTRACT_OPTIONS = ['CDI', 'CDD', 'Vacation', 'Remplacement', 'Stage', 'Indifférent'];

const EMPTY_FORM = {
  fullName: '',
  gender: '',
  birthDate: '',
  email: '',
  phone: '',
  address: '',
  commune: '',
  city: 'Kinshasa',
  province: 'Kinshasa',
  professionType: 'Médecin',
  specialty: '',
  licenseNumber: '',
  yearsExperience: 0,
  photoDataUrl: '',
  trainingInstitutions: '',
  academicBackground: '',
  diplomas: '',
  experiences: '',
  skills: '',
  desiredContractType: 'CDI',
  desiredZone: 'Kinshasa',
  lookingForJob: true,
  documentsRef: '',
  summary: '',
  availability: 'available' as ProfessionalDoc['availability'],
  verificationStatus: 'verified' as ProfessionalDoc['verificationStatus'],
};

function isSafeImageSrc(src?: string): boolean {
  if (!src) return false;
  return src.startsWith('data:image/') || src.startsWith('https://');
}

export const ProfessionalsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [rows, setRows] = useState<ProfessionalDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterProfession, setFilterProfession] = useState('');
  const [filterSpecialty, setFilterSpecialty] = useState('');
  const [filterMinExp, setFilterMinExp] = useState('');
  const [filterProvinceOrCity, setFilterProvinceOrCity] = useState('');
  const [filterAvailability, setFilterAvailability] = useState('');
  const [filterVerification, setFilterVerification] = useState('');
  const [filterLooking, setFilterLooking] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProfessionalDoc | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const canManage = isHRRole(profile?.role);
  const canDelete = isDirectionRole(profile?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'professionals'), limit(200)));
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as ProfessionalDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'professionals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const locations = useMemo(() => {
    const vals = new Set<string>();
    rows.forEach((r) => {
      if (r.province) vals.add(r.province);
      if (r.city) vals.add(r.city);
    });
    return Array.from(vals).sort();
  }, [rows]);

  const specialties = useMemo(
    () => Array.from(new Set(rows.map((r) => r.specialty).filter(Boolean))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minExp = filterMinExp === '' ? 0 : Math.max(0, Number(filterMinExp) || 0);
    return rows.filter((r) => {
      if (filterProfession && r.professionType !== filterProfession) return false;
      if (filterSpecialty && r.specialty !== filterSpecialty) return false;
      if (filterMinExp !== '' && (r.yearsExperience ?? 0) < minExp) return false;
      if (
        filterProvinceOrCity &&
        r.province !== filterProvinceOrCity &&
        r.city !== filterProvinceOrCity
      ) {
        return false;
      }
      if (filterAvailability && r.availability !== filterAvailability) return false;
      if (filterVerification && r.verificationStatus !== filterVerification) return false;
      if (filterLooking === 'yes' && r.lookingForJob !== true) return false;
      if (filterLooking === 'no' && r.lookingForJob === true) return false;
      if (!q) return true;
      return [
        r.uemId,
        r.fullName,
        r.specialty,
        r.professionType,
        r.city,
        r.province,
        r.commune,
        r.skills,
        r.licenseNumber,
        r.email,
        r.phone,
        r.desiredZone,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [
    rows,
    search,
    filterProfession,
    filterSpecialty,
    filterMinExp,
    filterProvinceOrCity,
    filterAvailability,
    filterVerification,
    filterLooking,
  ]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setPhotoError(null);
    setModalOpen(true);
  };

  const openEdit = (row: ProfessionalDoc) => {
    setEditing(row);
    setPhotoError(null);
    setForm({
      fullName: row.fullName || '',
      gender: row.gender || '',
      birthDate: row.birthDate || '',
      email: row.email || '',
      phone: row.phone || '',
      address: row.address || '',
      commune: row.commune || '',
      city: row.city || 'Kinshasa',
      province: row.province || 'Kinshasa',
      professionType: row.professionType || 'Médecin',
      specialty: row.specialty || '',
      licenseNumber: row.licenseNumber || '',
      yearsExperience: row.yearsExperience ?? 0,
      photoDataUrl: row.photoDataUrl || '',
      trainingInstitutions: row.trainingInstitutions || '',
      academicBackground: row.academicBackground || '',
      diplomas: row.diplomas || '',
      experiences: row.experiences || '',
      skills: row.skills || '',
      desiredContractType: row.desiredContractType || 'CDI',
      desiredZone: row.desiredZone || '',
      lookingForJob: row.lookingForJob ?? row.availability === 'available',
      documentsRef: row.documentsRef || '',
      summary: row.summary || '',
      availability: row.availability || 'available',
      verificationStatus: row.verificationStatus || 'pending',
    });
    setModalOpen(true);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Veuillez sélectionner une image (JPG ou PNG).');
      return;
    }
    if (file.size > 180 * 1024) {
      setPhotoError('Image trop volumineuse (maximum 180 Ko).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.length > 260000) {
        setPhotoError('La photo dépasse la taille maximale autorisée.');
        return;
      }
      setForm((prev) => ({ ...prev, photoDataUrl: result }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    setSaving(true);
    setNotice(null);
    try {
      const common = {
        fullName: form.fullName.trim().slice(0, 120),
        gender: form.gender.trim().slice(0, 30),
        birthDate: form.birthDate.trim().slice(0, 20),
        email: form.email.trim().slice(0, 160),
        phone: form.phone.trim().slice(0, 40),
        address: form.address.trim().slice(0, 240),
        commune: form.commune.trim().slice(0, 80),
        city: form.city.trim().slice(0, 80),
        province: form.province.trim().slice(0, 80),
        professionType: form.professionType.trim().slice(0, 80),
        specialty: form.specialty.trim().slice(0, 120),
        licenseNumber: form.licenseNumber.trim().slice(0, 80),
        yearsExperience: Math.max(0, Math.min(70, Number(form.yearsExperience) || 0)),
        photoDataUrl: form.photoDataUrl.slice(0, 260000),
        trainingInstitutions: form.trainingInstitutions.trim().slice(0, 1000),
        academicBackground: form.academicBackground.trim().slice(0, 1500),
        diplomas: form.diplomas.trim().slice(0, 1000),
        experiences: form.experiences.trim().slice(0, 2000),
        skills: form.skills.trim().slice(0, 600),
        desiredContractType: form.desiredContractType.trim().slice(0, 60),
        desiredZone: form.desiredZone.trim().slice(0, 120),
        lookingForJob: Boolean(form.lookingForJob),
        documentsRef: form.documentsRef.trim().slice(0, 1000),
        summary: form.summary.trim().slice(0, 1500),
        availability: form.availability,
        verificationStatus: form.verificationStatus,
        updatedAt: serverTimestamp(),
      };

      if (editing?.id) {
        const uemId = editing.uemId || generateUemCode('PRO');
        await updateDoc(doc(db, 'professionals', editing.id), { ...common, uemId });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_PROFESSIONNEL',
          targetCollection: 'professionals',
          targetId: editing.id,
          summary: `Dossier modifié : ${common.fullName} (${uemId})`,
        });
        setNotice(`Dossier mis à jour : ${common.fullName} (${uemId}).`);
      } else {
        const id = newDocId('pro');
        const uemId = generateUemCode('PRO');
        await setDoc(doc(db, 'professionals', id), {
          ownerId: firebaseUser.uid,
          uemId,
          ...common,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'INSCRIPTION_PROFESSIONNEL',
          targetCollection: 'professionals',
          targetId: id,
          summary: `Nouveau professionnel : ${common.fullName} (${uemId})`,
        });
        setNotice(`Professionnel enregistré avec l'identifiant ${uemId}.`);
      }
      setModalOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'professionals');
    } finally {
      setSaving(false);
    }
  };

  const quickUpdateStatus = async (
    row: ProfessionalDoc,
    patch: Partial<Pick<ProfessionalDoc, 'verificationStatus' | 'availability' | 'lookingForJob'>>
  ) => {
    if (!row.id || !canManage) return;
    try {
      await updateDoc(doc(db, 'professionals', row.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `professionals/${row.id}`);
    }
  };

  const handleDelete = async (row: ProfessionalDoc) => {
    if (!row.id || !canDelete || !firebaseUser || !profile) return;
    try {
      await deleteDoc(doc(db, 'professionals', row.id));
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'SUPPRESSION_PROFESSIONNEL',
        targetCollection: 'professionals',
        targetId: row.id,
        summary: `Suppression dossier : ${row.fullName}`,
      });
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `professionals/${row.id}`);
    }
  };

  const printSheet = (row: ProfessionalDoc) => {
    const code = row.uemId || 'Non attribué';
    const photoBlock =
      row.photoDataUrl && isSafeImageSrc(row.photoDataUrl)
        ? `<div style="float:right;margin-left:16px;margin-bottom:12px;"><img src="${escapeHtml(row.photoDataUrl)}" alt="Photo" style="width:92px;height:110px;object-fit:cover;border:1px solid #cbd5e1;" /></div>`
        : '';
    const html = `
      ${photoBlock}
      <h1>Fiche d'inscription — Professionnel de santé</h1>
      <p class="sub">N° d'identification U.E.M. : ${escapeHtml(code)}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Nom complet</div><div class="cell-v">${escapeHtml(row.fullName)}</div></div>
        <div class="row"><div class="cell-k">Genre / Date de naissance</div><div class="cell-v">${escapeHtml([row.gender, row.birthDate].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Catégorie professionnelle</div><div class="cell-v">${escapeHtml(row.professionType || '—')}</div></div>
        <div class="row"><div class="cell-k">Spécialité principale</div><div class="cell-v">${escapeHtml(row.specialty)}</div></div>
        <div class="row"><div class="cell-k">Numéro d'ordre / agrément</div><div class="cell-v">${escapeHtml(row.licenseNumber || '—')}</div></div>
        <div class="row"><div class="cell-k">Expérience</div><div class="cell-v">${row.yearsExperience ?? 0} an(s)</div></div>
        <div class="row"><div class="cell-k">Téléphone / E-mail</div><div class="cell-v">${escapeHtml([row.phone, row.email].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Adresse / Commune / Ville / Province</div><div class="cell-v">${escapeHtml([row.address, row.commune, row.city, row.province].filter(Boolean).join(', ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Contrat / Zone souhaités</div><div class="cell-v">${escapeHtml([row.desiredContractType, row.desiredZone].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">En recherche d'emploi</div><div class="cell-v">${row.lookingForJob ? 'Oui' : 'Non'}</div></div>
        <div class="row"><div class="cell-k">Disponibilité</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.availability] || row.availability)}</div></div>
        <div class="row"><div class="cell-k">Statut de vérification</div><div class="cell-v">${escapeHtml(STATUS_LABELS[row.verificationStatus] || row.verificationStatus)}</div></div>
      </div>
      ${row.trainingInstitutions ? `<div class="block"><h2>Établissements de formation</h2><p>${escapeHtml(row.trainingInstitutions)}</p></div>` : ''}
      ${row.academicBackground ? `<div class="block"><h2>Parcours académique</h2><p>${escapeHtml(row.academicBackground)}</p></div>` : ''}
      ${row.diplomas ? `<div class="block"><h2>Diplômes et attestations</h2><p>${escapeHtml(row.diplomas)}</p></div>` : ''}
      ${row.experiences ? `<div class="block"><h2>Expériences professionnelles</h2><p>${escapeHtml(row.experiences)}</p></div>` : ''}
      ${row.skills ? `<div class="block"><h2>Compétences</h2><p>${escapeHtml(row.skills)}</p></div>` : ''}
      ${row.documentsRef ? `<div class="block"><h2>Références de documents (CV, diplômes)</h2><p>${escapeHtml(row.documentsRef)}</p></div>` : ''}
      ${row.summary ? `<div class="block"><h2>Synthèse du profil</h2><p>${escapeHtml(row.summary)}</p></div>` : ''}
      <div class="sig">
        <div>Signature du professionnel</div>
        <div>Cachet &amp; Visa U.E.M.</div>
      </div>
    `;
    printOfficialDocument(`Fiche UEM - ${row.fullName}`, html);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Gestion des professionnels de santé"
        subtitle="Base de données organisée avec identifiant unique U.E.M., critères de recherche avancés, qualifications et fiches imprimables."
        action={
          canManage ? (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Inscrire un professionnel</span>
            </button>
          ) : undefined
        }
      />

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, ID U.E.M., spécialité, compétence, commune..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={filterProfession}
          onChange={(e) => setFilterProfession(e.target.value)}
          className={inputClass}
          aria-label="Filtrer par profession"
        >
          <option value="">Toutes professions</option>
          {PROFESSION_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={filterSpecialty}
          onChange={(e) => setFilterSpecialty(e.target.value)}
          className={inputClass}
          aria-label="Filtrer par spécialité"
        >
          <option value="">Toutes spécialités</option>
          {specialties.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          max={60}
          value={filterMinExp}
          onChange={(e) => setFilterMinExp(e.target.value)}
          placeholder="Exp. min (années)"
          className={`${inputClass} font-mono tabular-nums`}
          aria-label="Expérience minimale"
        />
        <select
          value={filterProvinceOrCity}
          onChange={(e) => setFilterProvinceOrCity(e.target.value)}
          className={inputClass}
          aria-label="Filtrer par province ou ville"
        >
          <option value="">Toutes provinces / villes</option>
          {locations.map((loc) => (
            <option key={loc} value={loc}>{loc}</option>
          ))}
        </select>
        <select
          value={filterAvailability}
          onChange={(e) => setFilterAvailability(e.target.value)}
          className={inputClass}
          aria-label="Filtrer par disponibilité"
        >
          <option value="">Toute disponibilité</option>
          <option value="available">Disponible</option>
          <option value="placed">Placé</option>
          <option value="unavailable">Indisponible</option>
        </select>
        <div className="flex gap-2">
          <select
            value={filterVerification}
            onChange={(e) => setFilterVerification(e.target.value)}
            className={inputClass}
            aria-label="Filtrer par vérification"
          >
            <option value="">Vérification</option>
            <option value="pending">En attente</option>
            <option value="verified">Vérifié</option>
            <option value="rejected">Refusé</option>
          </select>
          <select
            value={filterLooking}
            onChange={(e) => setFilterLooking(e.target.value)}
            className={inputClass}
            aria-label="En recherche d'emploi"
          >
            <option value="">Recherche</option>
            <option value="yes">En recherche</option>
            <option value="no">Pas en recherche</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun professionnel trouvé"
          description="Aucun dossier ne correspond aux critères sélectionnés ou aucun professionnel n'est encore inscrit."
          action={
            canManage ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                Ajouter le premier professionnel
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Identité &amp; ID U.E.M.</th>
                <th className="px-4 py-3">Profession / Spécialité</th>
                <th className="px-4 py-3">Province / Ville</th>
                <th className="px-4 py-3">Exp.</th>
                <th className="px-4 py-3">Recherche</th>
                <th className="px-4 py-3">Disponibilité</th>
                <th className="px-4 py-3">Vérification</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {isSafeImageSrc(row.photoDataUrl) ? (
                        <img
                          src={row.photoDataUrl}
                          alt={row.fullName}
                          className="h-9 w-9 shrink-0 border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-slate-200 bg-[#EDF4FF] text-xs font-semibold text-[#2567E8]">
                          {row.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-medium text-slate-900">{row.fullName}</p>
                        <p className="font-mono text-[11px] tabular-nums text-slate-500">
                          {row.uemId || 'ID en attente'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-900">{row.professionType || '—'}</p>
                    <p className="text-xs text-slate-500">{row.specialty}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p>{[row.city, row.province].filter(Boolean).join(', ') || '—'}</p>
                    <p className="font-mono tabular-nums text-slate-500">{row.phone || row.email || ''}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">
                    {row.yearsExperience ?? 0} an(s)
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => void quickUpdateStatus(row, { lookingForJob: !row.lookingForJob })}
                        className={`border px-2 py-1 text-xs font-medium ${
                          row.lookingForJob
                            ? 'border-[#088A26]/30 bg-[#E8FCEC] text-[#088A26]'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        {row.lookingForJob ? 'En recherche' : 'Non actif'}
                      </button>
                    ) : (
                      <span className={row.lookingForJob ? 'font-medium text-[#088A26]' : 'text-slate-500'}>
                        {row.lookingForJob ? 'En recherche' : 'Non actif'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {canManage ? (
                      <select
                        value={row.availability}
                        onChange={(e) =>
                          void quickUpdateStatus(row, {
                            availability: e.target.value as ProfessionalDoc['availability'],
                          })
                        }
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Disponibilité"
                      >
                        <option value="available">Disponible</option>
                        <option value="placed">Placé</option>
                        <option value="unavailable">Indisponible</option>
                      </select>
                    ) : (
                      <StatusText status={row.availability} />
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {canManage ? (
                      <select
                        value={row.verificationStatus}
                        onChange={(e) =>
                          void quickUpdateStatus(row, {
                            verificationStatus: e.target.value as ProfessionalDoc['verificationStatus'],
                          })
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
                        onClick={() => printSheet(row)}
                        title="Télécharger / Imprimer la fiche U.E.M."
                        className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Fiche U.E.M.</span>
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          aria-label="Modifier le dossier"
                          className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(row)}
                          aria-label="Supprimer le dossier"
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
        title={editing ? `Modifier le dossier — ${editing.uemId || ''}` : 'Inscrire un professionnel de santé'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 border border-slate-200 bg-slate-50 p-3">
            {isSafeImageSrc(form.photoDataUrl) ? (
              <img
                src={form.photoDataUrl}
                alt="Aperçu"
                className="h-16 w-16 border border-slate-300 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center border border-dashed border-slate-300 bg-white text-[11px] text-slate-400">
                Photo
              </div>
            )}
            <div className="space-y-1">
              <label className="inline-flex cursor-pointer items-center gap-2 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                <span>Ajouter une photo d&apos;identité</span>
                <input type="file" accept="image/*" onChange={handlePhotoChange} className="sr-only" />
              </label>
              <p className="text-[11px] text-slate-500">Format JPG/PNG, maximum 180 Ko.</p>
              {photoError && <p className="text-xs text-[#B42318]">{photoError}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom complet" required>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Genre">
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className={inputClass}
              >
                <option value="">Non précisé</option>
                <option value="Femme">Femme</option>
                <option value="Homme">Homme</option>
              </select>
            </Field>
            <Field label="Date de naissance">
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Catégorie professionnelle" required>
              <select
                value={form.professionType}
                onChange={(e) => setForm({ ...form, professionType: e.target.value })}
                className={inputClass}
              >
                {PROFESSION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Spécialité principale" required>
              <input
                required
                value={form.specialty}
                onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                placeholder="Ex. Pédiatrie, Chirurgie, Soins intensifs"
                className={inputClass}
              />
            </Field>
            <Field label="Numéro d'ordre / agrément">
              <input
                value={form.licenseNumber}
                onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Téléphone">
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+243 ..."
                className={inputClass}
              />
            </Field>
            <Field label="Adresse e-mail">
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Adresse résidentielle">
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Commune">
              <input
                value={form.commune}
                onChange={(e) => setForm({ ...form, commune: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Ville">
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Province">
              <select
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
                className={inputClass}
              >
                {RDC_PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>
            <Field label="Années d'expérience">
              <input
                type="number"
                min={0}
                max={70}
                value={form.yearsExperience}
                onChange={(e) => setForm({ ...form, yearsExperience: Number(e.target.value) })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Disponibilité">
              <select
                value={form.availability}
                onChange={(e) =>
                  setForm({ ...form, availability: e.target.value as ProfessionalDoc['availability'] })
                }
                className={inputClass}
              >
                <option value="available">Disponible</option>
                <option value="placed">Placé</option>
                <option value="unavailable">Indisponible</option>
              </select>
            </Field>
            <Field label="Type de contrat souhaité">
              <select
                value={form.desiredContractType}
                onChange={(e) => setForm({ ...form, desiredContractType: e.target.value })}
                className={inputClass}
              >
                {CONTRACT_OPTIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Zone géographique souhaitée">
              <input
                value={form.desiredZone}
                onChange={(e) => setForm({ ...form, desiredZone: e.target.value })}
                placeholder="Ex. Kinshasa / Gombe, Lubumbashi..."
                className={inputClass}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.lookingForJob}
              onChange={(e) => setForm({ ...form, lookingForJob: e.target.checked })}
              className="h-4 w-4 accent-[#088A26]"
            />
            <span>Professionnel actuellement en recherche active d&apos;emploi</span>
          </label>

          <Field label="Établissements de formation fréquentés">
            <textarea
              rows={2}
              value={form.trainingInstitutions}
              onChange={(e) => setForm({ ...form, trainingInstitutions: e.target.value })}
              placeholder="Ex. UNIKIN, ISTM Kinshasa, UPC..."
              className={inputClass}
            />
          </Field>
          <Field label="Parcours académique">
            <textarea
              rows={2}
              value={form.academicBackground}
              onChange={(e) => setForm({ ...form, academicBackground: e.target.value })}
              placeholder="Universités, instituts supérieurs, années d'obtention..."
              className={inputClass}
            />
          </Field>
          <Field label="Diplômes et attestations">
            <textarea
              rows={2}
              value={form.diplomas}
              onChange={(e) => setForm({ ...form, diplomas: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Expériences professionnelles">
            <textarea
              rows={2}
              value={form.experiences}
              onChange={(e) => setForm({ ...form, experiences: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Compétences">
            <textarea
              rows={2}
              value={form.skills}
              onChange={(e) => setForm({ ...form, skills: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Références de documents (CV, diplômes, carte d'ordre)">
            <textarea
              rows={2}
              value={form.documentsRef}
              onChange={(e) => setForm({ ...form, documentsRef: e.target.value })}
              placeholder="Liens ou références issus du module Documents"
              className={inputClass}
            />
          </Field>
          <Field label="Synthèse du profil">
            <textarea
              rows={2}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className={inputClass}
            />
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
