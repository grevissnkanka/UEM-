import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { isAccountRestricted } from '../lib/permissions';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  generateUemCode,
  OFFICIAL_LOGO_PATH,
  UEM_IDENTITY,
  type BrandSettings,
  type PublicRole,
  type UserPrivateInfo,
  type UserProfile,
} from '../types/uem';

export interface EmailRegistrationPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  city?: string;
  organization?: string;
  jobTitle?: string;
  password: string;
  role: PublicRole;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  brand: BrandSettings;
  authReady: boolean;
  needsOnboarding: boolean;
  signingIn: boolean;
  authError: string | null;
  emailVerified: boolean;
  hasPasswordProvider: boolean;
  signInWithGoogle: (rememberMe?: boolean) => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  registerWithEmail: (payload: EmailRegistrationPayload) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerified: () => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  completeOnboarding: (payload: {
    role: PublicRole;
    displayName: string;
    firstName?: string;
    lastName?: string;
    jobTitle?: string;
    organization?: string;
    phone?: string;
    city?: string;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshBrand: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const DEFAULT_BRAND: BrandSettings = {
  organizationName: `${UEM_IDENTITY.shortName} — ${UEM_IDENTITY.fullName}`,
  slogan: UEM_IDENTITY.slogan,
  founder: UEM_IDENTITY.founder,
  email: UEM_IDENTITY.email,
  phone: UEM_IDENTITY.phone,
  city: UEM_IDENTITY.location,
  logoDataUrl: OFFICIAL_LOGO_PATH,
  androidApkUrl: '',
};

function mapAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return '';
    case 'auth/unauthorized-domain':
      return "Ce domaine n'est pas encore autorisé dans Firebase Authentication.";
    case 'auth/operation-not-allowed':
      return "La connexion par e-mail et mot de passe n'est pas encore activée dans la console Firebase (Authentication → Sign-in method → Adresse e-mail / Mot de passe).";
    case 'auth/invalid-email':
      return "L'adresse e-mail saisie n'est pas valide.";
    case 'auth/email-already-in-use':
      return 'Un compte existe déjà avec cette adresse e-mail.';
    case 'auth/weak-password':
      return 'Le mot de passe est trop faible. Choisissez au moins 8 caractères combinant lettres et chiffres.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Adresse e-mail ou mot de passe incorrect.';
    case 'auth/user-disabled':
      return "Ce compte a été désactivé par l'administration U.E.M.";
    case 'auth/too-many-requests':
      return 'Trop de tentatives. Veuillez patienter quelques minutes avant de réessayer.';
    case 'auth/requires-recent-login':
      return 'Pour votre sécurité, veuillez vous reconnecter avant de modifier votre mot de passe.';
    case 'auth/network-request-failed':
      return 'Erreur réseau. Vérifiez votre connexion Internet et réessayez.';
    default:
      return "Une erreur d'authentification est survenue. Vérifiez vos informations et réessayez.";
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [brand, setBrand] = useState<BrandSettings>(DEFAULT_BRAND);
  const [authReady, setAuthReady] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);

  // Prevent repeated lastLoginAt writes during the same active session
  const sessionLoggedUidRef = useRef<string | null>(null);
  const registrationInProgressRef = useRef(false);

  const refreshBrand = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', 'brand'));
      if (snap.exists()) {
        const data = snap.data() as Partial<BrandSettings>;
        setBrand({
          ...DEFAULT_BRAND,
          ...data,
          logoDataUrl:
            data.logoDataUrl && data.logoDataUrl.trim().length > 0
              ? data.logoDataUrl
              : OFFICIAL_LOGO_PATH,
        });
      }
    } catch {
      // Keep default brand if settings/brand does not exist yet or offline.
    }
  }, []);

  const loadUserRecords = useCallback(async (user: User, isLoginEvent = false) => {
    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      const isBootstrapAdmin =
        user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      if (!userSnap.exists()) {
        if (isBootstrapAdmin) {
          const uemCode = generateUemCode('USR');
          const adminProfile: UserProfile = {
            uid: user.uid,
            displayName: (user.displayName || 'Direction U.E.M.').slice(0, 120),
            uemCode,
            jobTitle: 'Administrateur général',
            role: 'super_admin',
            status: 'verified',
            organization: 'U.E.M. Kinshasa',
            ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
          };
          await setDoc(userRef, {
            ...adminProfile,
            lastLoginAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'admins', user.uid), {
            uid: user.uid,
            role: 'super_admin',
            active: true,
            grantedBy: 'bootstrap',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
            uid: user.uid,
            email: (user.email || BOOTSTRAP_ADMIN_EMAIL).slice(0, 160),
            phone: UEM_IDENTITY.phone,
            city: 'Kinshasa',
            updatedAt: serverTimestamp(),
          });
          await logAudit({
            actorId: user.uid,
            actorRole: 'super_admin',
            action: 'INITIALISATION_SUPER_ADMIN',
            targetCollection: 'users',
            targetId: user.uid,
            summary: 'Création initiale du compte Super administrateur U.E.M.',
          });
          sessionLoggedUidRef.current = user.uid;
          setProfile(adminProfile);
          setPrivateInfo({
            uid: user.uid,
            email: user.email || BOOTSTRAP_ADMIN_EMAIL,
            phone: UEM_IDENTITY.phone,
            city: 'Kinshasa',
          });
          setNeedsOnboarding(false);
          return;
        }
        setProfile(null);
        setPrivateInfo(null);
        setNeedsOnboarding(true);
        return;
      }

      const data = userSnap.data() as UserProfile;
      setProfile(data);
      setNeedsOnboarding(false);

      // Update lastLoginAt & CONNEXION audit log once per active session for active, verified users
      if (
        (isLoginEvent || sessionLoggedUidRef.current !== user.uid) &&
        user.emailVerified &&
        !isAccountRestricted(data.status)
      ) {
        sessionLoggedUidRef.current = user.uid;
        try {
          await updateDoc(userRef, {
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAudit({
            actorId: user.uid,
            actorRole: data.role,
            action: 'CONNEXION',
            targetCollection: 'users',
            targetId: user.uid,
            summary: `Connexion de ${data.displayName}`,
          });
        } catch {
          // Non-blocking: avoid breaking session load if audit/timestamp update fails
        }
      }

      try {
        const privSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'info'));
        if (privSnap.exists()) {
          setPrivateInfo(privSnap.data() as UserPrivateInfo);
        }
      } catch {
        setPrivateInfo(null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    void refreshBrand();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      if (user) {
        if (registrationInProgressRef.current) {
          setAuthReady(true);
          return;
        }
        try {
          await loadUserRecords(user);
        } catch {
          setAuthError('Impossible de charger votre profil. Veuillez réessayer.');
        }
      } else {
        sessionLoggedUidRef.current = null;
        setProfile(null);
        setPrivateInfo(null);
        setNeedsOnboarding(false);
        setEmailVerified(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadUserRecords, refreshBrand]);

  const signInWithGoogle = useCallback(async (rememberMe = true) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        sessionLoggedUidRef.current = null;
        await loadUserRecords(cred.user, true);
      }
    } catch (error) {
      const msg = mapAuthError(error);
      setAuthError(msg || null);
    } finally {
      setSigningIn(false);
    }
  }, [loadUserRecords]);

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      setAuthError(null);
      setSigningIn(true);
      try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        sessionLoggedUidRef.current = null;
        await loadUserRecords(cred.user, true);
      } catch (error) {
        const msg = mapAuthError(error);
        setAuthError(msg || 'Connexion impossible.');
        throw new Error(msg || 'Connexion impossible.');
      } finally {
        setSigningIn(false);
      }
    },
    [loadUserRecords]
  );

  const registerWithEmail = useCallback(
    async (payload: EmailRegistrationPayload) => {
      setAuthError(null);
      setSigningIn(true);
      registrationInProgressRef.current = true;
      try {
        const firstName = payload.firstName.trim().slice(0, 60);
        const lastName = payload.lastName.trim().slice(0, 60);
        const fullName = `${firstName} ${lastName}`.trim().slice(0, 120);
        if (fullName.length < 2) {
          throw new Error('Veuillez renseigner votre prénom et votre nom.');
        }
        if (payload.password.length < 8) {
          throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
        }

        const cred = await createUserWithEmailAndPassword(
          auth,
          payload.email.trim(),
          payload.password
        );
        const user = cred.user;
        try {
          await updateProfile(user, { displayName: fullName });
        } catch {
          // Non-blocking profile display name sync
        }

        const uemCode = generateUemCode('USR');
        const userDoc: Record<string, unknown> = {
          uid: user.uid,
          displayName: fullName,
          firstName,
          lastName,
          uemCode,
          role: payload.role,
          status: 'pending',
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (payload.organization?.trim()) {
          userDoc.organization = payload.organization.trim().slice(0, 160);
        }
        if (payload.jobTitle?.trim()) {
          userDoc.jobTitle = payload.jobTitle.trim().slice(0, 100);
        }

        await setDoc(doc(db, 'users', user.uid), userDoc);

        const privDoc: Record<string, unknown> = {
          uid: user.uid,
          email: (user.email || payload.email.trim()).slice(0, 160),
          updatedAt: serverTimestamp(),
        };
        if (payload.phone?.trim()) privDoc.phone = payload.phone.trim().slice(0, 40);
        if (payload.city?.trim()) privDoc.city = payload.city.trim().slice(0, 80);
        await setDoc(doc(db, 'users', user.uid, 'private', 'info'), privDoc);

        try {
          await logAudit({
            actorId: user.uid,
            actorRole: payload.role,
            action: 'INSCRIPTION_COMPTE',
            targetCollection: 'users',
            targetId: user.uid,
            summary: `Inscription (${payload.role}) par ${fullName} — code ${uemCode}`,
          });
        } catch {
          // Non-blocking audit log on registration
        }

        try {
          await sendEmailVerification(user);
        } catch {
          // Verification link can be resent from verification screen
        }

        sessionLoggedUidRef.current = user.uid;
        await loadUserRecords(user, false);
      } catch (error) {
        if (error instanceof Error && !('code' in error)) {
          setAuthError(error.message);
          throw error;
        }
        const msg = mapAuthError(error);
        setAuthError(msg || "L'inscription a échoué.");
        throw new Error(msg || "L'inscription a échoué.");
      } finally {
        registrationInProgressRef.current = false;
        setSigningIn(false);
      }
    },
    [loadUserRecords]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    const clean = email.trim();
    if (!clean) {
      throw new Error('Veuillez saisir votre adresse e-mail.');
    }
    try {
      await sendPasswordResetEmail(auth, clean);
    } catch (error) {
      const msg = mapAuthError(error);
      throw new Error(msg || "Impossible d'envoyer l'e-mail de réinitialisation.");
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('Aucun compte connecté.');
    }
    try {
      await sendEmailVerification(auth.currentUser);
      if (profile && auth.currentUser.emailVerified) {
        await logAudit({
          actorId: auth.currentUser.uid,
          actorRole: profile.role,
          action: 'VERIFICATION_EMAIL_ENVOYEE',
          targetCollection: 'users',
          targetId: auth.currentUser.uid,
          summary: 'Renvoi du lien de vérification e-mail',
        });
      }
    } catch (error) {
      const msg = mapAuthError(error);
      throw new Error(msg || "Impossible de renvoyer l'e-mail de vérification.");
    }
  }, [profile]);

  const refreshEmailVerified = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const updatedUser = auth.currentUser;
    setFirebaseUser(updatedUser);
    setEmailVerified(updatedUser.emailVerified);
    if (updatedUser.emailVerified) {
      await updatedUser.getIdToken(true);
      await loadUserRecords(updatedUser, true);
    }
    return updatedUser.emailVerified;
  }, [loadUserRecords]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const user = auth.currentUser;
      if (!user || !user.email) {
        throw new Error('Aucun compte e-mail/mot de passe connecté.');
      }
      if (newPassword.length < 8) {
        throw new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      }
      try {
        const credential = EmailAuthProvider.credential(user.email, currentPassword);
        await reauthenticateWithCredential(user, credential);
        await updatePassword(user, newPassword);
        if (profile && user.emailVerified) {
          await logAudit({
            actorId: user.uid,
            actorRole: profile.role,
            action: 'MODIFICATION_MOT_DE_PASSE',
            targetCollection: 'users',
            targetId: user.uid,
            summary: `Mot de passe modifié par ${profile.displayName}`,
          });
        }
      } catch (error) {
        const msg = mapAuthError(error);
        throw new Error(msg || 'Impossible de modifier le mot de passe.');
      }
    },
    [profile]
  );

  const completeOnboarding = useCallback(
    async (payload: {
      role: PublicRole;
      displayName: string;
      firstName?: string;
      lastName?: string;
      jobTitle?: string;
      organization?: string;
      phone?: string;
      city?: string;
    }) => {
      if (!firebaseUser) return;
      const cleanName = payload.displayName.trim().slice(0, 120);
      if (cleanName.length < 2) {
        throw new Error('Veuillez saisir votre nom complet.');
      }
      const uemCode = generateUemCode('USR');
      const userDoc: Record<string, unknown> = {
        uid: firebaseUser.uid,
        displayName: cleanName,
        uemCode,
        role: payload.role,
        status: 'active',
        lastLoginAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payload.firstName?.trim()) userDoc.firstName = payload.firstName.trim().slice(0, 60);
      if (payload.lastName?.trim()) userDoc.lastName = payload.lastName.trim().slice(0, 60);
      if (payload.jobTitle?.trim()) userDoc.jobTitle = payload.jobTitle.trim().slice(0, 100);
      if (payload.organization?.trim()) {
        userDoc.organization = payload.organization.trim().slice(0, 160);
      }
      if (firebaseUser.photoURL) {
        userDoc.photoURL = firebaseUser.photoURL.slice(0, 500);
      }

      try {
        await setDoc(doc(db, 'users', firebaseUser.uid), userDoc);
        const privDoc: Record<string, unknown> = {
          uid: firebaseUser.uid,
          email: (firebaseUser.email || '').slice(0, 160),
          updatedAt: serverTimestamp(),
        };
        if (payload.phone?.trim()) privDoc.phone = payload.phone.trim().slice(0, 40);
        if (payload.city?.trim()) privDoc.city = payload.city.trim().slice(0, 80);
        await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), privDoc);

        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: payload.role,
          action: 'INSCRIPTION_COMPTE',
          targetCollection: 'users',
          targetId: firebaseUser.uid,
          summary: `Ouverture de compte (${payload.role}) par ${cleanName} — code ${uemCode}`,
        });

        sessionLoggedUidRef.current = firebaseUser.uid;
        await loadUserRecords(firebaseUser, false);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, loadUserRecords]
  );

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) return;
    await loadUserRecords(firebaseUser, false);
  }, [firebaseUser, loadUserRecords]);

  const signOut = useCallback(async () => {
    const current = auth.currentUser;
    if (current && profile && current.emailVerified && !isAccountRestricted(profile.status)) {
      try {
        await logAudit({
          actorId: current.uid,
          actorRole: profile.role,
          action: 'DECONNEXION',
          targetCollection: 'users',
          targetId: current.uid,
          summary: `Déconnexion de ${profile.displayName}`,
        });
      } catch {
        // Non-blocking audit log on sign-out
      }
    }
    await firebaseSignOut(auth);
    sessionLoggedUidRef.current = null;
    setProfile(null);
    setPrivateInfo(null);
    setNeedsOnboarding(false);
    setAuthError(null);
  }, [profile]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'password')
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateInfo,
        brand,
        authReady,
        needsOnboarding,
        signingIn,
        authError,
        emailVerified,
        hasPasswordProvider,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshEmailVerified,
        changePassword,
        completeOnboarding,
        refreshProfile,
        refreshBrand,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider.');
  return ctx;
}
