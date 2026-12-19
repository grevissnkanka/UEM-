import React, { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { ModuleKey } from '../lib/permissions';
import {
  LoadingRows,
  SectionHeader,
} from '../components/ui/DataPrimitives';
import type {
  ApplicationDoc,
  FollowUpDoc,
  InterviewDoc,
  JobOfferDoc,
  PlacementDoc,
  ProfessionalDoc,
  RecruitmentDoc,
  ReplacementDoc,
} from '../types/uem';

interface RecruitmentDashboardModuleProps {
  onNavigate: (moduleKey: ModuleKey) => void;
}

interface DashboardStats {
  totalPros: number;
  availablePros: number;
  lookingPros: number;
  applications: number;
  recruitments: number;
  publishedOffers: number;
  scheduledInterviews: number;
  selectedCandidates: number;
  completedPlacements: number;
  pendingPlacements: number;
  replacementsNeeded: number;
  overdueFollowUps: number;
}

export const RecruitmentDashboardModule: React.FC<RecruitmentDashboardModuleProps> = ({
  onNavigate,
}) => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [proSnap, appSnap, recSnap, offSnap, intSnap, plcSnap, rplSnap, fuSnap] =
        await Promise.all([
          getDocs(query(collection(db, 'professionals'), limit(500))),
          getDocs(query(collection(db, 'applications'), limit(500))),
          getDocs(query(collection(db, 'recruitments'), limit(500))),
          getDocs(query(collection(db, 'jobOffers'), limit(500))),
          getDocs(query(collection(db, 'interviews'), limit(500))),
          getDocs(query(collection(db, 'placements'), limit(500))),
          getDocs(query(collection(db, 'replacementRequests'), limit(500))),
          getDocs(query(collection(db, 'follow_ups'), limit(500))),
        ]);

      const pros = proSnap.docs.map((d) => d.data() as ProfessionalDoc);
      const apps = appSnap.docs.map((d) => d.data() as ApplicationDoc);
      const recs = recSnap.docs.map((d) => d.data() as RecruitmentDoc);
      const offers = offSnap.docs.map((d) => d.data() as JobOfferDoc);
      const interviews = intSnap.docs.map((d) => d.data() as InterviewDoc);
      const placements = plcSnap.docs.map((d) => d.data() as PlacementDoc);
      const replacements = rplSnap.docs.map((d) => d.data() as ReplacementDoc);
      const followUps = fuSnap.docs.map((d) => d.data() as FollowUpDoc);
      const today = new Date().toISOString().slice(0, 10);

      setStats({
        totalPros: pros.length,
        availablePros: pros.filter((p) => p.availability === 'available').length,
        lookingPros: pros.filter((p) => p.lookingForJob === true).length,
        applications: apps.length,
        recruitments: recs.length,
        publishedOffers: offers.filter((o) => o.status === 'published' && !o.archived).length,
        scheduledInterviews: interviews.filter(
          (i) => i.status === 'programme' || i.status === 'confirme'
        ).length,
        selectedCandidates: apps.filter((a) =>
          ['preselectionnee', 'selectionne', 'shortlisted', 'retenue', 'accepted'].includes(a.status)
        ).length,
        completedPlacements: placements.filter((p) =>
          ['placement_confirme', 'en_activite', 'active', 'termine', 'completed'].includes(p.status)
        ).length,
        pendingPlacements: placements.filter((p) =>
          ['en_preparation', 'en_attente_validation', 'attente_prise_service', 'planned'].includes(p.status)
        ).length,
        replacementsNeeded: replacements.filter(
          (r) => r.status !== 'remplace' && r.status !== 'cloture' && r.status !== 'closed'
        ).length,
        overdueFollowUps: followUps.filter(
          (f) => f.nextFollowUpDate && f.nextFollowUpDate < today && f.status !== 'realise'
        ).length,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'recruitmentDashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !stats) {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Tableau de bord du recrutement"
          subtitle="Chargement des indicateurs en temps réel depuis la base de données U.E.M."
        />
        <LoadingRows rows={6} />
      </div>
    );
  }

  const kpis: { label: string; value: number; target: ModuleKey; accent: string }[] = [
    { label: 'Professionnels inscrits', value: stats.totalPros, target: 'professionals', accent: 'text-slate-900' },
    { label: 'Professionnels disponibles', value: stats.availablePros, target: 'professionals', accent: 'text-[#088A26]' },
    { label: "En recherche d'emploi", value: stats.lookingPros, target: 'professionals', accent: 'text-[#2567E8]' },
    { label: 'Candidatures reçues', value: stats.applications, target: 'applications', accent: 'text-slate-900' },
    { label: 'Demandes de recrutement', value: stats.recruitments, target: 'recruitments', accent: 'text-[#2567E8]' },
    { label: 'Offres publiées', value: stats.publishedOffers, target: 'jobOffers', accent: 'text-[#088A26]' },
    { label: 'Entretiens programmés', value: stats.scheduledInterviews, target: 'interviews', accent: 'text-[#2567E8]' },
    { label: 'Professionnels sélectionnés', value: stats.selectedCandidates, target: 'applications', accent: 'text-[#088A26]' },
    { label: 'Placements réalisés', value: stats.completedPlacements, target: 'placements', accent: 'text-[#088A26]' },
    { label: 'Placements en attente', value: stats.pendingPlacements, target: 'placements', accent: 'text-[#2567E8]' },
    { label: 'Remplacements à effectuer', value: stats.replacementsNeeded, target: 'replacements', accent: 'text-[#B42318]' },
  ];

  const chartData = [
    { etape: 'Demandes', total: stats.recruitments },
    { etape: 'Offres', total: stats.publishedOffers },
    { etape: 'Candidatures', total: stats.applications },
    { etape: 'Entretiens', total: stats.scheduledInterviews },
    { etape: 'Sélectionnés', total: stats.selectedCandidates },
    { etape: 'Placés', total: stats.completedPlacements },
    { etape: 'Remplacements', total: stats.replacementsNeeded },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Tableau de bord du recrutement"
        subtitle="11 indicateurs actualisés automatiquement à partir des données réelles de Firestore."
      />

      {stats.overdueFollowUps > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('placements')}
          className="flex w-full items-center justify-between border border-[#B42318]/30 bg-[#FEF3F2] px-4 py-3 text-left text-xs font-medium text-[#B42318] hover:bg-[#fee4e2]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {stats.overdueFollowUps} suivi(s) post-placement en retard nécessitent une attention.
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onNavigate(k.target)}
            className="flex flex-col border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#2567E8]/50"
          >
            <span className="text-xs font-medium text-slate-500">{k.label}</span>
            <span className={`mt-2 font-mono text-2xl font-bold tabular-nums ${k.accent}`}>
              {k.value}
            </span>
          </button>
        ))}
      </div>

      <div className="border border-slate-200 bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Volume par étape du pipeline
            </h3>
            <p className="text-xs text-slate-500">
              Synthèse en direct des demandes, offres, candidatures, entretiens, placements et remplacements.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Ouvrir Sélection
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="border border-[#2567E8] px-3 py-1.5 text-xs font-medium text-[#2567E8] hover:bg-[#EDF4FF]"
            >
              Exporter rapport
            </button>
          </div>
        </div>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="etape" tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
              <Tooltip />
              <Bar dataKey="total" name="Nombre" fill="#2567E8" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
