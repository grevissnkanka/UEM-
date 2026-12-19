import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Bell } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, OperationType } from '../lib/firebase';
import { isDirectionRole, isFinanceRole, isHRRole, ROLE_LABELS, type ModuleKey } from '../lib/permissions';
import { useAuth } from '../contexts/AuthContext';
import { EmptyState, LoadingRows, SectionHeader } from '../components/ui/DataPrimitives';
import type { AuditLogDoc, ContractDoc, NotificationDoc, PartnershipDoc, ProfessionalDoc, RecruitmentDoc } from '../types/uem';

interface KpiItem {
  label: string;
  value: number;
  target: ModuleKey;
}

interface TimelinePoint {
  period: string;
  createdAt?: unknown;
}

function extractIsoPeriod(ts: unknown, mode: 'monthly' | 'annual'): string {
  if (!ts) return 'N/A';
  let d: Date | null = null;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    d = (ts as { toDate: () => Date }).toDate();
  } else if (ts instanceof Date) {
    d = ts;
  } else if (typeof ts === 'string') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) d = parsed;
  }
  if (!d) return 'N/A';
  const y = d.getFullYear();
  if (mode === 'annual') return String(y);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export const OverviewModule: React.FC<{ onNavigate: (m: ModuleKey) => void }> = ({ onNavigate }) => {
  const { profile, firebaseUser } = useAuth();
  const [kpis, setKpis] = useState<KpiItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [activities, setActivities] = useState<AuditLogDoc[]>([]);
  const [alerts, setAlerts] = useState<{ label: string; detail: string; target: ModuleKey }[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<TimelinePoint[]>([]);
  const [periodMode, setPeriodMode] = useState<'monthly' | 'annual'>('monthly');
  const [loading, setLoading] = useState(true);

  const uid = firebaseUser?.uid;
  const role = profile?.role;

  useEffect(() => {
    if (!uid || !role) return;
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const items: KpiItem[] = [];
        const alertList: { label: string; detail: string; target: ModuleKey }[] = [];
        const events: TimelinePoint[] = [];

        if (isHRRole(role)) {
          const [prosSnap, estsSnap, recsSnap, trnSnap, enrSnap, partSnap, ctrSnap] = await Promise.all([
            getDocs(query(collection(db, 'professionals'), limit(200))),
            getDocs(query(collection(db, 'establishments'), limit(200))),
            getDocs(query(collection(db, 'recruitments'), limit(200))),
            getDocs(query(collection(db, 'trainingPrograms'), limit(200))),
            getDocs(query(collection(db, 'trainingEnrollments'), limit(200))),
            getDocs(query(collection(db, 'partnerships'), limit(200))),
            getDocs(query(collection(db, 'contracts'), limit(200))),
          ]);

          const pros = prosSnap.docs.map((d) => d.data() as ProfessionalDoc);
          const recs = recsSnap.docs.map((d) => d.data() as RecruitmentDoc);
          const parts = partSnap.docs.map((d) => d.data() as PartnershipDoc);
          const ctrs = ctrSnap.docs.map((d) => d.data() as ContractDoc);

          const placedCount = pros.filter((p) => p.availability === 'placed').length;
          const awaitingCount = pros.filter((p) => p.availability === 'available').length;
          const activePartnerships = parts.filter((p) => p.status === 'active').length;

          items.push(
            { label: 'Professionnels inscrits', value: pros.length, target: 'professionals' },
            { label: 'Établissements partenaires', value: estsSnap.size, target: 'establishments' },
            { label: 'Demandes de recrutement', value: recs.length, target: 'recruitments' },
            { label: 'Professionnels placés', value: placedCount, target: 'placements' },
            { label: 'En attente de placement', value: awaitingCount, target: 'professionals' },
            { label: 'Formations organisées', value: trnSnap.size, target: 'trainings' },
            { label: 'Candidats en formation', value: enrSnap.size, target: 'trainings' },
            { label: 'Partenariats actifs', value: activePartnerships, target: 'partnerships' },
          );

          // Collect real timestamps for monthly/annual trend chart
          [...prosSnap.docs, ...recsSnap.docs, ...enrSnap.docs].forEach((d) => {
            events.push({ period: '', createdAt: d.data().createdAt });
          });

          // Expiring contracts within 30 days
          const now = Date.now();
          const in30Days = now + 30 * 24 * 60 * 60 * 1000;
          const expiring = ctrs.filter((c) => {
            if (c.status !== 'active' || !c.endDate) return false;
            const t = new Date(c.endDate).getTime();
            return !Number.isNaN(t) && t >= now && t <= in30Days;
          });
          if (expiring.length > 0) {
            alertList.push({
              label: `${expiring.length} contrat(s) arrivent à échéance`,
              detail: 'Échéance prévue dans les 30 prochains jours.',
              target: 'contracts',
            });
          }

          const pendingRecs = recs.filter((r) => r.status === 'open' || r.status === 'nouvelle_demande');
          if (pendingRecs.length > 0) {
            alertList.push({
              label: `${pendingRecs.length} demande(s) de recrutement en attente`,
              detail: 'À étudier et affecter dans le pipeline.',
              target: 'recruitments',
            });
          }

          if (isDirectionRole(role)) {
            const logsSnap = await getDocs(query(collection(db, 'auditLogs'), limit(12)));
            if (active) {
              setActivities(logsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLogDoc) })));
            }
          }
        }

        if (isFinanceRole(role) && !isHRRole(role)) {
          const [c15Snap, paySnap, txSnap] = await Promise.all([
            getDocs(query(collection(db, 'placementContributions'), limit(100))),
            getDocs(query(collection(db, 'payments'), limit(100))),
            getDocs(query(collection(db, 'financialTransactions'), limit(100))),
          ]);
          items.push(
            { label: 'Suivis contributions 15%', value: c15Snap.size, target: 'finance' },
            { label: 'Paiements enregistrés', value: paySnap.size, target: 'finance' },
            { label: 'Écritures comptables', value: txSnap.size, target: 'finance' },
          );
          [...paySnap.docs, ...txSnap.docs].forEach((d) => {
            events.push({ period: '', createdAt: d.data().createdAt });
          });
        }

        if (role === 'professionnel') {
          const [offers, apps, placements, docs, claims] = await Promise.all([
            getDocs(query(collection(db, 'jobOffers'), where('status', '==', 'published'), limit(100))),
            getDocs(query(collection(db, 'applications'), where('applicantId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'placements'), where('professionalId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'documents'), where('ownerId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'claims'), where('authorId', '==', uid), limit(100))),
          ]);
          items.push(
            { label: 'Offres ouvertes', value: offers.size, target: 'jobOffers' },
            { label: 'Mes candidatures', value: apps.size, target: 'applications' },
            { label: 'Mes placements', value: placements.size, target: 'placements' },
            { label: 'Mes documents', value: docs.size, target: 'documents' },
            { label: 'Réclamations', value: claims.size, target: 'claims' },
          );
          apps.docs.forEach((d) => events.push({ period: '', createdAt: d.data().createdAt }));
        }

        if (role === 'etablissement') {
          const [offers, recs, repls, apps, placements] = await Promise.all([
            getDocs(query(collection(db, 'jobOffers'), where('createdBy', '==', uid), limit(100))),
            getDocs(query(collection(db, 'recruitments'), where('requesterId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'replacementRequests'), where('requesterId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'applications'), where('establishmentOwnerId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'placements'), where('establishmentOwnerId', '==', uid), limit(100))),
          ]);
          items.push(
            { label: 'Mes offres', value: offers.size, target: 'jobOffers' },
            { label: 'Recrutements', value: recs.size, target: 'recruitments' },
            { label: 'Remplacements', value: repls.size, target: 'replacements' },
            { label: 'Candidatures reçues', value: apps.size, target: 'applications' },
            { label: 'Placements actifs', value: placements.size, target: 'placements' },
          );
          apps.docs.forEach((d) => events.push({ period: '', createdAt: d.data().createdAt }));
        }

        if (role === 'etudiant') {
          const [interns, trainings, docs, evals] = await Promise.all([
            getDocs(query(collection(db, 'internships'), where('studentId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'trainingPrograms'), where('status', '==', 'published'), limit(100))),
            getDocs(query(collection(db, 'documents'), where('ownerId', '==', uid), limit(100))),
            getDocs(query(collection(db, 'evaluations'), where('subjectId', '==', uid), limit(100))),
          ]);
          items.push(
            { label: 'Mes stages', value: interns.size, target: 'internships' },
            { label: 'Formations ouvertes', value: trainings.size, target: 'trainings' },
            { label: 'Mes documents', value: docs.size, target: 'documents' },
            { label: 'Évaluations', value: evals.size, target: 'evaluations' },
          );
          interns.docs.forEach((d) => events.push({ period: '', createdAt: d.data().createdAt }));
        }

        const notifSnap = await getDocs(
          query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(10))
        );
        const notifs = notifSnap.docs.map((d) => ({ id: d.id, ...(d.data() as NotificationDoc) }));
        const unreadCount = notifs.filter((n) => !n.read).length;
        if (unreadCount > 0) {
          alertList.push({
            label: `${unreadCount} notification(s) non lue(s)`,
            detail: 'Consultez la liste ci-dessous pour prendre connaissance des mises à jour.',
            target: 'overview',
          });
        }

        if (!active) return;
        setKpis(items);
        setAlerts(alertList);
        setTimelineEvents(events);
        setNotifications(notifs);
      } catch (error) {
        if (!active) return;
        handleFirestoreError(error, OperationType.LIST, 'overview');
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [uid, role]);

  const chartData = useMemo(() => {
    const counts = new Map<string, number>();
    timelineEvents.forEach((ev) => {
      const p = extractIsoPeriod(ev.createdAt, periodMode);
      if (p === 'N/A') return;
      counts.set(p, (counts.get(p) || 0) + 1);
    });
    const list = Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([periode, total]) => ({ periode, Activités: total }));
    if (list.length > 0) return list;
    return kpis.map((k) => ({ periode: k.label.split(' ').slice(0, 2).join(' '), Activités: k.value }));
  }, [kpis, periodMode, timelineEvents]);

  const markRead = async (n: NotificationDoc) => {
    if (!n.id || n.read) return;
    try {
      await updateDoc(doc(db, 'notifications', n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, read: true } : item)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${n.id}`);
    }
  };

  if (!profile) return null;

  return (
    <div>
      <SectionHeader
        title={`Tableau de bord — ${ROLE_LABELS[profile.role]}`}
        subtitle={`Bienvenue, ${profile.displayName}. Indicateurs réels synchronisés depuis Cloud Firestore.`}
      />

      {loading ? (
        <LoadingRows rows={4} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {kpis.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigate(item.target)}
                className="border border-slate-200 bg-white p-5 text-left transition-colors hover:border-[#2567E8]"
              >
                <p className="text-xs font-medium text-slate-500">{item.label}</p>
                <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900">
                  {item.value}
                </p>
              </button>
            ))}
          </div>

          {alerts.length > 0 && (
            <div className="border border-slate-200 bg-white p-5">
              <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-[#B42318]" />
                <span>Alertes importantes</span>
              </h3>
              <ul className="mt-3 divide-y divide-slate-100">
                {alerts.map((a) => (
                  <li key={a.label} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{a.label}</p>
                      <p className="text-xs text-slate-600">{a.detail}</p>
                    </div>
                    {a.target !== 'overview' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(a.target)}
                        className="text-xs font-semibold text-[#2567E8] hover:underline"
                      >
                        Consulter
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="border border-slate-200 bg-white p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Statistiques d&apos;activité
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {timelineEvents.length > 0
                      ? 'Évolution basée sur les enregistrements réels horodatés.'
                      : 'Volumes actuels par indicateur.'}
                  </p>
                </div>
                <div className="inline-flex border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPeriodMode('monthly')}
                    className={`px-3 py-1 text-xs font-medium ${
                      periodMode === 'monthly' ? 'bg-white text-[#2567E8] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Mensuelles
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodMode('annual')}
                    className={`px-3 py-1 text-xs font-medium ${
                      periodMode === 'annual' ? 'bg-white text-[#2567E8] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Annuelles
                  </button>
                </div>
              </div>
              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="periode"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      angle={-15}
                      textAnchor="end"
                      interval={0}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#CBD5E1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Activités" name="Volume" fill="#528EFF" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 bg-white p-6 lg:col-span-5">
              <h3 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900">
                <Bell className="h-4 w-4 text-[#088A26]" />
                <span>Notifications importantes</span>
              </h3>
              <div className="mt-4">
                {notifications.length === 0 ? (
                  <EmptyState
                    title="Aucune notification"
                    description="Les alertes de candidatures, placements, formations et messages apparaîtront ici."
                  />
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {notifications.map((n) => (
                      <li key={n.id} className="py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className={`text-sm font-medium ${n.read ? 'text-slate-600' : 'text-slate-900'}`}>
                              {n.title}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600">{n.body}</p>
                            <p className="mt-1 font-mono text-[11px] text-slate-400">
                              {formatTimestamp(n.createdAt)}
                            </p>
                          </div>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => void markRead(n)}
                              className="shrink-0 text-xs font-medium text-[#088A26] hover:underline"
                            >
                              Lu
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {activities.length > 0 && (
            <div className="border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Activités récentes (journal d&apos;audit)
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('auditLogs')}
                  className="text-xs font-semibold text-[#2567E8] hover:underline"
                >
                  Voir tout
                </button>
              </div>
              <ul className="mt-4 divide-y divide-slate-200 text-sm">
                {activities.slice(0, 6).map((log) => (
                  <li key={log.id} className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center">
                    <div>
                      <span className="font-medium text-slate-900">{log.summary}</span>
                      <span className="ml-2 text-xs text-slate-500">· {log.action}</span>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-400">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
