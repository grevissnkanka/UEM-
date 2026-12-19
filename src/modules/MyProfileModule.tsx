import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import {
  CheckCircle2,
  KeyRound,
  MailCheck,
  Printer,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  db,
  formatDateTime,
  formatTimestamp,
  handleFirestoreError,
  OperationType,
  storage,
} from '../lib/firebase';
import { logAudit } from '../lib/audit';
import {
  ACCOUNT_STATUS_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  statusColorClass,
} from '../lib/permissions';
import { escapeHtml, printOfficialDocument } from '../lib/printUtils';
import { useAuth } from '../contexts/AuthContext';
import {
  Field,
  greenBtnClass,
  inputClass,
  LoadingRows,
  primaryBtnClass,
  secondaryBtnClass,
  SectionHeader,
  StatusText,
} from '../components/ui/DataPrimitives';
import {
  generateUemCode,
  type EstablishmentDoc,
  type ProfessionalDoc,
  type StudentDoc,
} from '../types/uem';

export const MyProfileModule: React.FC = () => {
  const {
    firebaseUser,
    profile,
    privateInfo,
    emailVerified,
    hasPasswordProvider,
    refreshProfile,
    resendVerificationEmail,
    refreshEmailVerified,
    changePassword,
  } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Common user profile fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Common PII private fields
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Kinshasa');

  // Security fields
  const [secNotice, setSecNotice] = useState<string | null>(null);
  const [secError, setSecError] = useState<string | null>(null);
  const [secBusy, setSecBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Professional sheet photo (compact dataURL fallback for printable card)
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Professional fields
  const [pro, setPro] = useState<Partial<ProfessionalDoc>>({
    uemId: '',
    fullName: '',
    specialty: '',
    professionType: 'Médecin',
    licenseNumber: '',
    yearsExperience: 0,
    photoDataUrl: '',
    academicBackground: '',
    summary: '',
    skills: '',
    diplomas: '',
    experiences: '',
    availability: 'available',
    verificationStatus: 'pending',
  });

  // Establishment fields
  const [est, setEst] = useState<Partial<EstablishmentDoc>>({
    uemId: '',
    name: '',
    facilityType: 'Clinique',
    registrationNumber: '',
    address: '',
    commune: '',
    responsibleName: '',
    responsibleRole: 'Directeur médical',
    contactPhone: '',
    contactEmail: '',
    services: '',
    staffNeeds: '',
    openPositions: 0,
    desiredProfiles: '',
    desiredContractType: 'CDD',
    recruitmentConditions: '',
    status: 'pending',
  });

  // Student fields
  const [stu, setStu] = useState<Partial<StudentDoc>>({
    fullName: '',
    institution: '',
    studyLevel: 'Licence',
    fieldOfStudy: '',
    status: 'active',
  });

  const [docExists, setDocExists] = useState(false);

  const isPublicDossierRole =
    profile?.role === 'professionnel' ||
    profile?.role === 'etablissement' ||
    profile?.role === 'etudiant';

  useEffect(() => {
    if (!firebaseUser || !profile) return;
    let active = true;

    async function load() {
      setLoading(true);
      const nameParts = (profile?.displayName || '').trim().split(/\s+/);
      setFirstName(profile?.firstName || nameParts[0] || '');
      setLastName(profile?.lastName || nameParts.slice(1).join(' ') || '');
      setJobTitle(profile?.jobTitle || '');
      setOrganization(profile?.organization || '');
      setAvatarUrl(profile?.photoURL || '');

      setPhone(privateInfo?.phone || '');
      setAddress(privateInfo?.address || '');
      setCity(privateInfo?.city || 'Kinshasa');

      try {
        if (profile?.role === 'professionnel') {
          const snap = await getDoc(doc(db, 'professionals', firebaseUser!.uid));
          if (!active) return;
          if (snap.exists()) {
            setDocExists(true);
            setPro(snap.data() as ProfessionalDoc);
          } else {
            setPro((prev) => ({ ...prev, fullName: profile.displayName }));
          }
        } else if (profile?.role === 'etablissement') {
          const snap = await getDoc(doc(db, 'establishments', firebaseUser!.uid));
          if (!active) return;
          if (snap.exists()) {
            setDocExists(true);
            setEst(snap.data() as EstablishmentDoc);
          } else {
            setEst((prev) => ({
              ...prev,
              name: profile.organization || '',
              responsibleName: profile.displayName,
              contactEmail: firebaseUser!.email || '',
            }));
          }
        } else if (profile?.role === 'etudiant') {
          const snap = await getDoc(doc(db, 'students', firebaseUser!.uid));
          if (!active) return;
          if (snap.exists()) {
            setDocExists(true);
            setStu(snap.data() as StudentDoc);
          } else {
            setStu((prev) => ({
              ...prev,
              fullName: profile.displayName,
              institution: profile.organization || '',
            }));
          }
        }
      } catch (error) {
        if (!active) return;
        handleFirestoreError(error, OperationType.GET, 'myProfile');
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, profile, privateInfo]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!firebaseUser || !profile) return;
    setAvatarError(null);
    setAvatarNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Veuillez sélectionner une image (JPG, PNG ou WebP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError('Image trop volumineuse (maximum 2 Mo).');
      return;
    }
    setUploadingAvatar(true);
    try {
      const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'jpg';
      const path = `avatars/${firebaseUser.uid}/profile_${Date.now()}.${ext}`;
      const fileRef = storageRef(storage, path);
      await uploadBytes(fileRef, file, { contentType: file.type });
      const downloadUrl = await getDownloadURL(fileRef);
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        photoURL: downloadUrl.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      setAvatarUrl(downloadUrl);
      await refreshProfile();
      setAvatarNotice('Photo de profil téléversée sur Firebase Storage.');
    } catch {
      setAvatarError(
        "Le téléversement vers Firebase Storage a échoué. Vérifiez que Firebase Storage et les règles storage.rules sont activés dans la console Firebase."
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSaving(true);
    setNotice(null);
    setErrorMsg(null);

    try {
      const cleanFirst = firstName.trim().slice(0, 60);
      const cleanLast = lastName.trim().slice(0, 60);
      const computedDisplayName =
        `${cleanFirst} ${cleanLast}`.trim().slice(0, 120) || profile.displayName;

      // 1. Update public user profile allowed fields (never role or status)
      const userPatch: Record<string, unknown> = {
        displayName: computedDisplayName,
        updatedAt: serverTimestamp(),
      };
      if (cleanFirst) userPatch.firstName = cleanFirst;
      if (cleanLast) userPatch.lastName = cleanLast;
      if (jobTitle.trim()) userPatch.jobTitle = jobTitle.trim().slice(0, 100);
      if (organization.trim()) userPatch.organization = organization.trim().slice(0, 160);
      if (avatarUrl.trim() && /^https?:\/\//i.test(avatarUrl.trim())) {
        userPatch.photoURL = avatarUrl.trim().slice(0, 500);
      }
      await updateDoc(doc(db, 'users', firebaseUser.uid), userPatch);

      // 2. Save private PII info
      await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
        uid: firebaseUser.uid,
        email: (firebaseUser.email || '').slice(0, 160),
        phone: phone.trim().slice(0, 40),
        address: address.trim().slice(0, 240),
        city: city.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      });

      // 3. Save role-specific dossier
      if (profile.role === 'professionnel') {
        const ref = doc(db, 'professionals', firebaseUser.uid);
        const payload = {
          fullName: (pro.fullName || computedDisplayName).trim().slice(0, 120),
          specialty: (pro.specialty || 'Médecine générale').trim().slice(0, 120),
          professionType: (pro.professionType || '').trim().slice(0, 80),
          licenseNumber: (pro.licenseNumber || '').trim().slice(0, 80),
          yearsExperience: Math.max(0, Math.min(70, Number(pro.yearsExperience) || 0)),
          city: city.trim().slice(0, 80),
          phone: phone.trim().slice(0, 40),
          photoDataUrl: (pro.photoDataUrl || '').slice(0, 260000),
          academicBackground: (pro.academicBackground || '').trim().slice(0, 1500),
          summary: (pro.summary || '').trim().slice(0, 1500),
          skills: (pro.skills || '').trim().slice(0, 600),
          diplomas: (pro.diplomas || '').trim().slice(0, 1000),
          experiences: (pro.experiences || '').trim().slice(0, 2000),
          availability: pro.availability || 'available',
          updatedAt: serverTimestamp(),
        };
        if (docExists) {
          await updateDoc(ref, payload);
        } else {
          const code = generateUemCode('PRO');
          await setDoc(ref, {
            ownerId: firebaseUser.uid,
            uemId: code,
            verificationStatus: 'pending',
            ...payload,
            createdAt: serverTimestamp(),
          });
          setPro((prev) => ({ ...prev, uemId: code }));
          setDocExists(true);
        }
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MISE_A_JOUR_DOSSIER_PROFESSIONNEL',
          targetCollection: 'professionals',
          targetId: firebaseUser.uid,
          summary: `Dossier mis à jour : ${payload.fullName}`,
        });
      } else if (profile.role === 'etablissement') {
        const ref = doc(db, 'establishments', firebaseUser.uid);
        const payload = {
          name: (est.name || organization || 'Établissement').trim().slice(0, 160),
          facilityType: (est.facilityType || 'Clinique').trim().slice(0, 80),
          registrationNumber: (est.registrationNumber || '').trim().slice(0, 80),
          address: (est.address || address).trim().slice(0, 240),
          commune: (est.commune || '').trim().slice(0, 80),
          city: city.trim().slice(0, 80),
          responsibleName: (est.responsibleName || computedDisplayName).trim().slice(0, 120),
          responsibleRole: (est.responsibleRole || '').trim().slice(0, 80),
          contactPhone: (est.contactPhone || phone).trim().slice(0, 40),
          contactEmail: (est.contactEmail || firebaseUser.email || '').trim().slice(0, 160),
          services: (est.services || '').trim().slice(0, 1000),
          staffNeeds: (est.staffNeeds || '').trim().slice(0, 1000),
          openPositions: Math.max(0, Math.min(500, Number(est.openPositions) || 0)),
          desiredProfiles: (est.desiredProfiles || '').trim().slice(0, 800),
          desiredContractType: (est.desiredContractType || '').trim().slice(0, 80),
          recruitmentConditions: (est.recruitmentConditions || '').trim().slice(0, 1000),
          updatedAt: serverTimestamp(),
        };
        if (docExists) {
          await updateDoc(ref, payload);
        } else {
          const code = generateUemCode('EST');
          await setDoc(ref, {
            ownerId: firebaseUser.uid,
            uemId: code,
            status: 'pending',
            ...payload,
            createdAt: serverTimestamp(),
          });
          setEst((prev) => ({ ...prev, uemId: code }));
          setDocExists(true);
        }
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MISE_A_JOUR_ETABLISSEMENT',
          targetCollection: 'establishments',
          targetId: firebaseUser.uid,
          summary: `Fiche établissement mise à jour : ${payload.name}`,
        });
      } else if (profile.role === 'etudiant') {
        const ref = doc(db, 'students', firebaseUser.uid);
        const payload = {
          fullName: (stu.fullName || computedDisplayName).trim().slice(0, 120),
          institution: (stu.institution || organization || 'Université').trim().slice(0, 160),
          studyLevel: (stu.studyLevel || 'Licence').trim().slice(0, 80),
          fieldOfStudy: (stu.fieldOfStudy || 'Sciences infirmières').trim().slice(0, 120),
          city: city.trim().slice(0, 80),
          updatedAt: serverTimestamp(),
        };
        if (docExists) {
          await updateDoc(ref, payload);
        } else {
          await setDoc(ref, {
            ownerId: firebaseUser.uid,
            status: 'active',
            ...payload,
            createdAt: serverTimestamp(),
          });
          setDocExists(true);
        }
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MISE_A_JOUR_PROFIL_ETUDIANT',
          targetCollection: 'students',
          targetId: firebaseUser.uid,
          summary: `Profil académique mis à jour : ${payload.fullName}`,
        });
      } else {
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MISE_A_JOUR_PROFIL',
          targetCollection: 'users',
          targetId: firebaseUser.uid,
          summary: `Profil mis à jour par ${computedDisplayName}`,
        });
      }

      await refreshProfile();
      setNotice('Vos informations ont été enregistrées dans Firestore.');
    } catch (error) {
      setErrorMsg("L'enregistrement a échoué. Vérifiez vos champs et réessayez.");
      handleFirestoreError(error, OperationType.WRITE, 'myProfile');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Veuillez choisir une image JPG ou PNG.');
      return;
    }
    if (file.size > 180 * 1024) {
      setPhotoError('Image trop volumineuse (max 180 Ko).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.length > 260000) {
        setPhotoError('La photo dépasse la taille autorisée.');
        return;
      }
      setPro((prev) => ({ ...prev, photoDataUrl: result }));
    };
    reader.readAsDataURL(file);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecNotice(null);
    setSecError(null);
    if (newPassword.length < 8) {
      setSecError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecError('La confirmation du mot de passe ne correspond pas.');
      return;
    }
    setSecBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSecNotice('Votre mot de passe a été modifié avec succès.');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setSecNotice(null);
    setSecError(null);
    setSecBusy(true);
    try {
      await resendVerificationEmail();
      setSecNotice('E-mail de vérification envoyé.');
    } catch (err) {
      setSecError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setSecNotice(null);
    setSecError(null);
    setSecBusy(true);
    try {
      const ok = await refreshEmailVerified();
      if (ok) {
        setSecNotice('Votre adresse e-mail est vérifiée.');
      } else {
        setSecError("Votre adresse e-mail n'est pas encore confirmée.");
      }
    } catch {
      setSecError('Impossible de vérifier le statut.');
    } finally {
      setSecBusy(false);
    }
  };

  const handlePrintSheet = () => {
    if (!profile) return;
    if (profile.role === 'professionnel') {
      const photo = pro.photoDataUrl
        ? `<div style="float:right;margin-left:16px;"><img src="${pro.photoDataUrl}" alt="Photo" style="width:92px;height:110px;object-fit:cover;border:1px solid #cbd5e1;" /></div>`
        : '';
      printOfficialDocument(
        `Fiche UEM - ${pro.fullName || profile.displayName}`,
        `${photo}
        <h1>Fiche d'inscription — Professionnel de santé</h1>
        <p class="sub">N° U.E.M. : ${escapeHtml(pro.uemId || profile.uemCode || 'En attente d’attribution')}</p>
        <div class="grid">
          <div class="row"><div class="cell-k">Nom complet</div><div class="cell-v">${escapeHtml(pro.fullName || profile.displayName)}</div></div>
          <div class="row"><div class="cell-k">Catégorie</div><div class="cell-v">${escapeHtml(pro.professionType || '—')}</div></div>
          <div class="row"><div class="cell-k">Spécialité</div><div class="cell-v">${escapeHtml(pro.specialty || '—')}</div></div>
          <div class="row"><div class="cell-k">N° d'ordre</div><div class="cell-v">${escapeHtml(pro.licenseNumber || '—')}</div></div>
          <div class="row"><div class="cell-k">Expérience</div><div class="cell-v">${pro.yearsExperience ?? 0} an(s)</div></div>
          <div class="row"><div class="cell-k">Téléphone</div><div class="cell-v">${escapeHtml(phone || '—')}</div></div>
          <div class="row"><div class="cell-k">Ville</div><div class="cell-v">${escapeHtml(city || '—')}</div></div>
          <div class="row"><div class="cell-k">Disponibilité</div><div class="cell-v">${escapeHtml(STATUS_LABELS[pro.availability || 'available'])}</div></div>
        </div>
        ${pro.academicBackground ? `<div class="block"><h2>Parcours académique</h2><p>${escapeHtml(pro.academicBackground)}</p></div>` : ''}
        ${pro.diplomas ? `<div class="block"><h2>Diplômes et attestations</h2><p>${escapeHtml(pro.diplomas)}</p></div>` : ''}
        ${pro.experiences ? `<div class="block"><h2>Expériences professionnelles</h2><p>${escapeHtml(pro.experiences)}</p></div>` : ''}
        ${pro.skills ? `<div class="block"><h2>Compétences</h2><p>${escapeHtml(pro.skills)}</p></div>` : ''}`
      );
    } else if (profile.role === 'etablissement') {
      printOfficialDocument(
        `Fiche Etablissement - ${est.name || profile.organization || ''}`,
        `<h1>Fiche d'inscription — Établissement de soins</h1>
        <p class="sub">N° U.E.M. : ${escapeHtml(est.uemId || profile.uemCode || 'En attente d’attribution')}</p>
        <div class="grid">
          <div class="row"><div class="cell-k">Nom</div><div class="cell-v">${escapeHtml(est.name || '—')}</div></div>
          <div class="row"><div class="cell-k">Type</div><div class="cell-v">${escapeHtml(est.facilityType || '—')}</div></div>
          <div class="row"><div class="cell-k">Adresse</div><div class="cell-v">${escapeHtml(est.address || address || '—')}</div></div>
          <div class="row"><div class="cell-k">Commune / Ville</div><div class="cell-v">${escapeHtml([est.commune, city].filter(Boolean).join(', ') || '—')}</div></div>
          <div class="row"><div class="cell-k">Responsable</div><div class="cell-v">${escapeHtml(est.responsibleName || '—')}</div></div>
          <div class="row"><div class="cell-k">Postes disponibles</div><div class="cell-v">${est.openPositions ?? 0}</div></div>
        </div>
        ${est.services ? `<div class="block"><h2>Services disponibles</h2><p>${escapeHtml(est.services)}</p></div>` : ''}
        ${est.staffNeeds ? `<div class="block"><h2>Besoins en personnel</h2><p>${escapeHtml(est.staffNeeds)}</p></div>` : ''}
        ${est.desiredProfiles ? `<div class="block"><h2>Profils recherchés</h2><p>${escapeHtml(est.desiredProfiles)}</p></div>` : ''}
        ${est.recruitmentConditions ? `<div class="block"><h2>Conditions de recrutement</h2><p>${escapeHtml(est.recruitmentConditions)}</p></div>` : ''}`
      );
    }
  };

  if (loading || !profile) return <LoadingRows rows={6} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Mon profil & sécurité du compte"
        subtitle="Consultez votre identifiant U.E.M., mettez à jour vos informations autorisées et gérez la sécurité de votre compte."
        action={
          <div className="flex flex-wrap items-center gap-3">
            {docExists && (profile.role === 'professionnel' || profile.role === 'etablissement') && (
              <button type="button" onClick={handlePrintSheet} className={secondaryBtnClass}>
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Télécharger / Imprimer ma fiche</span>
              </button>
            )}
            {profile.role === 'professionnel' && docExists ? (
              <StatusText status={pro.verificationStatus || 'pending'} />
            ) : profile.role === 'etablissement' && docExists ? (
              <StatusText status={est.status || 'pending'} />
            ) : profile.role === 'etudiant' && docExists ? (
              <StatusText status={stu.status || 'active'} />
            ) : null}
          </div>
        }
      />

      {/* Account Summary Strip */}
      <div className="grid gap-4 border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-1">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="Photo de profil"
              className="h-14 w-14 shrink-0 border border-slate-300 object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center border border-slate-200 bg-[#EDF4FF] font-display text-lg font-bold text-[#2567E8]">
              {(profile.displayName || 'U').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold text-slate-900">
              {profile.displayName}
            </p>
            <p className="truncate text-xs text-[#088A26]">{ROLE_LABELS[profile.role]}</p>
            <label className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#2567E8] hover:underline">
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>{uploadingAvatar ? 'Envoi...' : 'Changer la photo'}</span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingAvatar}
                onChange={(e) => void handleAvatarUpload(e)}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
          <p className="text-[11px] font-medium text-slate-500">Code d&apos;identification</p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
            {profile.uemCode || pro.uemId || est.uemId || 'En cours d’attribution'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Créé le {formatTimestamp(profile.createdAt)}</p>
        </div>

        <div className="border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
          <p className="text-[11px] font-medium text-slate-500">Statut du compte</p>
          <p className={`mt-0.5 text-xs font-semibold ${statusColorClass(profile.status)}`}>
            {ACCOUNT_STATUS_LABELS[profile.status]}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Dernière connexion : {formatDateTime(profile.lastLoginAt)}
          </p>
        </div>

        <div className="border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
          <p className="text-[11px] font-medium text-slate-500">E-mail de connexion</p>
          <p className="mt-0.5 truncate font-mono text-xs text-slate-900">
            {firebaseUser?.email || '—'}
          </p>
          <p className={`mt-1 text-[11px] font-medium ${emailVerified ? 'text-[#088A26]' : 'text-[#B42318]'}`}>
            {emailVerified ? 'Adresse vérifiée' : 'Non vérifiée'}
          </p>
        </div>

        {(avatarNotice || avatarError) && (
          <div className="sm:col-span-2 lg:col-span-4">
            {avatarNotice && (
              <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-3 py-2 text-xs text-[#088A26]">
                {avatarNotice}
              </p>
            )}
            {avatarError && (
              <p className="border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
                {avatarError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Profile & Role-specific Dossier Form */}
      <form onSubmit={handleSave} className="space-y-6 border border-slate-200 bg-white p-6">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Informations personnelles du compte
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Le rôle et le statut du compte ne peuvent être modifiés que par l&apos;administration autorisée.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Prénom" required>
              <input
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Nom" required>
              <input
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Fonction / Profession">
              <input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="Ex. Médecin, RH, Directeur administratif"
                className={inputClass}
              />
            </Field>
            <Field label="Structure / Organisation">
              <input
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Ex. U.E.M. Kinshasa"
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        {isPublicDossierRole && (
          <div className="border-t border-slate-200 pt-5">
            <h2 className="mb-4 font-display text-base font-bold text-slate-900">
              {profile.role === 'professionnel'
                ? 'Dossier & CV numérique'
                : profile.role === 'etablissement'
                ? 'Fiche établissement de soins'
                : 'Profil académique'}
            </h2>

            {profile.role === 'professionnel' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-4 border border-slate-200 bg-slate-50 p-3">
                  {pro.photoDataUrl ? (
                    <img
                      src={pro.photoDataUrl}
                      alt="Photo d'identité"
                      className="h-16 w-16 border border-slate-300 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center border border-dashed border-slate-300 bg-white text-[11px] text-slate-400">
                      Photo
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Photo d&apos;identité pour la fiche imprimable</span>
                      <input type="file" accept="image/*" onChange={handlePhotoChange} className="sr-only" />
                    </label>
                    <p className="text-[11px] text-slate-500">JPG ou PNG, maximum 180 Ko.</p>
                    {photoError && <p className="text-xs text-[#B42318]">{photoError}</p>}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nom complet sur le CV" required>
                    <input
                      required
                      value={pro.fullName || ''}
                      onChange={(e) => setPro({ ...pro, fullName: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Spécialité principale" required>
                    <input
                      required
                      value={pro.specialty || ''}
                      onChange={(e) => setPro({ ...pro, specialty: e.target.value })}
                      placeholder="Ex. Médecine interne, Pédiatrie, Soins infirmiers"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Catégorie professionnelle">
                    <select
                      value={pro.professionType || 'Médecin'}
                      onChange={(e) => setPro({ ...pro, professionType: e.target.value })}
                      className={inputClass}
                    >
                      <option value="Médecin">Médecin</option>
                      <option value="Infirmier / Infirmière">Infirmier / Infirmière</option>
                      <option value="Sage-femme">Sage-femme</option>
                      <option value="Pharmacien">Pharmacien</option>
                      <option value="Biologiste médical">Biologiste médical</option>
                      <option value="Technicien de laboratoire">Technicien de laboratoire</option>
                      <option value="Kinésithérapeute">Kinésithérapeute</option>
                      <option value="Aide-soignant">Aide-soignant</option>
                      <option value="Autre">Autre</option>
                    </select>
                  </Field>
                  <Field label="Numéro d'ordre / agrément">
                    <input
                      value={pro.licenseNumber || ''}
                      onChange={(e) => setPro({ ...pro, licenseNumber: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Années d'expérience">
                    <input
                      type="number"
                      min={0}
                      max={70}
                      value={pro.yearsExperience ?? 0}
                      onChange={(e) => setPro({ ...pro, yearsExperience: Number(e.target.value) })}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </Field>
                  <Field label="Disponibilité">
                    <select
                      value={pro.availability || 'available'}
                      onChange={(e) =>
                        setPro({
                          ...pro,
                          availability: e.target.value as ProfessionalDoc['availability'],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="available">Disponible</option>
                      <option value="placed">Actuellement placé</option>
                      <option value="unavailable">Indisponible</option>
                    </select>
                  </Field>
                </div>
                <Field label="Présentation professionnelle">
                  <textarea
                    rows={3}
                    value={pro.summary || ''}
                    onChange={(e) => setPro({ ...pro, summary: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Compétences clés">
                  <textarea
                    rows={2}
                    value={pro.skills || ''}
                    onChange={(e) => setPro({ ...pro, skills: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Parcours académique">
                  <textarea
                    rows={2}
                    value={pro.academicBackground || ''}
                    onChange={(e) => setPro({ ...pro, academicBackground: e.target.value })}
                    placeholder="Universités, instituts supérieurs, années..."
                    className={inputClass}
                  />
                </Field>
                <Field label="Diplômes et attestations">
                  <textarea
                    rows={3}
                    value={pro.diplomas || ''}
                    onChange={(e) => setPro({ ...pro, diplomas: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Expériences professionnelles">
                  <textarea
                    rows={4}
                    value={pro.experiences || ''}
                    onChange={(e) => setPro({ ...pro, experiences: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>
            )}

            {profile.role === 'etablissement' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nom de l'établissement" required>
                  <input
                    required
                    value={est.name || ''}
                    onChange={(e) => setEst({ ...est, name: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Type de structure" required>
                  <select
                    value={est.facilityType || 'Clinique'}
                    onChange={(e) => setEst({ ...est, facilityType: e.target.value })}
                    className={inputClass}
                  >
                    <option value="Hôpital général">Hôpital général</option>
                    <option value="Clinique">Clinique</option>
                    <option value="Centre de santé">Centre de santé</option>
                    <option value="Maternité">Maternité</option>
                    <option value="Laboratoire">Laboratoire</option>
                    <option value="Pharmacie">Pharmacie</option>
                    <option value="ONG / Structure sanitaire">ONG / Structure sanitaire</option>
                  </select>
                </Field>
                <Field label="Numéro d'enregistrement administratif">
                  <input
                    value={est.registrationNumber || ''}
                    onChange={(e) => setEst({ ...est, registrationNumber: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Commune">
                  <input
                    value={est.commune || ''}
                    onChange={(e) => setEst({ ...est, commune: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Nom du responsable" required>
                  <input
                    required
                    value={est.responsibleName || ''}
                    onChange={(e) => setEst({ ...est, responsibleName: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Fonction du responsable">
                  <input
                    value={est.responsibleRole || ''}
                    onChange={(e) => setEst({ ...est, responsibleRole: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Téléphone de contact">
                  <input
                    value={est.contactPhone || ''}
                    onChange={(e) => setEst({ ...est, contactPhone: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Adresse complète">
                  <input
                    value={est.address || ''}
                    onChange={(e) => setEst({ ...est, address: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="E-mail de l'établissement">
                  <input
                    type="email"
                    value={est.contactEmail || ''}
                    onChange={(e) => setEst({ ...est, contactEmail: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Nombre de postes disponibles">
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={est.openPositions ?? 0}
                    onChange={(e) => setEst({ ...est, openPositions: Number(e.target.value) })}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Type de contrat souhaité">
                  <select
                    value={est.desiredContractType || 'CDD'}
                    onChange={(e) => setEst({ ...est, desiredContractType: e.target.value })}
                    className={inputClass}
                  >
                    <option value="CDI">CDI</option>
                    <option value="CDD">CDD</option>
                    <option value="Vacation">Vacation</option>
                    <option value="Remplacement">Remplacement</option>
                    <option value="Stage">Stage</option>
                  </select>
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Services médicaux disponibles">
                    <textarea
                      rows={2}
                      value={est.services || ''}
                      onChange={(e) => setEst({ ...est, services: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Besoins en personnel">
                    <textarea
                      rows={2}
                      value={est.staffNeeds || ''}
                      onChange={(e) => setEst({ ...est, staffNeeds: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Profils recherchés">
                    <textarea
                      rows={2}
                      value={est.desiredProfiles || ''}
                      onChange={(e) => setEst({ ...est, desiredProfiles: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Conditions de recrutement">
                    <textarea
                      rows={2}
                      value={est.recruitmentConditions || ''}
                      onChange={(e) => setEst({ ...est, recruitmentConditions: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            )}

            {profile.role === 'etudiant' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nom complet" required>
                  <input
                    required
                    value={stu.fullName || ''}
                    onChange={(e) => setStu({ ...stu, fullName: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Établissement de formation" required>
                  <input
                    required
                    value={stu.institution || ''}
                    onChange={(e) => setStu({ ...stu, institution: e.target.value })}
                    placeholder="Ex. UNIKIN, ISTM Kinshasa"
                    className={inputClass}
                  />
                </Field>
                <Field label="Niveau d'études" required>
                  <input
                    required
                    value={stu.studyLevel || ''}
                    onChange={(e) => setStu({ ...stu, studyLevel: e.target.value })}
                    placeholder="Ex. G3, L1, L2, Doctorat"
                    className={inputClass}
                  />
                </Field>
                <Field label="Domaine de formation" required>
                  <input
                    required
                    value={stu.fieldOfStudy || ''}
                    onChange={(e) => setStu({ ...stu, fieldOfStudy: e.target.value })}
                    placeholder="Ex. Médecine, Soins infirmiers, Pharmacie"
                    className={inputClass}
                  />
                </Field>
              </div>
            )}
          </div>
        )}

        <div className="border-t border-slate-200 pt-5">
          <p className="mb-3 text-xs font-semibold text-slate-800">
            Coordonnées privées (isolées et protégées)
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Téléphone">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+243 ..."
                className={inputClass}
              />
            </Field>
            <Field label="Ville">
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Adresse physique">
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        {notice && (
          <p className="flex items-center gap-2 border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </p>
        )}
        {errorMsg && (
          <p className="border border-[#B42318]/30 bg-red-50 px-4 py-2 text-xs text-[#B42318]">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={greenBtnClass}>
            {saving ? 'Enregistrement...' : 'Enregistrer mon profil'}
          </button>
        </div>
      </form>

      {/* Account Security Panel */}
      <section className="space-y-5 border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <ShieldCheck className="h-5 w-5 text-[#2567E8]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Sécurité du compte
            </h2>
            <p className="text-xs text-slate-500">
              Vérification d&apos;e-mail et gestion du mot de passe Firebase Authentication.
            </p>
          </div>
        </div>

        {/* Email verification status */}
        <div className="flex flex-wrap items-center justify-between gap-4 border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-start gap-3">
            <MailCheck
              className={`mt-0.5 h-5 w-5 shrink-0 ${emailVerified ? 'text-[#088A26]' : 'text-[#2567E8]'}`}
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {emailVerified ? 'Adresse e-mail vérifiée' : 'Vérification d’e-mail requise'}
              </p>
              <p className="text-xs text-slate-600">{firebaseUser?.email || '—'}</p>
            </div>
          </div>
          {!emailVerified && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={secBusy}
                onClick={() => void handleResendVerification()}
                className={secondaryBtnClass}
              >
                Renvoyer le lien
              </button>
              <button
                type="button"
                disabled={secBusy}
                onClick={() => void handleRefreshVerification()}
                className={primaryBtnClass}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Actualiser</span>
              </button>
            </div>
          )}
        </div>

        {/* Password change form */}
        {hasPasswordProvider ? (
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="h-4 w-4 text-[#088A26]" aria-hidden="true" />
              <span>Modifier mon mot de passe</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Mot de passe actuel" required>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Nouveau mot de passe (8 min.)" required>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Confirmer le nouveau" required>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            {secNotice && (
              <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
                {secNotice}
              </p>
            )}
            {secError && (
              <p className="border border-[#B42318]/30 bg-red-50 px-4 py-2 text-xs text-[#B42318]">
                {secError}
              </p>
            )}
            <div className="flex justify-end">
              <button type="submit" disabled={secBusy} className={primaryBtnClass}>
                {secBusy ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
              </button>
            </div>
          </form>
        ) : (
          <p className="border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Ce compte utilise la connexion Google. La gestion et la récupération du mot de passe
            sont effectuées directement depuis votre compte Google.
          </p>
        )}
      </section>
    </div>
  );
};
