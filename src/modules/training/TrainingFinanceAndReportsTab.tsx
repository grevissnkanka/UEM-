import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Download, Plus, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { isFinanceRole } from '../../lib/permissions';
import { downloadTextFile, escapeHtml, printOfficialDocument } from '../../lib/printUtils';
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
  csvCell,
  generateTrainingCode,
  TRAINING_STATUS_LABELS,
  type AttendanceRecordDoc,
  type TrainerDoc,
  type TrainingCertificateDoc,
  type TrainingPaymentDoc,
  type TrainingPaymentStatus,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingResultDoc,
} from '../../types/training';
import { TrainingStatusBadge } from './trainingHelpers';

interface TrainingFinanceTabProps {
  programs: TrainingProgramV2Doc[];
  registrations: TrainingRegistrationDoc[];
  payments: TrainingPaymentDoc[];
  onReload: () => Promise<void>;
}

export const TrainingFinanceTab: React.FC<TrainingFinanceTabProps> = ({
  programs,
  registrations,
  payments,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canAccess = isFinanceRole(profile?.role);
  const [modalOpen, setModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({
    programId: '',
    participantName: '',
    participantUserId: '',
    isFree: false,
    registrationFee: 0,
    tuitionFee: 0,
    discount: 0,
    exemption: false,
    amountPaid: 0,
    currency: 'USD' as 'USD' | 'CDF',
    paymentMethod: 'Espèces / Caisse U.E.M.',
    reference: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
    status: 'en_attente' as TrainingPaymentStatus,
  });

  if (!canAccess) {
    return (
      <EmptyState
        title="Accès financier restreint"
        description="Les frais internes, exonérations et paiements de formation sont strictement réservés à la Direction financière et à la Direction générale."
      />
    );
  }

  const totalReceivedUsd = payments
    .filter((p) => p.currency === 'USD' && p.status !== 'annule')
    .reduce((sum, p) => sum + (p.amountPaid || 0), 0);
  const totalPendingUsd = payments
    .filter((p) => p.currency === 'USD' && p.status !== 'annule')
    .reduce((sum, p) => sum + (p.balanceDue || 0), 0);
  const totalReceivedCdf = payments
    .filter((p) => p.currency === 'CDF' && p.status !== 'annule')
    .reduce((sum, p) => sum + (p.amountPaid || 0), 0);
  const freeCount = programs.filter((p) => !p.isPaid).length;
  const paidCount = programs.filter((p) => p.isPaid).length;

  const savePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const prog = programs.find((p) => p.id === form.programId);
    if (!prog?.id) return;
    const regFee = form.isFree || form.exemption ? 0 : Math.max(0, Number(form.registrationFee) || 0);
    const tutFee = form.isFree || form.exemption ? 0 : Math.max(0, Number(form.tuitionFee) || 0);
    const disc = form.isFree || form.exemption ? 0 : Math.max(0, Number(form.discount) || 0);
    const netDue = Math.max(0, regFee + tutFee - disc);
    const paid = form.isFree || form.exemption ? 0 : Math.max(0, Number(form.amountPaid) || 0);
    const balance = Math.max(0, netDue - paid);
    const computedStatus: TrainingPaymentStatus = form.exemption
      ? 'exonere'
      : form.isFree
      ? 'recu'
      : paid >= netDue && netDue > 0
      ? 'recu'
      : paid > 0
      ? 'partiel'
      : form.status;

    const id = newDocId('tpay');
    const code = generateTrainingCode('PAY');
    try {
      await setDoc(doc(db, 'training_payments', id), {
        code,
        registrationId: '',
        programId: prog.id,
        programTitle: prog.title.slice(0, 160),
        participantUserId: form.participantUserId.trim().slice(0, 128),
        participantName: form.participantName.trim().slice(0, 120),
        isFree: form.isFree,
        registrationFee: regFee,
        tuitionFee: tutFee,
        discount: disc,
        exemption: form.exemption,
        amountPaid: paid,
        balanceDue: balance,
        currency: form.currency,
        paymentMethod: form.paymentMethod.trim().slice(0, 80),
        reference: form.reference.trim().slice(0, 80),
        paymentDate: form.paymentDate.slice(0, 30),
        notes: form.notes.trim().slice(0, 600),
        status: computedStatus,
        recordedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setModalOpen(false);
      setNotice(`Enregistrement financier ${code} sauvegardé.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `training_payments/${id}`);
    }
  };

  const markStatus = async (p: TrainingPaymentDoc, status: TrainingPaymentStatus) => {
    if (!p.id) return;
    try {
      await updateDoc(doc(db, 'training_payments', p.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `training_payments/${p.id}`);
    }
  };

  const printReceipt = (p: TrainingPaymentDoc) => {
    const html = `
      <h1>Reçu administratif — Formation U.E.M.</h1>
      <p class="sub">Référence : ${escapeHtml(p.code)}</p>
      <div class="grid">
        <div class="row"><div class="cell-k">Participant</div><div class="cell-v">${escapeHtml(p.participantName)}</div></div>
        <div class="row"><div class="cell-k">Formation</div><div class="cell-v">${escapeHtml(p.programTitle)}</div></div>
        <div class="row"><div class="cell-k">Type</div><div class="cell-v">${p.exemption ? 'Exonéré' : p.isFree ? 'Gratuite' : 'Payante'}</div></div>
        <div class="row"><div class="cell-k">Frais d'inscription</div><div class="cell-v">${p.registrationFee} ${p.currency}</div></div>
        <div class="row"><div class="cell-k">Frais de formation</div><div class="cell-v">${p.tuitionFee} ${p.currency}</div></div>
        <div class="row"><div class="cell-k">Réduction autorisée</div><div class="cell-v">${p.discount} ${p.currency}</div></div>
        <div class="row"><div class="cell-k">Montant reçu</div><div class="cell-v"><strong>${p.amountPaid} ${p.currency}</strong></div></div>
        <div class="row"><div class="cell-k">Solde restant</div><div class="cell-v">${p.balanceDue} ${p.currency}</div></div>
        <div class="row"><div class="cell-k">Mode / Référence</div><div class="cell-v">${escapeHtml([p.paymentMethod, p.reference].filter(Boolean).join(' · ') || '—')}</div></div>
        <div class="row"><div class="cell-k">Date</div><div class="cell-v">${escapeHtml(p.paymentDate)}</div></div>
        <div class="row"><div class="cell-k">Statut</div><div class="cell-v">${escapeHtml(TRAINING_STATUS_LABELS[p.status] || p.status)}</div></div>
      </div>
      <div class="sig">
        <div>Le Participant</div>
        <div>Direction financière U.E.M.</div>
      </div>
    `;
    printOfficialDocument(`Recu ${p.code}`, html);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Gestion administrative et financière des formations
          </h3>
          <p className="text-xs text-slate-500">
            Saisie manuelle et traçable des frais, réductions, exonérations et soldes. Aucune transaction bancaire en ligne n&apos;est simulée.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const p = programs[0];
            setForm({
              programId: p?.id || '',
              participantName: '',
              participantUserId: '',
              isFree: p ? !p.isPaid : false,
              registrationFee: p?.registrationFee ?? 0,
              tuitionFee: p?.tuitionFee ?? 0,
              discount: 0,
              exemption: false,
              amountPaid: 0,
              currency: p?.feeCurrency || 'USD',
              paymentMethod: 'Espèces / Caisse U.E.M.',
              reference: '',
              paymentDate: new Date().toISOString().slice(0, 10),
              notes: '',
              status: 'en_attente',
            });
            setModalOpen(true);
          }}
          className={primaryBtnClass}
        >
          <Plus className="h-4 w-4" />
          <span>Enregistrer un paiement</span>
        </button>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Reçus (USD)</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#088A26]">{totalReceivedUsd.toFixed(2)} $</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Soldes en attente (USD)</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#2567E8]">{totalPendingUsd.toFixed(2)} $</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Reçus (CDF)</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{totalReceivedCdf.toLocaleString('fr-FR')} FC</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Gratuites / Payantes</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{freeCount} / {paidCount}</p>
        </div>
      </div>

      {payments.length === 0 ? (
        <EmptyState
          title="Aucune transaction de formation enregistrée"
          description="Saisissez les frais, réductions autorisées, exonérations et encaissements réels."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Réf.</th>
                <th className="px-4 py-3">Participant / Formation</th>
                <th className="px-4 py-3">Payé</th>
                <th className="px-4 py-3">Solde</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.code}</td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-medium text-slate-900">{p.participantName}</p>
                    <p className="text-slate-500">{p.programTitle}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-[#088A26]">
                    {p.amountPaid} {p.currency}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">
                    {p.balanceDue} {p.currency}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.paymentDate}</td>
                  <td className="px-4 py-3"><TrainingStatusBadge status={p.status} /></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => printReceipt(p)}
                        className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Reçu</span>
                      </button>
                      <select
                        value={p.status}
                        onChange={(e) => void markStatus(p, e.target.value as TrainingPaymentStatus)}
                        className="border border-slate-300 bg-white px-2 py-1 text-xs"
                        aria-label="Statut paiement"
                      >
                        <option value="en_attente">En attente</option>
                        <option value="partiel">Partiel</option>
                        <option value="recu">Reçu</option>
                        <option value="exonere">Exonéré</option>
                        <option value="annule">Annulé</option>
                      </select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalDialog open={modalOpen} title="Enregistrer un paiement / exonération" onClose={() => setModalOpen(false)}>
        <form onSubmit={savePayment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Formation" required>
              <select
                required
                value={form.programId}
                onChange={(e) => {
                  const prog = programs.find((p) => p.id === e.target.value);
                  setForm({
                    ...form,
                    programId: e.target.value,
                    isFree: prog ? !prog.isPaid : false,
                    registrationFee: prog?.registrationFee ?? 0,
                    tuitionFee: prog?.tuitionFee ?? 0,
                    currency: prog?.feeCurrency || 'USD',
                  });
                }}
                className={inputClass}
              >
                <option value="">— Sélectionner —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Participant" required>
              <input
                required
                list="training-participants-list"
                value={form.participantName}
                onChange={(e) => setForm({ ...form, participantName: e.target.value })}
                className={inputClass}
              />
              <datalist id="training-participants-list">
                {registrations.map((r) => (
                  <option key={r.id} value={r.fullName} />
                ))}
              </datalist>
            </Field>
          </div>
          <div className="flex flex-wrap gap-4 border border-slate-200 bg-slate-50 p-3 text-xs">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.isFree} onChange={(e) => setForm({ ...form, isFree: e.target.checked })} className="h-4 w-4" />
              <span>Formation gratuite</span>
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.exemption} onChange={(e) => setForm({ ...form, exemption: e.target.checked })} className="h-4 w-4" />
              <span>Exonération autorisée</span>
            </label>
          </div>
          {!form.isFree && !form.exemption && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Frais d'inscription">
                <input type="number" min={0} value={form.registrationFee} onChange={(e) => setForm({ ...form, registrationFee: Number(e.target.value) })} className={inputClass} />
              </Field>
              <Field label="Frais de formation">
                <input type="number" min={0} value={form.tuitionFee} onChange={(e) => setForm({ ...form, tuitionFee: Number(e.target.value) })} className={inputClass} />
              </Field>
              <Field label="Réduction">
                <input type="number" min={0} value={form.discount} onChange={(e) => setForm({ ...form, discount: Number(e.target.value) })} className={inputClass} />
              </Field>
              <Field label="Montant reçu">
                <input type="number" min={0} value={form.amountPaid} onChange={(e) => setForm({ ...form, amountPaid: Number(e.target.value) })} className={inputClass} />
              </Field>
              <Field label="Devise">
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value as 'USD' | 'CDF' })} className={inputClass}>
                  <option value="USD">USD</option>
                  <option value="CDF">CDF</option>
                </select>
              </Field>
              <Field label="Date">
                <input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} className={inputClass} />
              </Field>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Moyen de paiement">
              <input value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Référence / N° bordereau">
              <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

interface TrainingReportsTabProps {
  programs: TrainingProgramV2Doc[];
  trainers: TrainerDoc[];
  registrations: TrainingRegistrationDoc[];
  attendance: AttendanceRecordDoc[];
  results: TrainingResultDoc[];
  certificates: TrainingCertificateDoc[];
}

export const TrainingReportsTab: React.FC<TrainingReportsTabProps> = ({
  programs,
  trainers,
  registrations,
  attendance,
  results,
  certificates,
}) => {
  const [filterDomain, setFilterDomain] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const domains = useMemo(
    () => Array.from(new Set(programs.map((p) => p.domainName).filter(Boolean))),
    [programs]
  );

  const filteredPrograms = useMemo(
    () =>
      programs.filter(
        (p) =>
          (!filterDomain || p.domainName === filterDomain) &&
          (!filterStatus || p.status === filterStatus)
      ),
    [programs, filterDomain, filterStatus]
  );

  const progIds = new Set(filteredPrograms.map((p) => p.id));
  const scopedRegs = registrations.filter((r) => progIds.has(r.programId));
  const scopedAtt = attendance.filter((a) => progIds.has(a.programId));
  const scopedRes = results.filter((r) => progIds.has(r.programId));
  const scopedCerts = certificates.filter((c) => !c.programId || progIds.has(c.programId));

  const attendanceRate =
    scopedAtt.length > 0
      ? Math.round(
          (scopedAtt.filter((a) => a.status === 'present' || a.status === 'retard').length /
            scopedAtt.length) *
            100
        )
      : 0;
  const validatedResults = scopedRes.filter((r) => r.pedagogicallyValidated);
  const passRate =
    validatedResults.length > 0
      ? Math.round(
          (validatedResults.filter((r) => r.outcome === 'reussi').length / validatedResults.length) * 100
        )
      : 0;

  const topPrograms = filteredPrograms
    .map((p) => ({
      name: p.title.length > 22 ? `${p.title.slice(0, 22)}…` : p.title,
      inscrits: registrations.filter((r) => r.programId === p.id).length,
    }))
    .sort((a, b) => b.inscrits - a.inscrits)
    .slice(0, 6);

  const exportCsv = () => {
    const header = ['Code', 'Intitulé', 'Domaine', 'Formateur', 'Début', 'Durée', 'Inscrits', 'Statut'];
    const lines = [
      header.map(csvCell).join(';'),
      ...filteredPrograms.map((p) =>
        [
          p.code,
          p.title,
          p.domainName,
          p.trainerName || '',
          p.startDate,
          p.duration,
          registrations.filter((r) => r.programId === p.id).length,
          TRAINING_STATUS_LABELS[p.status] || p.status,
        ]
          .map(csvCell)
          .join(';')
      ),
    ];
    downloadTextFile(
      `rapport-formations-uem-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${lines.join('\n')}`,
      'text/csv;charset=utf-8'
    );
  };

  const printReport = () => {
    const rowsHtml = filteredPrograms
      .map(
        (p) =>
          `<tr>
            <td class="cell-v">${escapeHtml(p.code)}</td>
            <td class="cell-v">${escapeHtml(p.title)}</td>
            <td class="cell-v">${escapeHtml(p.domainName)}</td>
            <td class="cell-v">${registrations.filter((r) => r.programId === p.id).length}</td>
            <td class="cell-v">${escapeHtml(TRAINING_STATUS_LABELS[p.status] || p.status)}</td>
          </tr>`
      )
      .join('');
    printOfficialDocument(
      'Rapport Formations UEM',
      `<h1>Rapport statistique — Formations U.E.M.</h1>
       <p class="sub">Données réelles extraites de Firestore</p>
       <div class="grid">
         <div class="row"><div class="cell-k">Formations</div><div class="cell-v">${filteredPrograms.length}</div></div>
         <div class="row"><div class="cell-k">Participants inscrits</div><div class="cell-v">${scopedRegs.length}</div></div>
         <div class="row"><div class="cell-k">Taux de présence</div><div class="cell-v">${attendanceRate}%</div></div>
         <div class="row"><div class="cell-k">Taux de réussite validé</div><div class="cell-v">${passRate}%</div></div>
         <div class="row"><div class="cell-k">Attestations délivrées</div><div class="cell-v">${scopedCerts.length}</div></div>
         <div class="row"><div class="cell-k">Formateurs actifs</div><div class="cell-v">${trainers.filter((t) => t.status === 'actif').length}</div></div>
       </div>
       <table class="grid" style="margin-top:16px;">
         <tr><th class="cell-k">Code</th><th class="cell-k">Intitulé</th><th class="cell-k">Domaine</th><th class="cell-k">Inscrits</th><th class="cell-k">Statut</th></tr>
         ${rowsHtml}
       </table>`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <select value={filterDomain} onChange={(e) => setFilterDomain(e.target.value)} className={`${inputClass} w-56`} aria-label="Filtrer par domaine">
            <option value="">Tous les domaines</option>
            {domains.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`${inputClass} w-48`} aria-label="Filtrer par statut">
            <option value="">Tous les statuts</option>
            <option value="publie">Publié</option>
            <option value="en_cours">En cours</option>
            <option value="termine">Terminé</option>
            <option value="cloture">Clôturé</option>
            <option value="archive">Archivé</option>
          </select>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={exportCsv} className={secondaryBtnClass}>
            <Download className="h-4 w-4" />
            <span>Export Excel / CSV</span>
          </button>
          <button type="button" onClick={printReport} className={primaryBtnClass}>
            <Printer className="h-4 w-4" />
            <span>Rapport PDF</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Formations</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{filteredPrograms.length}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Participants</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#2567E8]">{scopedRegs.length}</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Taux de présence</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#088A26]">{attendanceRate}%</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Taux de réussite</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#088A26]">{passRate}%</p>
        </div>
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Attestations</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{scopedCerts.length}</p>
        </div>
      </div>

      {topPrograms.length > 0 && (
        <div className="border border-slate-200 bg-white p-5">
          <h4 className="font-display text-sm font-semibold text-slate-900">
            Formations les plus demandées (inscriptions réelles)
          </h4>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topPrograms} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="inscrits" fill="#088A26" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
