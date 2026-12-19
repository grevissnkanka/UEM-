# Spécification de sécurité Firestore — U.E.M.

## 1. Invariants de données
1. Un compte utilisateur créé par auto-inscription ne peut jamais s'attribuer les rôles `super_admin`, `direction_generale`, `admin_rh` ou `direction_financiere`.
2. Les informations personnelles sensibles (`email`, `phone`, `address`) sont isolées dans `/users/{userId}/private/info` et lisibles uniquement par le propriétaire ou la direction autorisée.
3. Les collections financières (`payments`, `financialTransactions`) sont inaccessibles aux professionnels, établissements, étudiants et RH non financiers ; elles sont réservées à `direction_financiere`, `direction_generale` et `super_admin`.
4. Un professionnel n'accède qu'à son propre dossier, ses candidatures, ses placements, ses contrats, ses documents et ses évaluations.
5. Un établissement ne consulte que les offres qu'il a créées, les candidatures qui lui sont adressées (`establishmentOwnerId == request.auth.uid`), ses demandes de recrutement/remplacement et ses placements/contrats.
6. Les journaux d'audit (`auditLogs`) sont en ajout seul : aucune modification ni suppression par un client.
7. Toute écriture exige un utilisateur authentifié avec `email_verified == true`, un identifiant valide (`isValidId`) et des horodatages serveur (`request.time`).

## 2. Les 12 charges utiles hostiles ("Dirty Dozen")
1. **Escalade de rôle à l'inscription** (`POST /users/uid1` avec `{ role: "super_admin" }`) → `PERMISSION_DENIED`.
2. **Auto-promotion admin** (`PATCH /users/uid1` avec `{ role: "direction_financiere" }`) → `PERMISSION_DENIED`.
3. **Spoofing email admin non vérifié** (`email: "unitedemploimedicaluem@gmail.com"`, `email_verified: false`) → `PERMISSION_DENIED`.
4. **Lecture financière par un professionnel** (`GET /payments/p1`) → `PERMISSION_DENIED`.
5. **Lecture financière par un établissement** (`LIST /financialTransactions`) → `PERMISSION_DENIED`.
6. **Lecture PII d'un tiers** (`GET /users/otherUid/private/info`) → `PERMISSION_DENIED`.
7. **Champ fantôme ("Shadow Update")** (`PATCH /professionals/p1` avec `{ verificationStatus: "verified", ghostField: true }`) → `PERMISSION_DENIED`.
8. **Usurpation d'auteur** (`POST /applications/a1` avec `{ applicantId: "victimUid" }`) → `PERMISSION_DENIED`.
9. **Horodatage falsifié** (`POST /jobOffers/j1` avec `{ createdAt: "2020-01-01T00:00:00Z" }`) → `PERMISSION_DENIED`.
10. **ID empoisonné** (`POST /claims/<1500 chars>` ) → `PERMISSION_DENIED`.
11. **Modification d'audit log** (`PATCH /auditLogs/l1` avec `{ summary: "tampered" }`) → `PERMISSION_DENIED`.
12. **Dépassement de taille sur texte** (`POST /messages/m1` avec `body` > 2000 caractères) → `PERMISSION_DENIED`.
