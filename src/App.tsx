import { useState } from 'react';
import { LogOut, MailCheck, RefreshCw, ShieldBan } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { OfflineIndicator } from './components/PWAInstallButton';
import { UemLogo } from './components/UemLogo';
import { primaryBtnClass, secondaryBtnClass } from './components/ui/DataPrimitives';
import { ACCOUNT_STATUS_LABELS, isAccountRestricted } from './lib/permissions';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { UEM_IDENTITY, type PublicRole } from './types/uem';

type ViewMode = 'landing' | 'auth' | 'workspace';

function RestrictedAccountScreen() {
  const { profile, brand, signOut } = useAuth();
  const statusLabel = profile ? ACCOUNT_STATUS_LABELS[profile.status] : 'Restreint';
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F9FC] p-4">
      <div className="w-full max-w-md border border-slate-200 bg-white p-8 text-center">
        <div className="mb-5 flex justify-center">
          <UemLogo logoDataUrl={brand.logoDataUrl} height={48} />
        </div>
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center bg-red-50 text-[#B42318]">
          <ShieldBan className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          Accès temporairement restreint
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Statut actuel de votre compte :{' '}
          <span className="font-semibold text-[#B42318]">{statusLabel}</span>.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          L&apos;accès à la plateforme U.E.M. n&apos;est pas autorisé tant que ce statut est actif.
          Pour toute réclamation ou réactivation, contactez la direction à{' '}
          <span className="font-mono text-slate-700">{UEM_IDENTITY.email}</span> ou au{' '}
          <span className="font-mono text-slate-700">{UEM_IDENTITY.phone}</span>.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          className={`${secondaryBtnClass} mt-6 w-full justify-center`}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Se déconnecter</span>
        </button>
      </div>
    </div>
  );
}

function EmailVerificationScreen() {
  const { firebaseUser, brand, resendVerificationEmail, refreshEmailVerified, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleResend = async () => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await resendVerificationEmail();
      setMessage('Un nouvel e-mail de vérification a été envoyé. Vérifiez votre boîte de réception et vos spams.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const ok = await refreshEmailVerified();
      if (!ok) {
        setError("Votre adresse e-mail n'est pas encore confirmée. Cliquez sur le lien reçu par e-mail puis réessayez.");
      }
    } catch {
      setError('Impossible de vérifier le statut pour le moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F9FC] p-4">
      <div className="w-full max-w-lg border border-slate-200 bg-white p-8 text-center">
        <div className="mb-5 flex justify-center">
          <UemLogo logoDataUrl={brand.logoDataUrl} height={48} />
        </div>
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center bg-[#EDF4FF] text-[#2567E8]">
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900">
          Vérifiez votre adresse e-mail
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Pour sécuriser votre compte et accéder à toutes les fonctionnalités U.E.M., veuillez
          confirmer l&apos;adresse{' '}
          <span className="font-semibold text-slate-900">{firebaseUser?.email}</span> en cliquant
          sur le lien que nous vous avons envoyé.
        </p>

        {message && (
          <p className="mt-4 border border-[#088A26]/30 bg-[#E8FCEC] px-3 py-2 text-xs text-[#088A26]">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-4 border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" disabled={busy} onClick={() => void handleRefresh()} className={primaryBtnClass}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>J&apos;ai vérifié mon e-mail</span>
          </button>
          <button type="button" disabled={busy} onClick={() => void handleResend()} className={secondaryBtnClass}>
            <span>Renvoyer le lien</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Se déconnecter / changer de compte</span>
        </button>
      </div>
    </div>
  );
}

function AppShell() {
  const { authReady, firebaseUser, profile, emailVerified, needsOnboarding, brand } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [view, setView] = useState<ViewMode>('landing');
  const [initialRole, setInitialRole] = useState<PublicRole>('professionnel');

  if (showSplash || !authReady) {
    return (
      <SplashScreen
        logoDataUrl={brand.logoDataUrl}
        onFinish={() => setShowSplash(false)}
      />
    );
  }

  // Enforce restricted account status (suspended, blocked, disabled) globally
  if (firebaseUser && profile && isAccountRestricted(profile.status) && view !== 'landing') {
    return <RestrictedAccountScreen />;
  }

  // Enforce email verification before entering the authenticated workspace
  if (firebaseUser && profile && !emailVerified && view !== 'landing') {
    return <EmailVerificationScreen />;
  }

  // If authenticated and needs onboarding, always present onboarding form.
  if (firebaseUser && needsOnboarding && view !== 'landing') {
    return <AuthPage initialRole={initialRole} onBack={() => setView('landing')} />;
  }

  if (view === 'workspace' && firebaseUser && profile) {
    return <WorkspacePage onGoHome={() => setView('landing')} />;
  }

  if (view === 'auth') {
    if (firebaseUser && profile) {
      return <WorkspacePage onGoHome={() => setView('landing')} />;
    }
    return <AuthPage initialRole={initialRole} onBack={() => setView('landing')} />;
  }

  return (
    <LandingPage
      onEnterApp={(roleHint) => {
        if (roleHint) setInitialRole(roleHint);
        if (firebaseUser && profile) {
          setView('workspace');
        } else {
          setView('auth');
        }
      }}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
        <OfflineIndicator />
      </AuthProvider>
    </ErrorBoundary>
  );
}
