import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Calculator, CheckCircle2, Plus } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { logAudit } from '../lib/audit';
import { isFinanceRole } from '../lib/permissions';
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
import type { FinancialTransactionDoc, PaymentDoc, PlacementContributionDoc } from '../types/uem';

const round2 = (n: number) => Math.round(n * 100) / 100;

export const FinanceModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [tab, setTab] = useState<'contributions15' | 'payments' | 'transactions'>('contributions15');
  const [periodMode, setPeriodMode] = useState<'monthly' | 'annual'>('monthly');
  const [contributions, setContributions] = useState<PlacementContributionDoc[]>([]);
  const [payments, setPayments] = useState<PaymentDoc[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransactionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [contribOpen, setContribOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [txOpen, setTxOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const [contribForm, setContribForm] = useState({
    professionalName: '',
    establishmentName: '',
    netSalary: 0,
    currency: 'USD' as 'USD' | 'CDF',
    startDate: today,
    notes: '',
  });

  const [payForm, setPayForm] = useState({
    payerName: '',
    category: 'Contribution membre',
    amount: 0,
    currency: 'USD' as 'USD' | 'CDF',
    method: 'Mobile Money',
    reference: '',
    date: today,
    status: 'received' as PaymentDoc['status'],
  });

  const [txForm, setTxForm] = useState({
    direction: 'expense' as 'income' | 'expense',
    label: '',
    category: 'Fonctionnement',
    amount: 0,
    currency: 'USD' as 'USD' | 'CDF',
    date: today,
    notes: '',
  });

  const authorized = isFinanceRole(profile?.role);

  const load = useCallback(async () => {
    if (!firebaseUser || !authorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [cSnap, pSnap, tSnap] = await Promise.all([
        getDocs(query(collection(db, 'placementContributions'), limit(150))),
        getDocs(query(collection(db, 'payments'), limit(150))),
        getDocs(query(collection(db, 'financialTransactions'), limit(150))),
      ]);
      setContributions(cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as PlacementContributionDoc) })));
      setPayments(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as PaymentDoc) })));
      setTransactions(tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as FinancialTransactionDoc) })));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'finance');
    } finally {
      setLoading(false);
    }
  }, [authorized, firebaseUser]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    const payUsd = payments
      .filter((p) => p.currency === 'USD' && p.status === 'received')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const incUsd = transactions
      .filter((t) => t.currency === 'USD' && t.direction === 'income')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const expUsd = transactions
      .filter((t) => t.currency === 'USD' && t.direction === 'expense')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const expected15Usd = contributions
      .filter((c) => c.currency === 'USD')
      .reduce((s, c) => s + Number(c.totalSixMonths || 0), 0);
    const collected15Usd = contributions
      .filter((c) => c.currency === 'USD')
      .reduce((s, c) => s + Number(c.monthlyContribution || 0) * Number(c.monthsPaid || 0), 0);
    return {
      usdIn: payUsd + incUsd,
      usdOut: expUsd,
      usdNet: payUsd + incUsd - expUsd,
      expected15Usd,
      collected15Usd,
    };
  }, [contributions, payments, transactions]);

  const chartData = useMemo(() => {
    const keyOf = (dateStr?: string) => {
      if (!dateStr || dateStr.length < 4) return 'Autre';
      return periodMode === 'annual' ? dateStr.slice(0, 4) : dateStr.slice(0, 7);
    };
    const map = new Map<string, { periode: string; Recettes: number; Dépenses: number }>();
    const add = (k: string, kind: 'in' | 'out', amount: number) => {
      const entry = map.get(k) || { periode: k, Recettes: 0, Dépenses: 0 };
      if (kind === 'in') entry.Recettes = round2(entry.Recettes + amount);
      else entry.Dépenses = round2(entry.Dépenses + amount);
      map.set(k, entry);
    };

    payments
      .filter((p) => p.currency === 'USD' && p.status === 'received')
      .forEach((p) => add(keyOf(p.date), 'in', Number(p.amount || 0)));
    transactions
      .filter((t) => t.currency === 'USD')
      .forEach((t) => add(keyOf(t.date), t.direction === 'income' ? 'in' : 'out', Number(t.amount || 0)));

    const list = Array.from(map.values()).sort((a, b) => a.periode.localeCompare(b.periode));
    return list.length > 0
      ? list
      : [{ periode: periodMode === 'annual' ? today.slice(0, 4) : today.slice(0, 7), Recettes: 0, Dépenses: 0 }];
  }, [payments, transactions, periodMode, today]);

  const liveMonthly = round2(Math.max(0, Number(contribForm.netSalary) || 0) * 0.15);
  const liveTotal = round2(liveMonthly * 6);

  const createContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const id = newDocId('c15');
    const net = Math.max(0, Number(contribForm.netSalary) || 0);
    const monthly = round2(net * 0.15);
    const total = round2(monthly * 6);
    try {
      await setDoc(doc(db, 'placementContributions', id), {
        recordedBy: firebaseUser.uid,
        professionalName: contribForm.professionalName.trim().slice(0, 160),
        establishmentName: contribForm.establishmentName.trim().slice(0, 160),
        netSalary: net,
        currency: contribForm.currency,
        monthlyContribution: monthly,
        totalSixMonths: total,
        monthsPaid: 0,
        startDate: contribForm.startDate.slice(0, 20),
        status: 'active',
        notes: contribForm.notes.trim().slice(0, 600),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'CREATION_CONTRIBUTION_15',
        targetCollection: 'placementContributions',
        targetId: id,
        summary: `Suivi 15% créé pour ${contribForm.professionalName} (${monthly} ${contribForm.currency}/mois × 6)`,
      });
      setContribOpen(false);
      setContribForm({
        professionalName: '',
        establishmentName: '',
        netSalary: 0,
        currency: 'USD',
        startDate: today,
        notes: '',
      });
      setNotice('Plan de contribution 15% (6 mois) créé.');
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `placementContributions/${id}`);
    }
  };

  const recordInstallment = async (item: PlacementContributionDoc) => {
    if (!item.id || !firebaseUser || !profile || item.monthsPaid >= 6) return;
    const nextMonths = Math.min(6, Number(item.monthsPaid || 0) + 1);
    const nextStatus: PlacementContributionDoc['status'] = nextMonths >= 6 ? 'completed' : 'active';
    const payId = newDocId('pay');
    try {
      await updateDoc(doc(db, 'placementContributions', item.id), {
        monthsPaid: nextMonths,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'payments', payId), {
        recordedBy: firebaseUser.uid,
        payerName: item.professionalName.slice(0, 160),
        category: `Contribution 15% (${nextMonths}/6)`,
        amount: item.monthlyContribution,
        currency: item.currency,
        method: 'Suivi placement U.E.M.',
        reference: `${item.id}-M${nextMonths}`.slice(0, 80),
        date: today,
        status: 'received',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'MENSUALITE_15_ENREGISTREE',
        targetCollection: 'placementContributions',
        targetId: item.id,
        summary: `Mensualité ${nextMonths}/6 enregistrée pour ${item.professionalName} (${item.monthlyContribution} ${item.currency})`,
      });
      setNotice(`Mensualité ${nextMonths}/6 enregistrée pour ${item.professionalName} et comptabilisée.`);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `placementContributions/${item.id}`);
    }
  };

  const createPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const id = newDocId('pay');
    try {
      await setDoc(doc(db, 'payments', id), {
        recordedBy: firebaseUser.uid,
        payerName: payForm.payerName.trim().slice(0, 160),
        category: payForm.category.trim().slice(0, 80),
        amount: Math.max(0, Number(payForm.amount) || 0),
        currency: payForm.currency,
        method: payForm.method.trim().slice(0, 60),
        reference: payForm.reference.trim().slice(0, 80),
        date: payForm.date.slice(0, 20),
        status: payForm.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'ENREGISTREMENT_PAIEMENT',
        targetCollection: 'payments',
        targetId: id,
        summary: `Contribution ${payForm.amount} ${payForm.currency} — ${payForm.payerName}`,
      });
      setPayOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `payments/${id}`);
    }
  };

  const createTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const id = newDocId('tx');
    try {
      await setDoc(doc(db, 'financialTransactions', id), {
        recordedBy: firebaseUser.uid,
        direction: txForm.direction,
        label: txForm.label.trim().slice(0, 180),
        category: txForm.category.trim().slice(0, 80),
        amount: Math.max(0, Number(txForm.amount) || 0),
        currency: txForm.currency,
        date: txForm.date.slice(0, 20),
        notes: txForm.notes.trim().slice(0, 800),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        actorId: firebaseUser.uid,
        actorRole: profile.role,
        action: 'ECRITURE_COMPTABLE',
        targetCollection: 'financialTransactions',
        targetId: id,
        summary: `${txForm.direction === 'income' ? 'Recette' : 'Dépense'} ${txForm.amount} ${txForm.currency} — ${txForm.label}`,
      });
      setTxOpen(false);
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `financialTransactions/${id}`);
    }
  };

  const updatePaymentStatus = async (id: string, status: PaymentDoc['status']) => {
    if (!firebaseUser || !profile) return;
    try {
      await updateDoc(doc(db, 'payments', id), {
        status,
        updatedAt: serverTimestamp(),
      });
      setPayments((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payments/${id}`);
    }
  };

  if (!authorized) {
    return (
      <EmptyState
        title="Accès financier restreint"
        description="Les données financières internes de U.E.M. sont exclusivement accessibles à la Direction financière, à la Direction générale et au Super administrateur."
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Gestion financière & contributions 15%"
        subtitle="Espace strictement confidentiel : calcul automatique des contributions de placement (15% × 6 mois), paiements et comptabilité."
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setContribOpen(true)} className={greenBtnClass}>
              <Calculator className="h-4 w-4" />
              <span>Nouveau suivi 15%</span>
            </button>
            <button type="button" onClick={() => setPayOpen(true)} className={secondaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Paiement</span>
            </button>
            <button type="button" onClick={() => setTxOpen(true)} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Écriture</span>
            </button>
          </div>
        }
      />

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {loading ? (
        <LoadingRows rows={5} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Recettes confirmées (USD)</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#088A26]">
                {totals.usdIn.toLocaleString('fr-FR')} $
              </p>
            </div>
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Dépenses enregistrées (USD)</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#B42318]">
                {totals.usdOut.toLocaleString('fr-FR')} $
              </p>
            </div>
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Solde net (USD)</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#2567E8]">
                {totals.usdNet.toLocaleString('fr-FR')} $
              </p>
            </div>
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Contributions 15% perçues (USD)</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {totals.collected15Usd.toLocaleString('fr-FR')} $
              </p>
              <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                sur {totals.expected15Usd.toLocaleString('fr-FR')} $ attendus
              </p>
            </div>
          </div>

          <div className="border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Balance recettes / dépenses (USD)
              </h3>
              <div className="inline-flex border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setPeriodMode('monthly')}
                  className={`px-3 py-1 text-xs font-medium ${
                    periodMode === 'monthly' ? 'bg-white text-[#2567E8] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Mensuel
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodMode('annual')}
                  className={`px-3 py-1 text-xs font-medium ${
                    periodMode === 'annual' ? 'bg-white text-[#2567E8] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Annuel
                </button>
              </div>
            </div>
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="periode" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Recettes" fill="#09CE33" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="Dépenses" fill="#528EFF" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="inline-flex flex-wrap border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab('contributions15')}
              className={`px-4 py-1.5 text-xs font-semibold ${
                tab === 'contributions15' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
              }`}
            >
              Contributions 15% ({contributions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('payments')}
              className={`px-4 py-1.5 text-xs font-semibold ${
                tab === 'payments' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
              }`}
            >
              Paiements reçus ({payments.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('transactions')}
              className={`px-4 py-1.5 text-xs font-semibold ${
                tab === 'transactions' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
              }`}
            >
              Comptabilité &amp; dépenses ({transactions.length})
            </button>
          </div>

          {tab === 'contributions15' ? (
            contributions.length === 0 ? (
              <EmptyState
                title="Aucun suivi de contribution 15%"
                description="Créez un plan après un placement : U.E.M. calcule automatiquement 15% du salaire net pendant 6 mois."
                action={
                  <button type="button" onClick={() => setContribOpen(true)} className={greenBtnClass}>
                    Créer le premier calcul 15%
                  </button>
                }
              />
            ) : (
              <div className="overflow-x-auto border border-slate-200 bg-white">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Professionnel &amp; structure</th>
                      <th className="px-4 py-3 text-right">Salaire net</th>
                      <th className="px-4 py-3 text-right">15% / mois</th>
                      <th className="px-4 py-3 text-right">Total 6 mois</th>
                      <th className="px-4 py-3">Progression</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {contributions.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{c.professionalName}</p>
                          <p className="text-xs text-slate-500">
                            {c.establishmentName} · Début {c.startDate}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {Number(c.netSalary).toLocaleString('fr-FR')} {c.currency}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums font-semibold text-[#2567E8]">
                          {Number(c.monthlyContribution).toLocaleString('fr-FR')} {c.currency}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-900">
                          {Number(c.totalSixMonths).toLocaleString('fr-FR')} {c.currency}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-24 bg-slate-200">
                              <div
                                className="h-2 bg-[#088A26]"
                                style={{ width: `${Math.min(100, (c.monthsPaid / 6) * 100)}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs tabular-nums text-slate-700">
                              {c.monthsPaid}/6 mois
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3"><StatusText status={c.status} /></td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {c.monthsPaid < 6 ? (
                            <button
                              type="button"
                              onClick={() => void recordInstallment(c)}
                              className="inline-flex items-center gap-1 bg-[#088A26] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#066E1E]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>+1 mensualité</span>
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-[#088A26]">Soldé</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : tab === 'payments' ? (
            payments.length === 0 ? (
              <EmptyState
                title="Aucun paiement enregistré"
                description="Enregistrez les contributions financières des membres ou partenaires."
              />
            ) : (
              <div className="overflow-x-auto border border-slate-200 bg-white">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Payeur</th>
                      <th className="px-4 py-3">Catégorie</th>
                      <th className="px-4 py-3">Méthode</th>
                      <th className="px-4 py-3 text-right">Montant</th>
                      <th className="px-4 py-3">Statut</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">{p.date}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{p.payerName}</td>
                        <td className="px-4 py-3 text-slate-700">{p.category}</td>
                        <td className="px-4 py-3 text-slate-600">{p.method || '—'}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {Number(p.amount).toLocaleString('fr-FR')} {p.currency}
                        </td>
                        <td className="px-4 py-3"><StatusText status={p.status} /></td>
                        <td className="px-4 py-3 text-right">
                          {p.id && (
                            <select
                              value={p.status}
                              onChange={(e) => void updatePaymentStatus(p.id!, e.target.value as PaymentDoc['status'])}
                              className="border border-slate-300 bg-white px-2 py-1 text-xs"
                            >
                              <option value="pending">En attente</option>
                              <option value="received">Reçu</option>
                              <option value="cancelled">Annulé</option>
                            </select>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : transactions.length === 0 ? (
            <EmptyState
              title="Aucune écriture comptable"
              description="Ajoutez vos recettes et dépenses opérationnelles pour suivre le solde net."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Libellé</th>
                    <th className="px-4 py-3">Catégorie</th>
                    <th className="px-4 py-3 text-right">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600">{t.date}</td>
                      <td className={`px-4 py-3 text-xs font-semibold ${t.direction === 'income' ? 'text-[#088A26]' : 'text-[#B42318]'}`}>
                        {t.direction === 'income' ? 'Recette' : 'Dépense'}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{t.label}</td>
                      <td className="px-4 py-3 text-slate-700">{t.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {t.direction === 'expense' ? '−' : '+'}
                        {Number(t.amount).toLocaleString('fr-FR')} {t.currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <ModalDialog open={contribOpen} title="Calculateur & suivi contribution 15% (6 mois)" onClose={() => setContribOpen(false)}>
        <form onSubmit={createContribution} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Professionnel placé" required>
              <input required value={contribForm.professionalName} onChange={(e) => setContribForm({ ...contribForm, professionalName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Établissement d'accueil" required>
              <input required value={contribForm.establishmentName} onChange={(e) => setContribForm({ ...contribForm, establishmentName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Salaire net mensuel" required>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={contribForm.netSalary}
                onChange={(e) => setContribForm({ ...contribForm, netSalary: Number(e.target.value) })}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Devise" required>
              <select value={contribForm.currency} onChange={(e) => setContribForm({ ...contribForm, currency: e.target.value as 'USD' | 'CDF' })} className={inputClass}>
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </Field>
            <Field label="Date de prise de service" required>
              <input type="date" required value={contribForm.startDate} onChange={(e) => setContribForm({ ...contribForm, startDate: e.target.value })} className={inputClass} />
            </Field>
          </div>

          <div className="grid gap-4 border border-[#2567E8]/25 bg-[#EDF4FF] p-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-600">Contribution mensuelle (15%)</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#2567E8]">
                {liveMonthly.toLocaleString('fr-FR')} {contribForm.currency}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-600">Total attendu sur 6 mois</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#088A26]">
                {liveTotal.toLocaleString('fr-FR')} {contribForm.currency}
              </p>
            </div>
          </div>

          <Field label="Observations">
            <textarea rows={2} value={contribForm.notes} onChange={(e) => setContribForm({ ...contribForm, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setContribOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Créer le suivi 15%</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={payOpen} title="Enregistrer un paiement" onClose={() => setPayOpen(false)}>
        <form onSubmit={createPayment} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom du payeur / structure" required>
              <input required value={payForm.payerName} onChange={(e) => setPayForm({ ...payForm, payerName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Catégorie" required>
              <input required value={payForm.category} onChange={(e) => setPayForm({ ...payForm, category: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Montant" required>
              <input type="number" min={0} step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Devise" required>
              <select value={payForm.currency} onChange={(e) => setPayForm({ ...payForm, currency: e.target.value as 'USD' | 'CDF' })} className={inputClass}>
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </Field>
            <Field label="Méthode">
              <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className={inputClass}>
                <option value="Mobile Money">Mobile Money</option>
                <option value="Virement bancaire">Virement bancaire</option>
                <option value="Espèces">Espèces</option>
                <option value="Autre">Autre</option>
              </select>
            </Field>
            <Field label="Date" required>
              <input type="date" required value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Référence / reçu">
              <input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={payForm.status} onChange={(e) => setPayForm({ ...payForm, status: e.target.value as PaymentDoc['status'] })} className={inputClass}>
                <option value="received">Reçu</option>
                <option value="pending">En attente</option>
                <option value="cancelled">Annulé</option>
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setPayOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={txOpen} title="Nouvelle écriture comptable" onClose={() => setTxOpen(false)}>
        <form onSubmit={createTransaction} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sens" required>
              <select value={txForm.direction} onChange={(e) => setTxForm({ ...txForm, direction: e.target.value as 'income' | 'expense' })} className={inputClass}>
                <option value="expense">Dépense</option>
                <option value="income">Recette</option>
              </select>
            </Field>
            <Field label="Libellé" required>
              <input required value={txForm.label} onChange={(e) => setTxForm({ ...txForm, label: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Catégorie" required>
              <input required value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date" required>
              <input type="date" required value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Montant" required>
              <input type="number" min={0} step="0.01" required value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Devise" required>
              <select value={txForm.currency} onChange={(e) => setTxForm({ ...txForm, currency: e.target.value as 'USD' | 'CDF' })} className={inputClass}>
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </Field>
          </div>
          <Field label="Notes justificatives">
            <textarea rows={3} value={txForm.notes} onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setTxOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
