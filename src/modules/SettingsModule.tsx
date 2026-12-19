import React, { useState } from 'react';
import { collection, doc, getDocs, limit, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { Download, Upload } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { isSuperAdminRole } from '../lib/permissions';
import { useAuth } from '../contexts/AuthContext';
import { UemLogo } from '../components/UemLogo';
import { Field, greenBtnClass, inputClass, primaryBtnClass, secondaryBtnClass, SectionHeader } from '../components/ui/DataPrimitives';
import { isSafeHttpsUrl } from '../lib/pwa';
import { OFFICIAL_LOGO_PATH, UEM_IDENTITY } from '../types/uem';

export const SettingsModule: React.FC = () => {
  const { firebaseUser, profile, brand, refreshBrand } = useAuth();
  const [organizationName, setOrganizationName] = useState(brand.organizationName);
  const [slogan, setSlogan] = useState(brand.slogan);
  const [founder, setFounder] = useState(brand.founder || UEM_IDENTITY.founder);
  const [email, setEmail] = useState(brand.email || UEM_IDENTITY.email);
  const [phone, setPhone] = useState(brand.phone || UEM_IDENTITY.phone);
  const [city, setCity] = useState(brand.city || UEM_IDENTITY.location);
  const [logoDataUrl, setLogoDataUrl] = useState(brand.logoDataUrl || '');
  const [androidApkUrl, setAndroidApkUrl] = useState(brand.androidApkUrl || '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canEdit = isSuperAdminRole(profile?.role);

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 320 * 1024) {
      setErrorMsg('Le logo doit peser moins de 320 Ko (format PNG, JPG ou SVG recommandé).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length < 440000) {
        setLogoDataUrl(reader.result);
      } else {
        setErrorMsg('Image trop volumineuse après encodage.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canEdit) return;
    setSaving(true);
    setNotice(null);
    setErrorMsg(null);
    const trimmedApkUrl = androidApkUrl.trim();
    if (trimmedApkUrl && !isSafeHttpsUrl(trimmedApkUrl)) {
      setSaving(false);
      setErrorMsg('Le lien APK Android doit être une adresse HTTPS valide (ex. https://...).');
      return;
    }
    try {
      await setDoc(doc(db, 'settings', 'brand'), {
        organizationName: organizationName.trim().slice(0, 160),
        slogan: slogan.trim().slice(0, 160),
        founder: founder.trim().slice(0, 120),
        email: email.trim().slice(0, 160),
        phone: phone.trim().slice(0, 40),
        city: city.trim().slice(0, 80),
        logoDataUrl: logoDataUrl || '',
        androidApkUrl: trimmedApkUrl,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'MISE_A_JOUR_PARAMETRES',
        targetCollection: 'settings',
        targetId: 'brand',
        summary: 'Identité visuelle et paramètres généraux mis à jour.',
      });
      await refreshBrand();
      setNotice('Paramètres généraux et identité visuelle enregistrés.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/brand');
    } finally {
      setSaving(false);
    }
  };

  const exportBackup = async () => {
    if (!canEdit) return;
    const cols = [
      'users',
      'professionals',
      'establishments',
      'students',
      'jobOffers',
      'applications',
      'recruitments',
      'placements',
      'replacementRequests',
      'contracts',
      'trainingPrograms',
      'trainingEnrollments',
      'internships',
      'partnerships',
      'evaluations',
      'documents',
      'claims',
      'payments',
      'financialTransactions',
      'auditLogs',
    ];
    const backup: Record<string, unknown[]> = {};
    for (const c of cols) {
      const snap = await getDocs(query(collection(db, c), limit(200)));
      backup[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sauvegarde-uem-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Paramètres généraux & logo officiel"
        subtitle="Importez le logo officiel U.E.M. pour l'afficher partout (démarrage, accueil, tableaux de bord)."
        action={
          canEdit ? (
            <button type="button" onClick={() => void exportBackup()} className={secondaryBtnClass}>
              <Download className="h-4 w-4" />
              <span>Sauvegarde JSON</span>
            </button>
          ) : undefined
        }
      />

      <form onSubmit={handleSave} className="space-y-6 border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <UemLogo logoDataUrl={logoDataUrl} size={64} />
            <div>
              <p className="font-display text-base font-semibold text-slate-900">
                Logo officiel U.E.M.
              </p>
              <p className="text-xs text-slate-600">
                PNG, JPG ou SVG (max 320 Ko). Aucun logo de substitution ne sera appliqué une fois importé.
              </p>
            </div>
          </div>
          {canEdit && (
            <div className="flex items-center gap-2">
              <label className={`${primaryBtnClass} cursor-pointer`}>
                <Upload className="h-4 w-4" />
                <span>Importer le logo</span>
                <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={handleLogoFile} />
              </label>
              {logoDataUrl && (
                <button type="button" onClick={() => setLogoDataUrl('')} className={secondaryBtnClass}>
                  Retirer
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nom de l'organisation" required>
            <input required disabled={!canEdit} value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Slogan officiel" required>
            <input required disabled={!canEdit} value={slogan} onChange={(e) => setSlogan(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Fondateur">
            <input disabled={!canEdit} value={founder} onChange={(e) => setFounder(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Localisation">
            <input disabled={!canEdit} value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
          </Field>
          <Field label="E-mail officiel">
            <input type="email" disabled={!canEdit} value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Téléphone officiel">
            <input disabled={!canEdit} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Lien direct APK Android (HTTPS, optionnel)">
              <input
                type="url"
                disabled={!canEdit}
                value={androidApkUrl}
                onChange={(e) => setAndroidApkUrl(e.target.value)}
                placeholder="https://github.com/.../uem-android.apk"
                className={inputClass}
              />
            </Field>
            <p className="mt-1.5 text-xs text-slate-500">
              Après déploiement gratuit sur Firebase Hosting, vous pouvez générer un vrai fichier <strong>.apk</strong> gratuitement sur <strong>pwabuilder.com</strong>, l&apos;héberger (ex. GitHub Releases) et coller son lien HTTPS ici : le bouton <em>« Télécharger le fichier APK (Android) »</em> apparaîtra automatiquement sur la page d&apos;accueil.
            </p>
          </div>
        </div>

        {errorMsg && (
          <p className="border border-[#B42318]/30 bg-red-50 px-4 py-2 text-xs text-[#B42318]">{errorMsg}</p>
        )}
        {notice && (
          <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">{notice}</p>
        )}

        {canEdit && (
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className={greenBtnClass}>
              {saving ? 'Enregistrement...' : 'Enregistrer les paramètres'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};
