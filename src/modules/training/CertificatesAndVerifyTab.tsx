import React, { useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import { Award, CheckCircle2, Plus, Printer, Search, ShieldX, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { logAudit } from '../../lib/audit';
import { sendTrainingNotification } from '../../lib/notifications';
import { escapeHtml, printOfficialDocument } from '../../lib/printUtils';
import { useAuth } from '../../contexts/AuthContext';
import {
  EmptyState,
  Field,
  greenBtnClass,
  inputClass,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/DataPrimitives';
import {
  generateTrainingCode,
  isTrainingAdminRole,
  TRAINING_STATUS_LABELS,
  type CertificateType,
  type TrainingCertificateDoc,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingResultDoc,
} from '../../types/training';
import { TrainingStatusBadge } from './trainingHelpers';

interface CertificatesAndVerifyTabProps {
  programs: TrainingProgramV2Doc[];
  registrations: TrainingRegistrationDoc[];
  results: TrainingResultDoc[];
  certificates: TrainingCertificateDoc[];
  onReload: () => Promise<void>;
}

const CERT_TYPES: CertificateType[] = [
  'attestation_participation',
  'attestation_formation',
  'certificat_reussite',
  'attestation_stage',
  'releve_resultats',
];

export async function printCertificatePdf(cert: TrainingCertificateDoc): Promise<void> {
  const verifyUrl = `${window.location.origin}/?verify=${encodeURIComponent(cert.certificateNumber)}`;
  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 120, margin: 1 });
  } catch {
    qrDataUrl = '';
  }

  const label = TRAINING_STATUS_LABELS[cert.certificateType] || 'Attestation';
  const recognitionLine =
    cert.externalRecognitionVerified && cert.externalRecognitionNote
      ? `<p style="font-size:11px;color:#088A26;margin-top:8px;">Reconnaissance externe vérifiée : ${escapeHtml(cert.externalRecognitionNote)}</p>`
      : `<p style="font-size:10px;color:#64748b;margin-top:10px;">Document délivré à titre interne par l'Unité d'Emploi Médical (U.E.M.). Ne revendique pas de reconnaissance par une autorité externe non vérifiée.</p>`;

  const html = `
    <div class="cert">
      <p class="sub" style="margin-bottom:4px;">UNITÉ D'EMPLOI MÉDICAL (U.E.M.) · N° ${escapeHtml(cert.certificateNumber)}</p>
      <h1>${escapeHtml(label)}</h1>
      <p style="margin-top:16px;font-size:13px;">La Direction générale et l'équipe pédagogique attestent que</p>
      <p class="name">${escapeHtml(cert.beneficiaryName)}</p>
      <p style="font-size:13px;">a suivi la formation / le parcours :</p>
      <p style="font-size:17px;font-weight:bold;color:#2567E8;margin:10px 0;">« ${escapeHtml(cert.programTitle)} »</p>
      <p style="font-size:12px;color:#475569;">
        ${cert.periodStart ? `Du ${escapeHtml(cert.periodStart)}` : ''}${cert.periodEnd ? ` au ${escapeHtml(cert.periodEnd)}` : ''}
        ${cert.duration ? ` · Durée : ${escapeHtml(cert.duration)}` : ''}
      </p>
      ${cert.scoreSummary ? `<p style="margin-top:10px;font-size:13px;"><strong>Résultat : ${escapeHtml(cert.scoreSummary)}</strong></p>` : ''}
      <p style="margin-top:10px;font-size:12px;">Délivré le ${escapeHtml(cert.issuedDate)}${cert.trainerName ? ` · Formateur : ${escapeHtml(cert.trainerName)}` : ''}</p>
      <div style="margin-top:24px;display:flex;align-items:center;justify-content:space-between;gap:16px;">
        <div style="text-align:left;font-size:11px;color:#475569;">
          ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR Code vérification" style="width:92px;height:92px;border:1px solid #cbd5e1;" />` : ''}
          <div style="margin-top:4px;">Vérifier en ligne : <strong>${escapeHtml(cert.certificateNumber)}</strong></div>
        </div>
        <div style="flex:1;display:flex;justify-content:space-around;font-size:12px;">
          <div style="width:45%;border-top:1px solid #334155;padding-top:6px;">
            <div>${escapeHtml(cert.trainerName || 'Formateur responsable')}</div>
          </div>
          <div style="width:45%;border-top:1px solid #334155;padding-top:6px;">
            <div>${escapeHtml(cert.responsibleName)}</div>
            ${cert.stampLabel ? `<div style="font-size:10px;color:#088A26;margin-top:4px;">${escapeHtml(cert.stampLabel)}</div>` : ''}
          </div>
        </div>
      </div>
      ${recognitionLine}
    </div>
  `;
  printOfficialDocument(`${label} - ${cert.certificateNumber}`, html);
}

export const CertificatesAndVerifyTab: React.FC<CertificatesAndVerifyTabProps> = ({
  programs,
  registrations,
  results,
  certificates,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canIssue = isTrainingAdminRole(profile?.role);
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<TrainingCertificateDoc | null | 'not_found'>(null);
  const [verifying, setVerifying] = useState(false);

  const [form, setForm] = useState({
    certificateType: 'attestation_participation' as CertificateType,
    programId: '',
    beneficiaryUserId: '',
    stampLabel: 'Cachet U.E.M. — Kinshasa',
    scoreSummary: '',
    externalRecognitionVerified: false,
    externalRecognitionNote: '',
  });

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canIssue) return;
    setErrorMsg(null);
    const prog = programs.find((p) => p.id === form.programId);
    const reg = registrations.find(
      (r) => r.programId === form.programId && r.userId === form.beneficiaryUserId
    );
    if (!prog?.id || !reg) {
      setErrorMsg('Sélectionnez un programme et un participant inscrit.');
      return;
    }

    // Strict verification: Certificat de réussite ONLY if pedagogically validated pass exists
    if (form.certificateType === 'certificat_reussite') {
      const hasValidatedPass = results.some(
        (res) =>
          res.programId === prog.id &&
          res.participantUserId === reg.userId &&
          res.pedagogicallyValidated === true &&
          res.outcome === 'reussi'
      );
      if (!hasValidatedPass) {
        setErrorMsg(
          'Un certificat de réussite ne peut être délivré qu’après validation pédagogique humaine du résultat (« Réussi (validé) »).'
        );
        return;
      }
    }

    const certNum = generateTrainingCode('CERT');
    try {
      // Document ID IS the unique certificate code so anyone can verify THIS exact document via getDoc without list access
      await setDoc(doc(db, 'training_certificates', certNum), {
        certificateNumber: certNum,
        certificateType: form.certificateType,
        beneficiaryUserId: reg.userId,
        beneficiaryName: reg.fullName.slice(0, 120),
        programId: prog.id,
        programTitle: prog.title.slice(0, 160),
        duration: prog.duration || '',
        periodStart: prog.startDate || '',
        periodEnd: prog.endDate || '',
        trainerName: prog.trainerName || '',
        responsibleName: profile.displayName.slice(0, 120),
        stampLabel: form.stampLabel.trim().slice(0, 120),
        scoreSummary: form.scoreSummary.trim().slice(0, 120),
        issuedDate: new Date().toISOString().slice(0, 10),
        externalRecognitionVerified: form.externalRecognitionVerified,
        externalRecognitionNote: form.externalRecognitionVerified
          ? form.externalRecognitionNote.trim().slice(0, 240)
          : '',
        status: 'valide',
        issuedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'EMISSION_ATTESTATION',
        targetCollection: 'training_certificates',
        targetId: certNum,
        summary: `${certNum} (${TRAINING_STATUS_LABELS[form.certificateType]}) → ${reg.fullName}`,
      });
      await sendTrainingNotification({
        recipientId: reg.userId,
        senderId: firebaseUser.uid,
        programId: prog.id,
        eventType: 'attestation_disponible',
        title: `Attestation disponible : ${certNum}`,
        body: `Votre ${TRAINING_STATUS_LABELS[form.certificateType].toLowerCase()} pour « ${prog.title} » est disponible au téléchargement.`,
      });
      setModalOpen(false);
      setNotice(`Document officiel émis : ${certNum}`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `training_certificates/${certNum}`);
    }
  };

  const revokeCertificate = async (cert: TrainingCertificateDoc) => {
    if (!cert.id || !canIssue) return;
    try {
      await updateDoc(doc(db, 'training_certificates', cert.id), {
        status: cert.status === 'valide' ? 'revoque' : 'valide',
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `training_certificates/${cert.id}`);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = verifyCode.trim().toUpperCase();
    if (!cleaned) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const snap = await getDoc(doc(db, 'training_certificates', cleaned));
      if (snap.exists()) {
        setVerifyResult({ id: snap.id, ...(snap.data() as TrainingCertificateDoc) });
      } else {
        setVerifyResult('not_found');
      }
    } catch {
      setVerifyResult('not_found');
    } finally {
      setVerifying(false);
    }
  };

  const eligibleParticipants = registrations.filter(
    (r) => r.programId === form.programId && r.status !== 'refuse' && r.status !== 'desistement'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Attestations, certificats &amp; vérification d&apos;authenticité
          </h3>
          <p className="text-xs text-slate-500">
            Documents générés avec numéro unique, QR code de vérification et export PDF imprimable.
          </p>
        </div>
        {canIssue && (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setForm({
                certificateType: 'attestation_participation',
                programId: programs[0]?.id || '',
                beneficiaryUserId: '',
                stampLabel: 'Cachet U.E.M. — Kinshasa',
                scoreSummary: '',
                externalRecognitionVerified: false,
                externalRecognitionNote: '',
              });
              setModalOpen(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            <span>Émettre une attestation</span>
          </button>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {/* Verification Box */}
      <div className="border border-slate-200 bg-white p-5">
        <h4 className="font-display text-sm font-semibold text-slate-900">
          Vérifier l&apos;authenticité d&apos;une attestation
        </h4>
        <form onSubmit={handleVerify} className="mt-3 flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Ex. UEM-CERT-2026-1234"
              className={`${inputClass} pl-9 font-mono uppercase`}
            />
          </div>
          <button type="submit" disabled={verifying} className={greenBtnClass}>
            {verifying ? 'Vérification...' : 'Vérifier le numéro'}
          </button>
        </form>

        {verifyResult === 'not_found' && (
          <div className="mt-4 flex items-center gap-2 border border-[#B42318]/30 bg-red-50 px-4 py-3 text-xs text-[#B42318]">
            <ShieldX className="h-4 w-4 shrink-0" />
            <span>Aucune attestation enregistrée ne correspond à ce numéro de référence.</span>
          </div>
        )}

        {verifyResult && verifyResult !== 'not_found' && (
          <div className={`mt-4 border p-4 text-xs ${verifyResult.status === 'valide' ? 'border-[#088A26]/40 bg-[#E8FCEC]' : 'border-[#B42318]/40 bg-red-50'}`}>
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              {verifyResult.status === 'valide' ? (
                <CheckCircle2 className="h-4 w-4 text-[#088A26]" />
              ) : (
                <ShieldX className="h-4 w-4 text-[#B42318]" />
              )}
              <span>
                {verifyResult.status === 'valide' ? 'Attestation authentique et valide' : 'Attestation révoquée'} — {verifyResult.certificateNumber}
              </span>
            </div>
            <p className="mt-1.5 text-slate-700">
              <strong>{verifyResult.beneficiaryName}</strong> · {TRAINING_STATUS_LABELS[verifyResult.certificateType]} · « {verifyResult.programTitle} » · Délivrée le {verifyResult.issuedDate}.
            </p>
            {!verifyResult.externalRecognitionVerified && (
              <p className="mt-1 text-[11px] text-slate-500">
                Attestation interne U.E.M. — aucune reconnaissance par une autorité externe n&apos;est revendiquée.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Issued Certificates Table */}
      {certificates.length === 0 ? (
        <EmptyState
          title="Aucune attestation émise"
          description="Les attestations et certificats générés apparaîtront ici avec leur QR code."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">N° Document</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Bénéficiaire</th>
                <th className="px-4 py-3">Formation</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {certificates.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">{c.certificateNumber}</td>
                  <td className="px-4 py-3 text-xs text-slate-700">{TRAINING_STATUS_LABELS[c.certificateType]}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{c.beneficiaryName}</td>
                  <td className="px-4 py-3 text-xs text-slate-700">{c.programTitle}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{c.issuedDate}</td>
                  <td className="px-4 py-3"><TrainingStatusBadge status={c.status} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void printCertificatePdf(c)}
                        className="inline-flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5 text-[#088A26]" />
                        <span>PDF / Imprimer</span>
                      </button>
                      {canIssue && (
                        <button
                          type="button"
                          onClick={() => void revokeCertificate(c)}
                          className="text-xs text-slate-500 hover:text-[#B42318]"
                        >
                          {c.status === 'valide' ? 'Révoquer' : 'Rétablir'}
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

      <ModalDialog open={modalOpen} title="Émettre une attestation officielle U.E.M." onClose={() => setModalOpen(false)}>
        <form onSubmit={handleIssue} className="space-y-4">
          {errorMsg && (
            <p className="border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
              {errorMsg}
            </p>
          )}
          <Field label="Type de document" required>
            <select value={form.certificateType} onChange={(e) => setForm({ ...form, certificateType: e.target.value as CertificateType })} className={inputClass}>
              {CERT_TYPES.map((t) => (
                <option key={t} value={t}>{TRAINING_STATUS_LABELS[t]}</option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Formation" required>
              <select required value={form.programId} onChange={(e) => setForm({ ...form, programId: e.target.value, beneficiaryUserId: '' })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Bénéficiaire" required>
              <select required value={form.beneficiaryUserId} onChange={(e) => setForm({ ...form, beneficiaryUserId: e.target.value })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {eligibleParticipants.map((r) => (
                  <option key={r.id} value={r.userId}>{r.fullName}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mention / Résultat affiché">
              <input value={form.scoreSummary} onChange={(e) => setForm({ ...form, scoreSummary: e.target.value })} placeholder="Ex. 16 / 20 — Mention Bien" className={inputClass} />
            </Field>
            <Field label="Mention de cachet">
              <input value={form.stampLabel} onChange={(e) => setForm({ ...form, stampLabel: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="border border-slate-200 bg-slate-50 p-3 text-xs">
            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={form.externalRecognitionVerified}
                onChange={(e) => setForm({ ...form, externalRecognitionVerified: e.target.checked })}
                className="h-4 w-4 accent-[#088A26]"
              />
              <span>Reconnaissance externe vérifiée et accordée</span>
            </label>
            {form.externalRecognitionVerified && (
              <input
                value={form.externalRecognitionNote}
                onChange={(e) => setForm({ ...form, externalRecognitionNote: e.target.value })}
                placeholder="Référence de l'arrêté ou agrément vérifié"
                className={`${inputClass} mt-2`}
              />
            )}
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>
              <Award className="h-4 w-4" />
              <span>Émettre le document</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

/**
 * Reusable public modal for LandingPage.tsx and QR code URLs (?verify=UEM-CERT-...).
 */
export const PublicCertificateVerifyModal: React.FC<{
  open: boolean;
  initialCode?: string;
  onClose: () => void;
}> = ({ open, initialCode = '', onClose }) => {
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TrainingCertificateDoc | null | 'not_found'>(null);

  const runLookup = async (targetCode: string) => {
    const cleaned = targetCode.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setResult(null);
    try {
      const snap = await getDoc(doc(db, 'training_certificates', cleaned));
      if (snap.exists()) {
        setResult({ id: snap.id, ...(snap.data() as TrainingCertificateDoc) });
      } else {
        setResult('not_found');
      }
    } catch {
      setResult('not_found');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (open && initialCode) {
      setCode(initialCode);
      void runLookup(initialCode);
    }
  }, [open, initialCode]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Vérifier une attestation U.E.M.
            </h2>
            <p className="text-xs text-slate-500">
              Saisissez le numéro unique figurant sur le document ou scannez son QR code.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-slate-500 hover:text-slate-900">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(code);
          }}
          className="mt-4 flex gap-2"
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="UEM-CERT-2026-XXXX"
            className={`${inputClass} flex-1 font-mono uppercase`}
          />
          <button type="submit" disabled={loading} className={primaryBtnClass}>
            {loading ? '...' : 'Vérifier'}
          </button>
        </form>

        {result === 'not_found' && (
          <p className="mt-4 border border-[#B42318]/30 bg-red-50 px-3 py-2 text-xs text-[#B42318]">
            Aucune attestation trouvée pour ce numéro de référence.
          </p>
        )}

        {result && result !== 'not_found' && (
          <div className={`mt-4 border p-4 text-xs ${result.status === 'valide' ? 'border-[#088A26]/40 bg-[#E8FCEC]' : 'border-[#B42318]/40 bg-red-50'}`}>
            <p className="font-semibold text-slate-900">
              {result.status === 'valide' ? 'Attestation authentique et valide' : 'Attestation révoquée'}
            </p>
            <dl className="mt-2 space-y-1 text-slate-700">
              <div><span className="text-slate-500">Numéro :</span> <span className="font-mono font-semibold">{result.certificateNumber}</span></div>
              <div><span className="text-slate-500">Type :</span> {TRAINING_STATUS_LABELS[result.certificateType]}</div>
              <div><span className="text-slate-500">Bénéficiaire :</span> <strong>{result.beneficiaryName}</strong></div>
              <div><span className="text-slate-500">Formation :</span> {result.programTitle}</div>
              <div><span className="text-slate-500">Délivrée le :</span> {result.issuedDate}</div>
            </dl>
            <p className="mt-2 text-[11px] text-slate-500">
              {result.externalRecognitionVerified && result.externalRecognitionNote
                ? `Reconnaissance externe vérifiée : ${result.externalRecognitionNote}`
                : "Attestation interne délivrée par U.E.M. — aucune reconnaissance d'autorité externe revendiquée."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
