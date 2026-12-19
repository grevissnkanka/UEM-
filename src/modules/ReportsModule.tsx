import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isFinanceRole, isHRRole } from '../lib/permissions';
import { escapeHtml, printOfficialDocument } from '../lib/printUtils';
import { useAuth } from '../contexts/AuthContext';
import { LoadingRows, secondaryBtnClass, SectionHeader } from '../components/ui/DataPrimitives';
import type { ApplicationDoc, PlacementDoc } from '../types/uem';

const COLORS = ['#2567E8', '#088A26', '#528EFF', '#09CE33', '#64748B', '#1A4EC2', '#B42318'];

function toMillis(val: unknown): number | null {
  if (!val) return null;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const t = Date.parse(val);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

export const ReportsModule: React.FC = () => {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<Array<{ name: string; total: number }>>([]);
  const [avgDelayDays, setAvgDelayDays] = useState<number | null>(null);
  const [activePlacements, setActivePlacements] = useState(0);
  const [finishedPlacements, setFinishedPlacements] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const list: Array<{ name: string; col: string }> = [];
        if (isHRRole(profile?.role)) {
          list.push(
            { name: 'Professionnels', col: 'professionals' },
            { name: 'Établissements', col: 'establishments' },
            { name: 'Demandes rec.', col: 'recruitments' },
            { name: 'Offres', col: 'jobOffers' },
            { name: 'Candidatures', col: 'applications' },
            { name: 'Entretiens', col: 'interviews' },
            { name: 'Placements', col: 'placements' },
            { name: 'Suivis', col: 'follow_ups' },
            { name: 'Remplacements', col: 'replacementRequests' },
            { name: 'Contrats', col: 'contracts' },
            { name: 'Formations', col: 'trainingPrograms' },
            { name: 'Stages', col: 'internships' },
          );
        }
        if (isFinanceRole(profile?.role)) {
          list.push(
            { name: 'Contributions', col: 'payments' },
            { name: 'Écritures', col: 'financialTransactions' },
          );
        }

        const results = await Promise.all(
          list.map(async (item) => {
            const snap = await getDocs(query(collection(db, item.col), limit(300)));
            return { name: item.name, total: snap.size, docs: snap.docs };
          })
        );

        if (!active) return;
        setMetrics(results.map((r) => ({ name: r.name, total: r.total })));

        // Compute real placement stats & average recruitment lead time from timestamps
        const plcEntry = results.find((r) => r.name === 'Placements');
        const appEntry = results.find((r) => r.name === 'Candidatures');
        if (plcEntry) {
          const placements = plcEntry.docs.map((d) => ({
            id: d.id,
            ...(d.data() as PlacementDoc),
          }));
          setActivePlacements(
            placements.filter((p) =>
              ['placement_confirme', 'en_activite', 'active'].includes(p.status)
            ).length
          );
          setFinishedPlacements(
            placements.filter((p) => ['termine', 'completed'].includes(p.status)).length
          );

          if (appEntry) {
            const appsById = new Map<string, ApplicationDoc>();
            appEntry.docs.forEach((d) => appsById.set(d.id, d.data() as ApplicationDoc));
            const diffs: number[] = [];
            placements.forEach((p) => {
              if (!p.applicationId) return;
              const app = appsById.get(p.applicationId);
              const tStart = toMillis(app?.createdAt);
              const tEnd = toMillis(p.createdAt) ?? toMillis(p.startDate);
              if (tStart && tEnd && tEnd >= tStart) {
                diffs.push((tEnd - tStart) / (1000 * 60 * 60 * 24));
              }
            });
            if (diffs.length > 0) {
              setAvgDelayDays(
                Math.round((diffs.reduce((s, n) => s + n, 0) / diffs.length) * 10) / 10
              );
            } else {
              setAvgDelayDays(null);
            }
          }
        }
      } catch (error) {
        if (!active) return;
        handleFirestoreError(error, OperationType.LIST, 'reports');
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [profile]);

  const exportCsv = () => {
    const lines = [
      'Indicateur,Total',
      ...metrics.map((m) => `"${m.name.replace(/"/g, '""')}",${m.total}`),
      ...(isHRRole(profile?.role)
        ? [
            `"Placements actifs",${activePlacements}`,
            `"Placements terminés",${finishedPlacements}`,
            `"Délai moyen recrutement (jours)",${avgDelayDays ?? 'N/A'}`,
          ]
        : []),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport-uem-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printReport = () => {
    const rowsHtml = metrics
      .map(
        (m) =>
          `<div class="row"><div class="cell-k">${escapeHtml(m.name)}</div><div class="cell-v">${m.total}</div></div>`
      )
      .join('');
    const extraHtml = isHRRole(profile?.role)
      ? `
        <div class="row"><div class="cell-k">Placements actifs</div><div class="cell-v">${activePlacements}</div></div>
        <div class="row"><div class="cell-k">Placements terminés</div><div class="cell-v">${finishedPlacements}</div></div>
        <div class="row"><div class="cell-k">Délai moyen de recrutement</div><div class="cell-v">${
          avgDelayDays !== null ? `${avgDelayDays} jour(s)` : 'Données insuffisantes'
        }</div></div>`
      : '';
    printOfficialDocument(
      'Rapport Statistique U.E.M.',
      `<h1>Rapport d'activités — Recrutement &amp; Placement</h1>
       <p class="sub">Généré le ${new Date().toLocaleDateString('fr-FR')} depuis les données réelles Firestore</p>
       <div class="grid">${rowsHtml}${extraHtml}</div>
       <div class="sig"><div>Service Statistiques</div><div>Direction Générale U.E.M.</div></div>`
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Rapports et statistiques"
        subtitle="Données réelles agrégées depuis les collections autorisées, avec export CSV (Excel) et impression PDF."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={printReport}
              disabled={metrics.length === 0}
              className={secondaryBtnClass}
            >
              <Printer className="h-4 w-4" />
              <span>Imprimer / PDF</span>
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={metrics.length === 0}
              className={secondaryBtnClass}
            >
              <Download className="h-4 w-4" />
              <span>Exporter CSV</span>
            </button>
          </div>
        }
      />

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          {isHRRole(profile?.role) && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Placements actifs</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#088A26]">
                  {activePlacements}
                </p>
              </div>
              <div className="border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Placements terminés</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                  {finishedPlacements}
                </p>
              </div>
              <div className="border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium text-slate-500">Délai moyen de recrutement</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#2567E8]">
                  {avgDelayDays !== null ? `${avgDelayDays} j` : '—'}
                </p>
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="border border-slate-200 bg-white p-6 lg:col-span-7">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Volume par module
              </h3>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics} margin={{ top: 8, right: 8, left: -16, bottom: 28 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      angle={-20}
                      textAnchor="end"
                      interval={0}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip />
                    <Bar
                      dataKey="total"
                      name="Enregistrements"
                      fill="#2567E8"
                      radius={[2, 2, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 bg-white p-6 lg:col-span-5">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Répartition relative
              </h3>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.filter((m) => m.total > 0)}
                      dataKey="total"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={88}
                      label
                    >
                      {metrics.map((entry, idx) => (
                        <Cell key={entry.name} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
