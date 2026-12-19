import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { EmptyState } from '../../components/ui/DataPrimitives';
import type {
  PracticalInternshipDoc,
  TrainerDoc,
  TrainingCertificateDoc,
  TrainingProgramV2Doc,
  TrainingRegistrationDoc,
} from '../../types/training';

interface TrainingDashboardTabProps {
  programs: TrainingProgramV2Doc[];
  trainers: TrainerDoc[];
  registrations: TrainingRegistrationDoc[];
  internships: PracticalInternshipDoc[];
  certificates: TrainingCertificateDoc[];
  onNavigateTab: (tab: string) => void;
}

export const TrainingDashboardTab: React.FC<TrainingDashboardTabProps> = ({
  programs,
  trainers,
  registrations,
  internships,
  certificates,
  onNavigateTab,
}) => {
  const totalPrograms = programs.length;
  const scheduledPrograms = programs.filter((p) => p.status === 'programme' || p.status === 'publie').length;
  const inProgressPrograms = programs.filter((p) => p.status === 'en_cours').length;
  const completedPrograms = programs.filter((p) => p.status === 'termine' || p.status === 'cloture').length;
  const pendingValidation = programs.filter((p) => p.status === 'en_attente_validation').length;
  const activeTrainers = trainers.filter((t) => t.status === 'actif').length;
  const registeredPros = registrations.filter((r) => r.status !== 'desistement' && r.status !== 'refuse').length;
  const activeInterns = internships.filter((i) => i.status === 'en_cours' || i.status === 'planifie').length;
  const completedParticipants = registrations.filter((r) => {
    const prog = programs.find((p) => p.id === r.programId);
    return (
      r.status === 'inscrit_definitivement' &&
      prog &&
      (prog.status === 'termine' || prog.status === 'cloture')
    );
  }).length;
  const validCertificates = certificates.filter((c) => c.status === 'valide').length;
  const pendingRegistrations = registrations.filter(
    (r) => r.status === 'nouvelle_inscription' || r.status === 'en_attente_validation'
  ).length;

  const kpis = [
    { label: 'Total des formations', value: totalPrograms, color: 'text-slate-900', tab: 'programs' },
    { label: 'Formations programmées', value: scheduledPrograms, color: 'text-[#2567E8]', tab: 'programs' },
    { label: 'Formations en cours', value: inProgressPrograms, color: 'text-[#088A26]', tab: 'programs' },
    { label: 'Formations terminées', value: completedPrograms, color: 'text-slate-700', tab: 'programs' },
    { label: 'En attente de validation', value: pendingValidation, color: pendingValidation > 0 ? 'text-[#B42318]' : 'text-slate-700', tab: 'programs' },
    { label: 'Formateurs actifs', value: activeTrainers, color: 'text-[#2567E8]', tab: 'trainers' },
    { label: 'Professionnels inscrits', value: registeredPros, color: 'text-[#088A26]', tab: 'registrations' },
    { label: 'Stagiaires actifs', value: activeInterns, color: 'text-[#2567E8]', tab: 'assessments' },
    { label: 'Parcours terminés', value: completedParticipants, color: 'text-[#088A26]', tab: 'registrations' },
    { label: 'Attestations délivrées', value: validCertificates, color: 'text-[#088A26]', tab: 'certificates' },
  ];

  const chartData = [
    { label: 'Programmées', valeur: scheduledPrograms },
    { label: 'En cours', valeur: inProgressPrograms },
    { label: 'Terminées', valeur: completedPrograms },
    { label: 'En attente', valeur: pendingValidation },
    { label: 'Inscrits', valeur: registeredPros },
    { label: 'Stagiaires', valeur: activeInterns },
    { label: 'Attestations', valeur: validCertificates },
  ];

  const domainCounts = Object.entries(
    programs.reduce<Record<string, number>>((acc, p) => {
      const k = p.domainName || 'Autre';
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {})
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  return (
    <div className="space-y-6">
      {(pendingValidation > 0 || pendingRegistrations > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2567E8]/30 bg-[#EDF4FF] px-4 py-3 text-sm text-[#1A4EC2]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              <strong>{pendingValidation}</strong> programme(s) et <strong>{pendingRegistrations}</strong> inscription(s) en attente de validation pédagogique.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab(pendingRegistrations > 0 ? 'registrations' : 'programs')}
            className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
          >
            <span>Traiter maintenant</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onNavigateTab(k.tab)}
            className="border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#2567E8]/50 hover:bg-slate-50/70"
          >
            <p className="text-xs text-slate-500">{k.label}</p>
            <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${k.color}`}>{k.value}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="border border-slate-200 bg-white p-5 lg:col-span-2">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Synthèse dynamique des activités de formation
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Données temps réel issues des collections Firestore U.E.M.
          </p>
          {totalPrograms === 0 && registeredPros === 0 ? (
            <div className="mt-6">
              <EmptyState
                title="Aucune donnée de formation pour le moment"
                description="Créez un premier programme de formation pour visualiser les indicateurs et graphiques."
              />
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="valeur" fill="#2567E8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="border border-slate-200 bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Domaines les plus actifs
          </h3>
          {domainCounts.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">Aucun programme enregistré.</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 text-sm">
              {domainCounts.map(([domain, count]) => (
                <li key={domain} className="flex items-center justify-between gap-2 py-2.5">
                  <span className="truncate text-slate-700">{domain}</span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#088A26]">
                    {count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
