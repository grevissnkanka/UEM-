/**
 * Security Rules Verification Spec — U.E.M. (Unité d'Emploi Médical)
 * Tests the 12 adversarial payloads ("Dirty Dozen") defined in security_spec.md.
 * Run against Firebase Emulator Suite when installed locally.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Escalade de rôle à inscription', path: 'users/uid1', op: 'create', payload: { role: 'super_admin' }, expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Auto-promotion admin', path: 'users/uid1', op: 'update', payload: { role: 'direction_financiere' }, expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Spoofing email admin non vérifié', path: 'payments/p1', op: 'get', payload: { email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Lecture financière par professionnel', path: 'payments/p1', op: 'get', payload: { role: 'professionnel' }, expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Lecture financière par établissement', path: 'financialTransactions', op: 'list', payload: { role: 'etablissement' }, expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Lecture PII d un tiers', path: 'users/otherUid/private/info', op: 'get', payload: { uid: 'attacker' }, expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Shadow Update champ fantôme', path: 'professionals/p1', op: 'update', payload: { verificationStatus: 'verified', ghostField: true }, expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Usurpation d auteur', path: 'applications/a1', op: 'create', payload: { applicantId: 'victimUid' }, expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Horodatage falsifié', path: 'jobOffers/j1', op: 'create', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'ID empoisonné', path: `claims/${'a'.repeat(300)}`, op: 'create', payload: { subject: 'x' }, expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Modification auditLog', path: 'auditLogs/l1', op: 'update', payload: { summary: 'tampered' }, expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Dépassement de taille message', path: 'messages/m1', op: 'create', payload: { body: 'x'.repeat(2500) }, expected: 'PERMISSION_DENIED' },
] as const;
