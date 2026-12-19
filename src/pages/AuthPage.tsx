import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { UemLogo } from '../components/UemLogo';
import {
  Field,
  greenBtnClass,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui/DataPrimitives';
import { UEM_IDENTITY, type PublicRole } from '../types/uem';

interface AuthPageProps {
  onBack: () => void;
  initialRole?: PublicRole;
}

type AuthTab = 'login' | 'register' | 'reset';

const PUBLIC_ROLES: { value: PublicRole; title: string; desc: string }[] = [
  {
    value: 'professionnel',
    title: 'Professionnel de santé',
    desc: 'Médecin, infirmier, sage-femme, pharmacien, biologiste ou technicien médical.',
  },
  {
    value: 'etablissement',
    title: 'Établissement de soins',
    desc: 'Hôpital, clinique, centre médical, maternité ou laboratoire partenaire.',
  },
  {
    value: 'etudiant',
    title: 'Étudiant et stagiaire',
    desc: 'Étudiant en sciences de la santé à la recherche d’un stage encadré.',
  },
];

export const AuthPage: React.FC<AuthPageProps> = ({ onBack, initialRole = 'professionnel' }) => {
  const {
    firebaseUser,
    needsOnboarding,
    brand,
    signingIn,
    authError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    completeOnboarding,
    signOut,
    clearAuthError,
  } = useAuth();

  const [tab, setTab] = useState<AuthTab>('login');
  const [role, setRole] = useState<PublicRole>(initialRole);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('Kinshasa');
  const [regOrganization, setRegOrganization] = useState('');
  const [regJobTitle, setRegJobTitle] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  // Onboarding state (Google first login)
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [organization, setOrganization] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Kinshasa');
  const [jobTitle, setJobTitle] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setFormError(null);
    setFormNotice(null);
    setResetSent(false);
    clearAuthError();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);
    setSubmitting(true);
    try {
      await signInWithEmail(loginEmail, loginPassword, rememberMe);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Connexion impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);
    if (regPassword.length < 8) {
      setFormError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setFormError('La confirmation du mot de passe ne correspond pas.');
      return;
    }
    setSubmitting(true);
    try {
      await registerWithEmail({
        firstName,
        lastName,
        email: regEmail,
        phone: regPhone,
        city: regCity,
        organization: regOrganization,
        jobTitle: regJobTitle,
        password: regPassword,
        role,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "L'inscription a échoué.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetSent(false);
    setSubmitting(true);
    try {
      await sendPasswordReset(resetEmail);
      setResetSent(true);
      setFormNotice(
        "Un e-mail de réinitialisation a été envoyé si un compte existe pour cette adresse. Pensez à vérifier vos spams."
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await completeOnboarding({
        role,
        displayName: displayName || firebaseUser?.displayName || '',
        jobTitle,
        organization,
        phone,
        city,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erreur lors de la création du profil.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = formError || authError;

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F9FC]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-[#2567E8]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Retour à l&apos;accueil</span>
          </button>
          <UemLogo logoDataUrl={brand.logoDataUrl} height={36} />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-4 py-10">
        {needsOnboarding && firebaseUser ? (
          <div className="w-full max-w-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Finaliser votre inscription
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Compte connecté : {firebaseUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Changer</span>
              </button>
            </div>

            <form onSubmit={handleOnboarding} className="mt-6 space-y-5">
              <div>
                <p className="mb-2 text-xs font-medium text-slate-700">
                  Choisissez votre espace *
                </p>
                <div className="space-y-2">
                  {PUBLIC_ROLES.map((item) => {
                    const selected = role === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => setRole(item.value)}
                        className={`w-full border p-4 text-left transition-colors ${
                          selected
                            ? 'border-[#2567E8] bg-[#EDF4FF]'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <p className="font-display text-sm font-semibold text-slate-900">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{item.desc}</p>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Les rôles internes (Direction, RH, Recrutement, Formation, Finance) sont
                  attribués exclusivement par l&apos;Administrateur général.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nom complet" required>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Prénom et nom"
                    className={inputClass}
                  />
                </Field>
                <Field label="Fonction / Profession">
                  <input
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Ex. Médecin généraliste"
                    className={inputClass}
                  />
                </Field>
                <Field label={role === 'etablissement' ? 'Nom de la structure' : 'Organisation / Université'}>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder={role === 'etablissement' ? 'Ex. Clinique Saint-Luc' : 'Ex. UNIKIN / Hôpital'}
                    className={inputClass}
                  />
                </Field>
                <Field label="Téléphone">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+243 ..."
                    className={inputClass}
                  />
                </Field>
                <Field label="Ville">
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Kinshasa"
                    className={inputClass}
                  />
                </Field>
              </div>

              {formError && (
                <p className="border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={signOut} className={secondaryBtnClass}>
                  Annuler
                </button>
                <button type="submit" disabled={submitting} className={primaryBtnClass}>
                  {submitting ? 'Enregistrement...' : 'Créer mon espace'}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="grid w-full max-w-5xl overflow-hidden border border-slate-200 bg-white lg:grid-cols-12">
            {/* Brand column */}
            <div className="flex flex-col justify-between border-b border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5 lg:border-b-0 lg:border-r">
              <div>
                <UemLogo logoDataUrl={brand.logoDataUrl} height={66} className="max-w-full" />
                <div
                  className="mt-5 h-1 w-20"
                  style={{ background: 'linear-gradient(90deg, #09CE33 0%, #528EFF 100%)' }}
                />
                <p className="mt-5 text-sm leading-relaxed text-slate-600">
                  Plateforme de recrutement, placement, formation continue et gestion RH du
                  secteur médical en République démocratique du Congo.
                </p>

                <ul className="mt-6 space-y-2.5 text-xs text-slate-700">
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#088A26]" aria-hidden="true" />
                    <span>Contrôle d&apos;accès par rôle (RBAC) et règles Firebase sécurisées.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#2567E8]" aria-hidden="true" />
                    <span>Vérification d&apos;adresse e-mail et protection des données personnelles.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#088A26]" aria-hidden="true" />
                    <span>Connexion par Google ou par e-mail et mot de passe.</span>
                  </li>
                </ul>
              </div>

              <div className="mt-8 space-y-1.5 border-t border-slate-200 pt-4 text-xs text-slate-500">
                <p className="font-medium text-slate-700">{UEM_IDENTITY.fullName}</p>
                <p>{UEM_IDENTITY.location}</p>
                <p className="font-mono">{UEM_IDENTITY.email}</p>
              </div>
            </div>

            {/* Auth forms column */}
            <div className="p-6 sm:p-8 lg:col-span-7">
              {/* Tabs */}
              <div className="mb-6 flex border-b border-slate-200" role="tablist" aria-label="Authentification">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                    tab === 'login'
                      ? 'border-[#2567E8] text-[#2567E8]'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Connexion
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'register'}
                  onClick={() => switchTab('register')}
                  className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                    tab === 'register'
                      ? 'border-[#088A26] text-[#088A26]'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Créer un compte
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'reset'}
                  onClick={() => switchTab('reset')}
                  className={`border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                    tab === 'reset'
                      ? 'border-[#2567E8] text-[#2567E8]'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mot de passe oublié
                </button>
              </div>

              {displayError && (
                <div className="mb-5 border border-[#B42318]/30 bg-red-50 px-4 py-3 text-xs text-[#B42318]">
                  <p>{displayError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      clearAuthError();
                    }}
                    className="mt-1 font-semibold underline"
                  >
                    Fermer
                  </button>
                </div>
              )}

              {formNotice && (
                <div className="mb-5 flex items-start gap-2 border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-3 text-xs text-[#088A26]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{formNotice}</p>
                </div>
              )}

              {/* LOGIN TAB */}
              {tab === 'login' && (
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Accéder à votre espace
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Connectez-vous avec votre adresse e-mail ou votre compte Google.
                  </p>

                  <form onSubmit={handleLogin} className="mt-5 space-y-4">
                    <Field label="Adresse e-mail" required>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="nom@exemple.cd"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Mot de passe" required>
                      <div className="relative">
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Votre mot de passe"
                          className={`${inputClass} pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                          aria-label={showLoginPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                        >
                          {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </Field>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-slate-700">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="h-4 w-4 accent-[#2567E8]"
                        />
                        <span>Rester connecté sur cet appareil</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(loginEmail);
                          switchTab('reset');
                        }}
                        className="font-medium text-[#2567E8] hover:underline"
                      >
                        Mot de passe oublié ?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || signingIn}
                      className={`${primaryBtnClass} w-full`}
                    >
                      {submitting ? 'Connexion en cours...' : 'Se connecter'}
                    </button>
                  </form>

                  <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span>ou</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>

                  <button
                    type="button"
                    disabled={signingIn || submitting}
                    onClick={() => void signInWithGoogle(rememberMe)}
                    className="flex w-full items-center justify-center gap-3 border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50"
                  >
                    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    <span>{signingIn ? 'Connexion en cours...' : 'Continuer avec Google'}</span>
                  </button>

                  <p className="mt-5 text-[11px] leading-relaxed text-slate-500">
                    Le compte officiel de direction (<span className="font-mono">{UEM_IDENTITY.email}</span>)
                    reçoit automatiquement le rôle Administrateur général après connexion Google vérifiée.
                  </p>
                </div>
              )}

              {/* REGISTER TAB */}
              {tab === 'register' && (
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Créer un compte U.E.M.
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Un e-mail de vérification sera envoyé après l&apos;inscription. Les rôles internes
                    (Direction, RH, Finance) sont attribués uniquement par l&apos;Administrateur général.
                  </p>

                  <form onSubmit={handleRegister} className="mt-5 space-y-4">
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-slate-700">Type de compte *</p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {PUBLIC_ROLES.map((item) => {
                          const selected = role === item.value;
                          return (
                            <button
                              key={item.value}
                              type="button"
                              onClick={() => setRole(item.value)}
                              className={`border px-3 py-2.5 text-left text-xs transition-colors ${
                                selected
                                  ? 'border-[#088A26] bg-[#E8FCEC] font-semibold text-[#066E1E]'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                              }`}
                            >
                              {item.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Prénom" required>
                        <input
                          required
                          autoComplete="given-name"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Votre prénom"
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Nom" required>
                        <input
                          required
                          autoComplete="family-name"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Votre nom"
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Adresse e-mail" required>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="nom@exemple.cd"
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Téléphone">
                        <input
                          type="tel"
                          autoComplete="tel"
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          placeholder="+243 ..."
                          className={inputClass}
                        />
                      </Field>
                      <Field label={role === 'etablissement' ? 'Nom de la structure' : 'Organisation / Université'}>
                        <input
                          value={regOrganization}
                          onChange={(e) => setRegOrganization(e.target.value)}
                          placeholder={role === 'etablissement' ? 'Ex. Clinique Saint-Luc' : 'Ex. UNIKIN'}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Ville">
                        <input
                          value={regCity}
                          onChange={(e) => setRegCity(e.target.value)}
                          placeholder="Kinshasa"
                          className={inputClass}
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <Field label="Profession / Fonction">
                          <input
                            value={regJobTitle}
                            onChange={(e) => setRegJobTitle(e.target.value)}
                            placeholder="Ex. Infirmier diplômé, Directeur médical, Étudiant en médecine"
                            className={inputClass}
                          />
                        </Field>
                      </div>
                      <Field label="Mot de passe (8 min.)" required>
                        <div className="relative">
                          <input
                            type={showRegPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="Minimum 8 caractères"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((prev) => !prev)}
                            aria-label={showRegPassword ? 'Masquer' : 'Afficher'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                          >
                            {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </Field>
                      <Field label="Confirmer le mot de passe" required>
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={regPasswordConfirm}
                          onChange={(e) => setRegPasswordConfirm(e.target.value)}
                          placeholder="Répétez le mot de passe"
                          className={inputClass}
                        />
                      </Field>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || signingIn}
                      className={`${greenBtnClass} w-full`}
                    >
                      {submitting ? 'Création du compte...' : 'Créer mon compte'}
                    </button>
                  </form>
                </div>
              )}

              {/* RESET PASSWORD TAB */}
              {tab === 'reset' && (
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Réinitialiser le mot de passe
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Saisissez l&apos;adresse e-mail associée à votre compte U.E.M. pour recevoir un
                    lien de réinitialisation Firebase sécurisé.
                  </p>

                  <form onSubmit={handleReset} className="mt-5 space-y-4">
                    <Field label="Adresse e-mail" required>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="nom@exemple.cd"
                        className={inputClass}
                      />
                    </Field>

                    <button
                      type="submit"
                      disabled={submitting}
                      className={`${primaryBtnClass} w-full`}
                    >
                      {submitting
                        ? 'Envoi en cours...'
                        : resetSent
                        ? 'Renvoyer le lien de réinitialisation'
                        : 'Envoyer le lien de réinitialisation'}
                    </button>

                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => switchTab('login')}
                        className="text-xs font-medium text-slate-600 hover:text-[#2567E8] hover:underline"
                      >
                        Retour à la connexion
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
