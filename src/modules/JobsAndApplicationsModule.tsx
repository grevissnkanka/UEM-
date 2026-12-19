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
  Archive,
  Calendar,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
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
import {
  generateUemCode,
  type ApplicationDoc,
  type ApplicationStatus,
  type JobOfferDoc,
  type ProfessionalDoc,
} from '../types/uem';

const EMPTY_OFFER_FORM = {
  establishmentName: '',
  hideEstablishmentName: false,
  title: '',
  profession: 'Médecin',
  specialty: '',
  contractType: 'CDI' as JobOfferDoc['contractType'],
  location: 'Kinshasa',
  positions: 1,
  minExperience: 0,
  qualifications: '',
  skills: '',
  workingConditions: '',
  deadlineDate: '',
  applicationInstructions: '',
  recruitmentRef: '',
  description: '',
  requirements: '',
  status: 'published' as JobOfferDoc['status'],
};

export const JobOffersModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [offers, setOffers] = useState<JobOfferDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JobOfferDoc | null>(null);
  const [applyOffer, setApplyOffer] = useState<JobOfferDoc | null>(null);
  const [motivation, setMotivation] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [documentsRef, setDocumentsRef] = useState('');
  const [applicantUemId, setApplicantUemId] = useState('');
  const [applicantProfession, setApplicantProfession] = useState('');
  const [savingApply, setSavingApply] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_OFFER_FORM);

  const canManage = isHRRole(profile?.role) || profile?.role === 'etablissement';
  const canDelete = isDirectionRole(profile?.role);

  const loadOffers = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const q = isHRRole(profile.role)
        ? query(collection(db, 'jobOffers'), limit(150))
        : profile.role === 'etablissement'
        ? query(collection(db, 'jobOffers'), where('createdBy', '==', firebaseUser.uid), limit(100))
        : query(collection(db, 'jobOffers'), where('status', '==', 'published'), limit(100));
      const snap = await getDocs(q);
      setOffers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as JobOfferDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'jobOffers');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, profile]);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  const filteredOffers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return offers.filter((o) => {
      if (!canManage && o.archived) return false;
      if (filterStatus && o.status !== filterStatus) return false;
      if (!q) return true;
      const visibleEst =
        canManage || !o.hideEstablishmentName ? o.establishmentName : 'Établissement partenaire';
      return [o.title, o.specialty, o.profession, o.location, visibleEst, o.recruitmentRef]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [offers, search, filterStatus, canManage]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_OFFER_FORM,
      establishmentName: profile?.role === 'etablissement' ? profile.organization || '' : '',
    });
    setModalOpen(true);
  };

  const openEdit = (offer: JobOfferDoc) => {
    setEditing(offer);
    setForm({
      establishmentName: offer.establishmentName || '',
      hideEstablishmentName: Boolean(offer.hideEstablishmentName),
      title: offer.title || '',
      profession: offer.profession || '',
      specialty: offer.specialty || '',
      contractType: offer.contractType || 'CDI',
      location: offer.location || 'Kinshasa',
      positions: offer.positions || 1,
      minExperience: offer.minExperience ?? 0,
      qualifications: offer.qualifications || '',
      skills: offer.skills || '',
      workingConditions: offer.workingConditions || '',
      deadlineDate: offer.deadlineDate || '',
      applicationInstructions: offer.applicationInstructions || '',
      recruitmentRef: offer.recruitmentRef || '',
      description: offer.description || '',
      requirements: offer.requirements || '',
      status: offer.status || 'draft',
    });
    setModalOpen(true);
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setErrorMsg(null);
    const payload = {
      establishmentName: (form.establishmentName.trim() || profile.organization || 'U.E.M.').slice(0, 160),
      hideEstablishmentName: Boolean(form.hideEstablishmentName),
      title: form.title.trim().slice(0, 140),
      profession: form.profession.trim().slice(0, 80),
      specialty: form.specialty.trim().slice(0, 100),
      contractType: form.contractType,
      location: form.location.trim().slice(0, 120),
      positions: Math.max(1, Math.min(500, Number(form.positions) || 1)),
      minExperience: Math.max(0, Math.min(50, Number(form.minExperience) || 0)),
      qualifications: form.qualifications.trim().slice(0, 1000),
      skills: form.skills.trim().slice(0, 800),
      workingConditions: form.workingConditions.trim().slice(0, 800),
      deadlineDate: form.deadlineDate.trim().slice(0, 30),
      applicationInstructions: form.applicationInstructions.trim().slice(0, 800),
      recruitmentRef: form.recruitmentRef.trim().slice(0, 60),
      description: form.description.trim().slice(0, 2500),
      requirements: form.requirements.trim().slice(0, 1200),
      archived: form.status === 'archived',
      status: form.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editing?.id) {
        await updateDoc(doc(db, 'jobOffers', editing.id), payload);
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_OFFRE',
          targetCollection: 'jobOffers',
          targetId: editing.id,
          summary: `Offre modifiée : ${payload.title}`,
        });
        setNotice(`Offre « ${payload.title} » mise à jour.`);
      } else {
        const id = newDocId('offer');
        await setDoc(doc(db, 'jobOffers', id), {
          createdBy: firebaseUser.uid,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'PUBLICATION_OFFRE',
          targetCollection: 'jobOffers',
          targetId: id,
          summary: `Offre créée : ${payload.title}`,
        });
        setNotice(`Offre « ${payload.title} » enregistrée.`);
      }
      setModalOpen(false);
      await loadOffers();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'jobOffers');
    }
  };

  const openApplyModal = async (offer: JobOfferDoc) => {
    setErrorMsg(null);
    setApplyOffer(offer);
    setSpecialty(offer.specialty || '');
    setApplicantUemId(profile?.uemCode || '');
    setApplicantProfession('');
    setDocumentsRef('');
    setMotivation('');
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'professionals'), where('ownerId', '==', firebaseUser.uid), limit(1))
      );
      if (!snap.empty) {
        const pro = snap.docs[0].data() as ProfessionalDoc;
        if (pro.specialty) setSpecialty(pro.specialty);
        if (pro.uemId) setApplicantUemId(pro.uemId);
        if (pro.professionType) setApplicantProfession(pro.professionType);
        if (pro.documentsRef) setDocumentsRef(pro.documentsRef);
      }
    } catch {
      // Auto-fill is optional; ignore if user has no professional record yet
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !applyOffer?.id) return;
    setSavingApply(true);
    setErrorMsg(null);
    try {
      const dupSnap = await getDocs(
        query(
          collection(db, 'applications'),
          where('applicantId', '==', firebaseUser.uid),
          where('jobOfferId', '==', applyOffer.id),
          limit(1)
        )
      );
      if (!dupSnap.empty) {
        setErrorMsg('Vous avez déjà soumis une candidature pour cette offre.');
        setSavingApply(false);
        return;
      }

      const id = newDocId('app');
      const reference = generateUemCode('APP');
      await setDoc(doc(db, 'applications', id), {
        reference,
        applicantId: firebaseUser.uid,
        applicantName: profile.displayName.slice(0, 120),
        applicantUemId: applicantUemId.trim().slice(0, 40),
        profession: applicantProfession.trim().slice(0, 80),
        specialty: specialty.trim().slice(0, 100),
        jobOfferId: applyOffer.id,
        jobTitle: applyOffer.title.slice(0, 140),
        establishmentOwnerId: applyOffer.createdBy,
        establishmentName: applyOffer.establishmentName.slice(0, 160),
        motivation: motivation.trim().slice(0, 2000),
        documentsRef: documentsRef.trim().slice(0, 1000),
        status: 'candidature_envoyee',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'DEPOT_CANDIDATURE',
        targetCollection: 'applications',
        targetId: id,
        summary: `Candidature ${reference} soumise pour ${applyOffer.title}`,
      });
      if (applyOffer.createdBy && applyOffer.createdBy !== firebaseUser.uid) {
        await sendNotification({
          recipientId: applyOffer.createdBy,
          senderId: firebaseUser.uid,
          title: `Nouvelle candidature (${reference})`,
          body: `${profile.displayName} a postulé pour « ${applyOffer.title} ».`,
        });
      }
      setApplyOffer(null);
      setMotivation('');
      setDocumentsRef('');
      setNotice(`Votre candidature (${reference}) pour « ${applyOffer.title} » a bien été enregistrée.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'applications');
    } finally {
      setSavingApply(false);
    }
  };

  const changeOfferStatus = async (offer: JobOfferDoc, next: JobOfferDoc['status']) => {
    if (!offer.id) return;
    try {
      await updateDoc(doc(db, 'jobOffers', offer.id), {
        status: next,
        archived: next === 'archived',
        updatedAt: serverTimestamp(),
      });
      setOffers((prev) =>
        prev.map((o) => (o.id === offer.id ? { ...o, status: next, archived: next === 'archived' } : o))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `jobOffers/${offer.id}`);
    }
  };

  const removeOffer = async (offerId?: string) => {
    if (!offerId || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'jobOffers', offerId));
      setOffers((prev) => prev.filter((o) => o.id !== offerId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `jobOffers/${offerId}`);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Offres d'emploi médicales"
        subtitle="Publication confidentielle ou publique, conditions de travail, dates limites et candidatures en ligne sans doublon."
        action={
          canManage ? (
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Publier une offre</span>
            </button>
          ) : undefined
        }
      />

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}
      {errorMsg && (
        <p className="border border-[#B42318]/30 bg-[#FEF3F2] px-4 py-2 text-xs font-medium text-[#B42318]">
          {errorMsg}
        </p>
      )}

      <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Poste, spécialité, ville, référence..."
            className={`${inputClass} pl-9`}
          />
        </div>
        {canManage ? (
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className={inputClass}
            aria-label="Filtrer par statut"
          >
            <option value="">Tous les statuts</option>
            <option value="draft">Brouillon</option>
            <option value="published">Publié</option>
            <option value="paused">En attente</option>
            <option value="closed">Clôturé</option>
            <option value="archived">Archivé</option>
          </select>
        ) : (
          <div className="flex items-center text-xs text-slate-500">
            Offres publiées et ouvertes aux candidatures
          </div>
        )}
      </div>

      {loading ? (
        <LoadingRows rows={4} />
      ) : filteredOffers.length === 0 ? (
        <EmptyState
          title="Aucune offre disponible"
          description="Les offres publiées par les établissements de soins et l'équipe RH s'affichent ici."
          action={
            canManage ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                Publier la première offre
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredOffers.map((offer) => {
            const displayEst =
              canManage || !offer.hideEstablishmentName
                ? offer.establishmentName
                : 'Établissement partenaire U.E.M.';
            return (
              <article key={offer.id} className="flex flex-col border border-slate-200 bg-white p-6">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    <span>{offer.specialty}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{offer.contractType}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">{offer.positions || 1} poste(s)</span>
                  </p>
                  <StatusText status={offer.status} />
                </div>
                <h3 className="mt-2 font-display text-lg font-semibold text-slate-900">
                  {offer.title}
                </h3>
                <p className="mt-0.5 text-sm font-medium text-[#2567E8]">
                  {displayEst}
                  {canManage && offer.hideEstablishmentName && (
                    <span className="ml-2 text-[11px] font-normal text-slate-500">
                      (nom masqué publiquement)
                    </span>
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {offer.location} · Publié le {formatTimestamp(offer.createdAt)}
                  {offer.deadlineDate ? ` · Date limite : ${offer.deadlineDate}` : ''}
                </p>
                {offer.recruitmentRef && canManage && (
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    Réf. demande : {offer.recruitmentRef}
                  </p>
                )}
                {offer.description && (
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{offer.description}</p>
                )}
                {offer.workingConditions && (
                  <p className="mt-2 text-xs text-slate-500">
                    Conditions : {offer.workingConditions}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  {(profile?.role === 'professionnel' || profile?.role === 'etudiant') &&
                    offer.status === 'published' && (
                      <button
                        type="button"
                        onClick={() => void openApplyModal(offer)}
                        className={greenBtnClass}
                      >
                        Postuler maintenant
                      </button>
                    )}
                  {canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={offer.status}
                        onChange={(e) =>
                          void changeOfferStatus(offer, e.target.value as JobOfferDoc['status'])
                        }
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Changer le statut de l'offre"
                      >
                        <option value="draft">Brouillon</option>
                        <option value="published">Publié</option>
                        <option value="paused">En attente</option>
                        <option value="closed">Clôturé</option>
                        <option value="archived">Archivé</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => openEdit(offer)}
                        aria-label="Modifier l'offre"
                        className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {offer.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => void changeOfferStatus(offer, 'archived')}
                          title="Archiver l'offre"
                          aria-label="Archiver l'offre"
                          className="p-1.5 text-slate-500 hover:text-slate-900"
                        >
                          <Archive className="h-4 w-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void removeOffer(offer.id)}
                          aria-label="Supprimer l'offre"
                          className="p-1.5 text-slate-500 hover:text-[#B42318]"
                        >
                          <Trash2 className="h-4 w-4" />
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

      <ModalDialog
        open={modalOpen}
        title={editing ? "Modifier l'offre d'emploi" : "Publier une offre d'emploi"}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveOffer} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Intitulé du poste" required>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ex. Médecin généraliste"
                className={inputClass}
              />
            </Field>
            <Field label="Établissement" required>
              <input
                required
                value={form.establishmentName}
                onChange={(e) => setForm({ ...form, establishmentName: e.target.value })}
                placeholder={profile?.organization || 'Nom de la structure'}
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
            <Field label="Spécialité" required>
              <input
                required
                value={form.specialty}
                onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Type de contrat" required>
              <select
                value={form.contractType}
                onChange={(e) =>
                  setForm({ ...form, contractType: e.target.value as JobOfferDoc['contractType'] })
                }
                className={inputClass}
              >
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Vacation">Vacation</option>
                <option value="Remplacement">Remplacement</option>
                <option value="Stage">Stage</option>
              </select>
            </Field>
            <Field label="Localisation" required>
              <input
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Nombre de postes">
              <input
                type="number"
                min={1}
                max={500}
                value={form.positions}
                onChange={(e) => setForm({ ...form, positions: Number(e.target.value) })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Expérience min. (années)">
              <input
                type="number"
                min={0}
                max={50}
                value={form.minExperience}
                onChange={(e) => setForm({ ...form, minExperience: Number(e.target.value) })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Date limite de candidature">
              <input
                type="date"
                value={form.deadlineDate}
                onChange={(e) => setForm({ ...form, deadlineDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Réf. demande de recrutement (optionnel)">
              <input
                value={form.recruitmentRef}
                onChange={(e) => setForm({ ...form, recruitmentRef: e.target.value })}
                placeholder="Ex. UEM-REC-2026-1234"
                className={inputClass}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.hideEstablishmentName}
              onChange={(e) => setForm({ ...form, hideEstablishmentName: e.target.checked })}
              className="h-4 w-4 accent-[#2567E8]"
            />
            <span>Masquer le nom de l&apos;établissement sur la page publique et aux candidats</span>
          </label>

          <Field label="Description du poste">
            <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Qualifications et exigences">
            <textarea rows={2} value={form.qualifications} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Compétences souhaitées">
            <textarea rows={2} value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Conditions de travail">
            <textarea rows={2} value={form.workingConditions} onChange={(e) => setForm({ ...form, workingConditions: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Consignes de candidature">
            <textarea rows={2} value={form.applicationInstructions} onChange={(e) => setForm({ ...form, applicationInstructions: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" className={primaryBtnClass}>
              {editing ? 'Enregistrer les modifications' : "Publier l'offre"}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(applyOffer)}
        title={`Postuler — ${applyOffer?.title || ''}`}
        onClose={() => setApplyOffer(null)}
      >
        <form onSubmit={handleApply} className="space-y-4">
          <p className="text-xs text-slate-600">
            Structure :{' '}
            <strong>
              {applyOffer?.hideEstablishmentName
                ? 'Établissement partenaire U.E.M.'
                : applyOffer?.establishmentName}
            </strong>{' '}
            · {applyOffer?.location}
          </p>
          {applyOffer?.applicationInstructions && (
            <p className="border border-[#2567E8]/20 bg-[#EDF4FF] p-2.5 text-xs text-slate-700">
              {applyOffer.applicationInstructions}
            </p>
          )}
          {errorMsg && (
            <p className="border border-[#B42318]/30 bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
              {errorMsg}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Votre profession">
              <input
                value={applicantProfession}
                onChange={(e) => setApplicantProfession(e.target.value)}
                placeholder="Ex. Médecin, Infirmier..."
                className={inputClass}
              />
            </Field>
            <Field label="Votre spécialité" required>
              <input
                required
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Références CV / diplômes (pré-rempli depuis votre profil si disponible)">
            <input
              value={documentsRef}
              onChange={(e) => setDocumentsRef(e.target.value)}
              placeholder="Lien ou référence de document U.E.M."
              className={inputClass}
            />
          </Field>
          <Field label="Lettre / message de motivation" required>
            <textarea
              required
              rows={4}
              value={motivation}
              onChange={(e) => setMotivation(e.target.value)}
              placeholder="Présentez brièvement votre parcours et vos disponibilités..."
              className={inputClass}
            />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setApplyOffer(null)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" disabled={savingApply} className={greenBtnClass}>
              {savingApply ? 'Envoi...' : 'Envoyer ma candidature'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

const PIPELINE_STATUSES: { value: ApplicationStatus; label: string }[] = [
  { value: 'candidature_envoyee', label: 'Candidature envoyée' },
  { value: 'en_attente', label: 'En attente' },
  { value: 'en_cours_examen', label: "En cours d'examen" },
  { value: 'preselectionnee', label: 'Présélectionnée' },
  { value: 'entretien_programme', label: 'Entretien programmé' },
  { value: 'retenue', label: 'Retenue' },
  { value: 'non_retenue', label: 'Non retenue' },
  { value: 'retiree_candidat', label: 'Retirée par le candidat' },
];

export const ApplicationsModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [tab, setTab] = useState<'pipeline' | 'matching'>('pipeline');
  const [rows, setRows] = useState<ApplicationDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSpecialty, setFilterSpecialty] = useState('');

  // Matching / Sélection tab state
  const [professionals, setProfessionals] = useState<ProfessionalDoc[]>([]);
  const [offers, setOffers] = useState<JobOfferDoc[]>([]);
  const [matchSearch, setMatchSearch] = useState('');
  const [matchProfession, setMatchProfession] = useState('');
  const [matchMinExp, setMatchMinExp] = useState('');
  const [matchOnlyAvailable, setMatchOnlyAvailable] = useState(true);
  const [selectedOfferId, setSelectedOfferId] = useState('');
  const [shortlistIds, setShortlistIds] = useState<string[]>([]);
  const [transmitting, setTransmitting] = useState(false);

  const [interviewTarget, setInterviewTarget] = useState<ApplicationDoc | null>(null);
  const [interviewForm, setInterviewForm] = useState({
    interviewDate: '',
    interviewLocation: 'Siège U.E.M. — Kinshasa',
    participants: '',
    interviewNotes: '',
  });

  const [placeTarget, setPlaceTarget] = useState<ApplicationDoc | null>(null);
  const [placeForm, setPlaceForm] = useState({
    startServiceDate: new Date().toISOString().slice(0, 10),
    contractType: 'CDD',
    integrationNotes: '',
  });
  const [notice, setNotice] = useState<string | null>(null);

  const hr = isHRRole(profile?.role);
  const canRecruit = isRecruitmentRole(profile?.role);
  const isEstablishment = profile?.role === 'etablissement';
  const canManage = canRecruit || isEstablishment;
  const canDelete = isDirectionRole(profile?.role);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      const appQuery = hr
        ? query(collection(db, 'applications'), limit(200))
        : isEstablishment
        ? query(collection(db, 'applications'), where('establishmentOwnerId', '==', firebaseUser.uid), limit(150))
        : query(collection(db, 'applications'), where('applicantId', '==', firebaseUser.uid), limit(150));
      const snap = await getDocs(appQuery);
      setRows(snap.docs.map((d) => ({ id: d.id, ...(d.data() as ApplicationDoc) })));

      if (canRecruit) {
        const [proSnap, offSnap] = await Promise.all([
          getDocs(query(collection(db, 'professionals'), limit(200))),
          getDocs(query(collection(db, 'jobOffers'), limit(100))),
        ]);
        setProfessionals(proSnap.docs.map((d) => ({ id: d.id, ...(d.data() as ProfessionalDoc) })));
        const activeOffers = offSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as JobOfferDoc) }))
          .filter((o) => !o.archived);
        setOffers(activeOffers);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'applications');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, hr, isEstablishment, canRecruit, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const specialties = Array.from(new Set(rows.map((r) => r.specialty).filter(Boolean) as string[])).sort();

  const filtered = rows.filter((r) => {
    if (filterStatus && r.status !== filterStatus) return false;
    if (filterSpecialty && r.specialty !== filterSpecialty) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.reference, r.applicantName, r.jobTitle, r.specialty, r.establishmentName]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const matchedPros = useMemo(() => {
    const q = matchSearch.trim().toLowerCase();
    const minExp = matchMinExp === '' ? 0 : Math.max(0, Number(matchMinExp) || 0);
    return professionals.filter((p) => {
      if (matchOnlyAvailable && p.availability !== 'available') return false;
      if (matchProfession && p.professionType !== matchProfession) return false;
      if (matchMinExp !== '' && (p.yearsExperience ?? 0) < minExp) return false;
      if (!q) return true;
      return [p.fullName, p.specialty, p.professionType, p.city, p.province, p.skills, p.diplomas]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [professionals, matchSearch, matchProfession, matchMinExp, matchOnlyAvailable]);

  const updateStatus = async (row: ApplicationDoc, status: ApplicationStatus) => {
    if (!row.id || !canManage || !firebaseUser || !profile) return;
    try {
      await updateDoc(doc(db, 'applications', row.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'MISE_A_JOUR_CANDIDATURE',
        targetCollection: 'applications',
        targetId: row.id,
        summary: `Statut de ${row.applicantName} (${row.jobTitle}) : ${status}`,
      });
      if (row.applicantId && row.applicantId !== firebaseUser.uid) {
        await sendNotification({
          recipientId: row.applicantId,
          senderId: firebaseUser.uid,
          title: `Mise à jour de votre candidature`,
          body: `Votre candidature pour « ${row.jobTitle} » est passée au statut : ${STATUS_LABELS[status] || status}.`,
        });
      }
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `applications/${row.id}`);
    }
  };

  const withdrawOwn = async (row: ApplicationDoc) => {
    if (!row.id || !firebaseUser || row.applicantId !== firebaseUser.uid) return;
    try {
      await updateDoc(doc(db, 'applications', row.id), {
        status: 'retiree_candidat',
        updatedAt: serverTimestamp(),
      });
      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: 'retiree_candidat' } : r))
      );
      setNotice(`Candidature pour « ${row.jobTitle} » retirée.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `applications/${row.id}`);
    }
  };

  const setEstablishmentDecision = async (
    row: ApplicationDoc,
    decision: 'approved' | 'rejected'
  ) => {
    if (!row.id || !firebaseUser || !profile || !canManage) return;
    const nextStatus: ApplicationStatus = decision === 'approved' ? 'retenue' : 'non_retenue';
    try {
      await updateDoc(doc(db, 'applications', row.id), {
        establishmentDecision: decision,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'DECISION_ETABLISSEMENT',
        targetCollection: 'applications',
        targetId: row.id,
        summary: `Décision ${decision} pour ${row.applicantName} (${row.jobTitle})`,
      });
      setRows((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, establishmentDecision: decision, status: nextStatus } : r
        )
      );
      setNotice(
        decision === 'approved'
          ? `Profil de ${row.applicantName} approuvé par l'établissement.`
          : `Profil de ${row.applicantName} décliné par l'établissement.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `applications/${row.id}`);
    }
  };

  const saveInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewTarget?.id || !firebaseUser || !profile) return;
    try {
      const intId = newDocId('int');
      await Promise.all([
        updateDoc(doc(db, 'applications', interviewTarget.id), {
          interviewDate: interviewForm.interviewDate.slice(0, 40),
          interviewLocation: interviewForm.interviewLocation.trim().slice(0, 200),
          interviewNotes: interviewForm.interviewNotes.trim().slice(0, 1000),
          status: 'entretien_programme',
          updatedAt: serverTimestamp(),
        }),
        setDoc(doc(db, 'interviews', intId), {
          applicationId: interviewTarget.id,
          candidateId: interviewTarget.applicantId,
          candidateName: interviewTarget.applicantName,
          establishmentOwnerId: interviewTarget.establishmentOwnerId,
          establishmentName: interviewTarget.establishmentName || '',
          jobTitle: interviewTarget.jobTitle,
          scheduledAt: interviewForm.interviewDate.slice(0, 40),
          locationOrLink: interviewForm.interviewLocation.trim().slice(0, 240),
          participants: interviewForm.participants.trim().slice(0, 400),
          observations: interviewForm.interviewNotes.trim().slice(0, 1000),
          finalDecision: 'en_attente',
          createdBy: firebaseUser.uid,
          status: 'programme',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      ]);
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'ENTRETIEN_PROGRAMME',
        targetCollection: 'interviews',
        targetId: intId,
        summary: `Entretien programmé pour ${interviewTarget.applicantName} le ${interviewForm.interviewDate}`,
      });
      await sendNotification({
        recipientId: interviewTarget.applicantId,
        senderId: firebaseUser.uid,
        title: `Entretien programmé — ${interviewTarget.jobTitle}`,
        body: `Date : ${interviewForm.interviewDate.replace('T', ' ')} · Lieu/lien : ${interviewForm.interviewLocation}.`,
      });
      setNotice(`Entretien programmé et synchronisé dans le calendrier pour ${interviewTarget.applicantName}.`);
      setInterviewTarget(null);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'interviews');
    }
  };

  const savePlacement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placeTarget?.id || !firebaseUser || !profile) return;
    try {
      const plcId = newDocId('plc');
      const reference = generateUemCode('PLC');
      await Promise.all([
        updateDoc(doc(db, 'applications', placeTarget.id), {
          startServiceDate: placeForm.startServiceDate.slice(0, 30),
          integrationNotes: placeForm.integrationNotes.trim().slice(0, 1000),
          status: 'retenue',
          updatedAt: serverTimestamp(),
        }),
        setDoc(doc(db, 'placements', plcId), {
          reference,
          applicationId: placeTarget.id,
          professionalId: placeTarget.applicantId,
          professionalName: placeTarget.applicantName,
          establishmentOwnerId: placeTarget.establishmentOwnerId,
          establishmentName: placeTarget.establishmentName || 'Établissement partenaire',
          roleTitle: placeTarget.jobTitle,
          functionTitle: placeTarget.jobTitle,
          contractType: placeForm.contractType,
          startDate: placeForm.startServiceDate.slice(0, 30),
          status: 'placement_confirme',
          notes: placeForm.integrationNotes.trim().slice(0, 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      ]);
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'CREATION_PLACEMENT',
        targetCollection: 'placements',
        targetId: plcId,
        summary: `Placement ${reference} créé pour ${placeTarget.applicantName} (${placeTarget.jobTitle})`,
      });
      await sendNotification({
        recipientId: placeTarget.applicantId,
        senderId: firebaseUser.uid,
        title: `Placement confirmé (${reference})`,
        body: `Félicitations ! Votre placement pour « ${placeTarget.jobTitle} » débute le ${placeForm.startServiceDate}.`,
      });
      setNotice(`Placement ${reference} créé dans le module Placements.`);
      setPlaceTarget(null);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'placements');
    }
  };

  const transmitShortlist = async () => {
    if (!firebaseUser || !profile || !selectedOfferId || shortlistIds.length === 0) return;
    const offer = offers.find((o) => o.id === selectedOfferId);
    if (!offer?.id) return;
    setTransmitting(true);
    setNotice(null);
    try {
      let createdCount = 0;
      for (const proId of shortlistIds) {
        const pro = professionals.find((p) => p.id === proId);
        if (!pro) continue;
        const alreadyExists = rows.some(
          (r) =>
            r.jobOfferId === offer.id &&
            (r.applicantId === pro.ownerId || r.applicantName === pro.fullName)
        );
        if (alreadyExists) continue;
        const id = newDocId('app');
        const reference = generateUemCode('APP');
        await setDoc(doc(db, 'applications', id), {
          reference,
          applicantId: pro.ownerId,
          applicantName: pro.fullName,
          applicantUemId: pro.uemId || '',
          profession: pro.professionType || '',
          specialty: pro.specialty,
          jobOfferId: offer.id,
          jobTitle: offer.title,
          establishmentOwnerId: offer.createdBy,
          establishmentName: offer.establishmentName,
          motivation: `Profil présélectionné et transmis par l'équipe U.E.M. (${pro.yearsExperience ?? 0} ans d'exp.).`,
          documentsRef: pro.documentsRef || '',
          establishmentDecision: 'pending',
          status: 'preselectionnee',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await sendNotification({
          recipientId: offer.createdBy,
          senderId: firebaseUser.uid,
          title: `Profil présélectionné transmis (${reference})`,
          body: `U.E.M. vous propose ${pro.fullName} (${pro.specialty}) pour « ${offer.title} ».`,
        });
        createdCount += 1;
      }
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'TRANSMISSION_PRESELECTION',
        targetCollection: 'applications',
        targetId: offer.id,
        summary: `${createdCount} profil(s) présélectionné(s) transmis pour ${offer.title}`,
      });
      setShortlistIds([]);
      setNotice(`${createdCount} profil(s) présélectionné(s) transmis à ${offer.establishmentName}.`);
      setTab('pipeline');
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'applications');
    } finally {
      setTransmitting(false);
    }
  };

  const removeApp = async (row: ApplicationDoc) => {
    if (!row.id || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'applications', row.id));
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `applications/${row.id}`);
    }
  };

  const uniqueProfessions = Array.from(
    new Set(professionals.map((p) => p.professionType).filter(Boolean) as string[])
  ).sort();

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Candidatures, sélection & mise en relation"
        subtitle="Suivi en 8 statuts, retrait candidat, validation établissement, présélection multicritère contrôlée par l'équipe U.E.M."
      />

      {canRecruit && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setTab('pipeline')}
            className={`border-b-2 px-4 py-2 text-sm font-medium ${
              tab === 'pipeline'
                ? 'border-[#2567E8] text-[#2567E8]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Candidatures ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('matching')}
            className={`border-b-2 px-4 py-2 text-sm font-medium ${
              tab === 'matching'
                ? 'border-[#088A26] text-[#088A26]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Sélection &amp; mise en relation ({professionals.length})
          </button>
        </div>
      )}

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {tab === 'matching' && canRecruit ? (
        <div className="space-y-4">
          <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
            <input
              value={matchSearch}
              onChange={(e) => setMatchSearch(e.target.value)}
              placeholder="Spécialité, compétence, diplôme, ville..."
              className={`${inputClass} lg:col-span-2`}
            />
            <select
              value={matchProfession}
              onChange={(e) => setMatchProfession(e.target.value)}
              className={inputClass}
              aria-label="Profession"
            >
              <option value="">Toutes professions</option>
              {uniqueProfessions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={60}
              value={matchMinExp}
              onChange={(e) => setMatchMinExp(e.target.value)}
              placeholder="Exp. min (ans)"
              className={inputClass}
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={matchOnlyAvailable}
                onChange={(e) => setMatchOnlyAvailable(e.target.checked)}
                className="h-4 w-4 accent-[#088A26]"
              />
              <span>Disponibles uniquement</span>
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-3 border border-[#2567E8]/20 bg-[#EDF4FF] p-4">
            <div className="min-w-[240px] flex-1">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Offre cible pour transmission de la présélection
              </label>
              <select
                value={selectedOfferId}
                onChange={(e) => setSelectedOfferId(e.target.value)}
                className={inputClass}
              >
                <option value="">— Choisir une offre —</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title} — {o.establishmentName} ({o.location})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedOfferId || shortlistIds.length === 0 || transmitting}
              onClick={() => void transmitShortlist()}
              className={greenBtnClass}
            >
              <Send className="h-4 w-4" />
              <span>
                {transmitting
                  ? 'Transmission...'
                  : `Transmettre ${shortlistIds.length} profil(s) à l'établissement`}
              </span>
            </button>
          </div>

          {matchedPros.length === 0 ? (
            <EmptyState
              title="Aucun profil correspondant"
              description="Ajustez les critères de recherche pour comparer les professionnels inscrits."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-3">Sélection</th>
                    <th className="px-4 py-3">Professionnel</th>
                    <th className="px-4 py-3">Profession / Spécialité</th>
                    <th className="px-4 py-3">Diplômes &amp; compétences</th>
                    <th className="px-4 py-3">Exp.</th>
                    <th className="px-4 py-3">Localisation</th>
                    <th className="px-4 py-3">Vérification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {matchedPros.map((p) => {
                    const checked = p.id ? shortlistIds.includes(p.id) : false;
                    return (
                      <tr key={p.id} className={checked ? 'bg-[#E8FCEC]/50' : 'hover:bg-slate-50/70'}>
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (!p.id) return;
                              setShortlistIds((prev) =>
                                e.target.checked ? [...prev, p.id!] : prev.filter((id) => id !== p.id)
                              );
                            }}
                            aria-label={`Présélectionner ${p.fullName}`}
                            className="h-4 w-4 accent-[#088A26]"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{p.fullName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{p.uemId || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800">{p.professionType || '—'}</p>
                          <p className="text-slate-500">{p.specialty}</p>
                        </td>
                        <td className="max-w-[240px] px-4 py-3 text-xs text-slate-600">
                          <p className="truncate">{p.diplomas || '—'}</p>
                          <p className="truncate text-slate-500">{p.skills || ''}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {p.yearsExperience ?? 0} an(s)
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {[p.city, p.province].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <StatusText status={p.verificationStatus} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-3 border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Référence, candidat, poste, établissement..."
                className={`${inputClass} pl-9`}
              />
            </div>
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
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className={inputClass}
              aria-label="Filtrer par statut"
            >
              <option value="">Tous les statuts</option>
              {PIPELINE_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <LoadingRows rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="Aucune candidature trouvée"
              description="Les candidatures soumises sur les offres médicales et les présélections transmises apparaîtront ici."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[940px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Réf. &amp; Candidat</th>
                    <th className="px-4 py-3">Poste &amp; structure</th>
                    <th className="px-4 py-3">Entretien</th>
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
                        <p className="font-medium text-slate-900">{row.applicantName}</p>
                        <p className="text-xs text-slate-500">
                          {[row.profession, row.specialty].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">{row.jobTitle}</p>
                        <p className="text-xs text-slate-500">
                          {row.establishmentName || '—'} · {formatTimestamp(row.createdAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {row.interviewDate ? (
                          <>
                            <p className="font-mono tabular-nums text-[#2567E8]">
                              {row.interviewDate.replace('T', ' ')}
                            </p>
                            <p className="text-slate-500">{row.interviewLocation || ''}</p>
                          </>
                        ) : (
                          <span className="text-slate-400">Non planifié</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {canRecruit ? (
                          <select
                            value={row.status}
                            onChange={(e) =>
                              void updateStatus(row, e.target.value as ApplicationStatus)
                            }
                            className="border border-slate-300 bg-white px-2 py-1 text-xs"
                            aria-label="Changer le statut"
                          >
                            {PIPELINE_STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        ) : (
                          <StatusText status={row.status} />
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isEstablishment &&
                            row.status !== 'retiree_candidat' &&
                            row.status !== 'retenue' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void setEstablishmentDecision(row, 'approved')}
                                  className="inline-flex items-center gap-1 border border-[#088A26]/40 bg-[#E8FCEC] px-2 py-1 text-xs font-medium text-[#088A26]"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Approuver</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void setEstablishmentDecision(row, 'rejected')}
                                  className="inline-flex items-center gap-1 border border-[#B42318]/30 bg-[#FEF3F2] px-2 py-1 text-xs font-medium text-[#B42318]"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Décliner</span>
                                </button>
                              </>
                            )}
                          {canRecruit && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setInterviewTarget(row);
                                  setInterviewForm({
                                    interviewDate: row.interviewDate || '',
                                    interviewLocation: row.interviewLocation || 'Siège U.E.M. — Kinshasa',
                                    participants: '',
                                    interviewNotes: row.interviewNotes || '',
                                  });
                                }}
                                title="Programmer un entretien"
                                className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <Calendar className="h-3.5 w-3.5 text-[#2567E8]" />
                                <span>Entretien</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPlaceTarget(row);
                                  setPlaceForm({
                                    startServiceDate:
                                      row.startServiceDate || new Date().toISOString().slice(0, 10),
                                    contractType: 'CDD',
                                    integrationNotes: row.integrationNotes || '',
                                  });
                                }}
                                title="Créer un placement"
                                className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <UserCheck className="h-3.5 w-3.5 text-[#088A26]" />
                                <span>Placer</span>
                              </button>
                            </>
                          )}
                          {row.applicantId === firebaseUser?.uid &&
                            row.status !== 'retiree_candidat' &&
                            row.status !== 'retenue' && (
                              <button
                                type="button"
                                onClick={() => void withdrawOwn(row)}
                                className="border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                              >
                                Retirer
                              </button>
                            )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void removeApp(row)}
                              aria-label="Supprimer la candidature"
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
      )}

      <ModalDialog
        open={Boolean(interviewTarget)}
        title={`Programmer un entretien — ${interviewTarget?.applicantName || ''}`}
        onClose={() => setInterviewTarget(null)}
      >
        <form onSubmit={saveInterview} className="space-y-4">
          <Field label="Date et heure de l'entretien" required>
            <input
              type="datetime-local"
              required
              value={interviewForm.interviewDate}
              onChange={(e) => setInterviewForm({ ...interviewForm, interviewDate: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Lieu ou lien visio (https://...)" required>
            <input
              required
              value={interviewForm.interviewLocation}
              onChange={(e) =>
                setInterviewForm({ ...interviewForm, interviewLocation: e.target.value })
              }
              className={inputClass}
            />
          </Field>
          <Field label="Participants (recruteurs / représentants)">
            <input
              value={interviewForm.participants}
              onChange={(e) => setInterviewForm({ ...interviewForm, participants: e.target.value })}
              placeholder="Ex. DRH U.E.M., Directeur médical..."
              className={inputClass}
            />
          </Field>
          <Field label="Notes de préparation / consignes">
            <textarea
              rows={3}
              value={interviewForm.interviewNotes}
              onChange={(e) => setInterviewForm({ ...interviewForm, interviewNotes: e.target.value })}
              className={inputClass}
            />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setInterviewTarget(null)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" className={primaryBtnClass}>Confirmer l&apos;entretien</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(placeTarget)}
        title={`Créer le placement — ${placeTarget?.applicantName || ''}`}
        onClose={() => setPlaceTarget(null)}
      >
        <form onSubmit={savePlacement} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date de prise de service" required>
              <input
                type="date"
                required
                value={placeForm.startServiceDate}
                onChange={(e) => setPlaceForm({ ...placeForm, startServiceDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Type de contrat">
              <select
                value={placeForm.contractType}
                onChange={(e) => setPlaceForm({ ...placeForm, contractType: e.target.value })}
                className={inputClass}
              >
                <option value="CDI">CDI</option>
                <option value="CDD">CDD</option>
                <option value="Vacation">Vacation</option>
                <option value="Remplacement">Remplacement</option>
                <option value="Stage">Stage</option>
              </select>
            </Field>
          </div>
          <Field label="Observations et conditions convenues">
            <textarea
              rows={3}
              value={placeForm.integrationNotes}
              onChange={(e) => setPlaceForm({ ...placeForm, integrationNotes: e.target.value })}
              placeholder="Conditions d'accueil, période d'essai, tuteur..."
              className={inputClass}
            />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setPlaceTarget(null)} className={secondaryBtnClass}>
              Annuler
            </button>
            <button type="submit" className={greenBtnClass}>Confirmer le placement</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
