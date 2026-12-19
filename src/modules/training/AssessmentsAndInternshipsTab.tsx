import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ClipboardList, Plus, Stethoscope } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { logAudit } from '../../lib/audit';
import { sendTrainingNotification } from '../../lib/notifications';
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
  type AssessmentType,
  type PracticalInternshipDoc,
  type TrainingAssessmentDoc,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingResultDoc,
} from '../../types/training';
import { TrainingStatusBadge } from './trainingHelpers';

interface AssessmentsAndInternshipsTabProps {
  programs: TrainingProgramV2Doc[];
  registrations: TrainingRegistrationDoc[];
  assessments: TrainingAssessmentDoc[];
  results: TrainingResultDoc[];
  internships: PracticalInternshipDoc[];
  isTrainer: boolean;
  onReload: () => Promise<void>;
}

const ASSESSMENT_TYPES: AssessmentType[] = [
  'theorique',
  'pratique',
  'exercice',
  'travail_individuel',
  'travail_groupe',
  'resultat_final',
];

export const AssessmentsAndInternshipsTab: React.FC<AssessmentsAndInternshipsTabProps> = ({
  programs,
  registrations,
  assessments,
  results,
  internships,
  isTrainer,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canAdmin = isTrainingAdminRole(profile?.role);
  const canGrade = canAdmin || isTrainer;
  const [subTab, setSubTab] = useState<'assessments' | 'internships'>('assessments');
  const [notice, setNotice] = useState<string | null>(null);

  // Assessment modal
  const [assOpen, setAssOpen] = useState(false);
  const [assForm, setAssForm] = useState({
    programId: '',
    title: '',
    assessmentType: 'theorique' as AssessmentType,
    maxScore: 20,
    assessmentDate: new Date().toISOString().slice(0, 10),
    instructions: '',
    published: false,
  });

  // Result modal
  const [resOpen, setResOpen] = useState(false);
  const [editingResult, setEditingResult] = useState<TrainingResultDoc | null>(null);
  const [resForm, setResForm] = useState({
    assessmentId: '',
    participantUserId: '',
    score: 0,
    appreciation: '',
    pedagogicallyValidated: false,
    outcome: 'en_attente' as NonNullable<TrainingResultDoc['outcome']>,
    published: false,
    lastModifiedReason: '',
  });

  // Internship modal
  const [intOpen, setIntOpen] = useState(false);
  const [editingInt, setEditingInt] = useState<PracticalInternshipDoc | null>(null);
  const [intForm, setIntForm] = useState({
    participantUserId: '',
    participantName: '',
    establishmentName: '',
    supervisorName: '',
    practiceDomain: '',
    objectives: '',
    startDate: '',
    endDate: '',
    schedule: '',
    acquiredSkills: '',
    evaluationSheet: '',
    supervisorObservations: '',
    finalReport: '',
    score: 0,
    status: 'planifie' as PracticalInternshipDoc['status'],
  });

  const saveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canGrade) return;
    const prog = programs.find((p) => p.id === assForm.programId);
    if (!prog?.id) return;
    try {
      await setDoc(doc(db, 'training_assessments', newDocId('tass')), {
        programId: prog.id,
        programTitle: prog.title.slice(0, 160),
        trainerUserId: prog.trainerUserId || firebaseUser.uid,
        title: assForm.title.trim().slice(0, 160),
        assessmentType: assForm.assessmentType,
        maxScore: Math.max(1, Math.min(100, Number(assForm.maxScore) || 20)),
        assessmentDate: assForm.assessmentDate.slice(0, 30),
        instructions: assForm.instructions.trim().slice(0, 1200),
        published: assForm.published,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAssOpen(false);
      setNotice('Évaluation créée.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'training_assessments');
    }
  };

  const saveResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canGrade) return;
    const assessment = assessments.find((a) => a.id === resForm.assessmentId);
    if (!assessment?.id) return;
    const reg = registrations.find(
      (r) => r.programId === assessment.programId && r.userId === resForm.participantUserId
    );
    if (!reg) return;

    // Strict rule: never auto-assign passing status without explicit human validation
    const validatedOutcome = canAdmin && resForm.pedagogicallyValidated ? resForm.outcome : 'en_attente';
    const finalValidated = canAdmin && resForm.pedagogicallyValidated;
    const clampedScore = Math.max(0, Math.min(assessment.maxScore, Number(resForm.score) || 0));

    try {
      if (editingResult?.id) {
        await updateDoc(doc(db, 'training_results', editingResult.id), {
          score: clampedScore,
          appreciation: resForm.appreciation.trim().slice(0, 800),
          pedagogicallyValidated: finalValidated,
          outcome: validatedOutcome,
          published: canAdmin ? resForm.published : editingResult.published,
          lastModifiedReason: resForm.lastModifiedReason.trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        });
        await logAudit({
          actorId: firebaseUser.uid,
          actorRole: profile.role,
          action: 'MODIFICATION_RESULTAT_FORMATION',
          targetCollection: 'training_results',
          targetId: editingResult.id,
          summary: `${reg.fullName} — ${assessment.title} : ${clampedScore}/${assessment.maxScore} (${resForm.lastModifiedReason || 'mise à jour'})`,
        });
        setNotice('Résultat mis à jour et tracé dans le journal d’audit.');
      } else {
        const id = newDocId('tres');
        await setDoc(doc(db, 'training_results', id), {
          assessmentId: assessment.id,
          assessmentTitle: assessment.title.slice(0, 160),
          programId: assessment.programId,
          programTitle: assessment.programTitle.slice(0, 160),
          participantUserId: reg.userId,
          participantName: reg.fullName.slice(0, 120),
          trainerUserId: assessment.trainerUserId || firebaseUser.uid,
          score: clampedScore,
          maxScore: assessment.maxScore,
          appreciation: resForm.appreciation.trim().slice(0, 800),
          pedagogicallyValidated: finalValidated,
          outcome: validatedOutcome,
          published: canAdmin ? resForm.published : false,
          gradedBy: firebaseUser.uid,
          gradedByName: profile.displayName.slice(0, 120),
          lastModifiedReason: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setNotice('Note enregistrée. Validation pédagogique humaine requise pour statuer sur la réussite.');
      }
      if (canAdmin && resForm.published) {
        void sendTrainingNotification({
          recipientId: reg.userId,
          senderId: firebaseUser.uid,
          programId: assessment.programId,
          eventType: 'publication_resultats',
          title: `Résultat publié : ${assessment.title}`,
          body: `Votre résultat pour « ${assessment.programTitle} » est désormais consultable dans votre espace participant.`,
        });
      }
      setResOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editingResult ? OperationType.UPDATE : OperationType.CREATE, 'training_results');
    }
  };

  const saveInternship = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canGrade) return;
    const payload = {
      participantUserId: (intForm.participantUserId.trim() || firebaseUser.uid).slice(0, 128),
      participantName: intForm.participantName.trim().slice(0, 120),
      establishmentName: intForm.establishmentName.trim().slice(0, 160),
      supervisorName: intForm.supervisorName.trim().slice(0, 120),
      trainerUserId: firebaseUser.uid,
      practiceDomain: intForm.practiceDomain.trim().slice(0, 120),
      objectives: intForm.objectives.trim().slice(0, 1000),
      startDate: intForm.startDate.slice(0, 30),
      endDate: intForm.endDate.slice(0, 30),
      schedule: intForm.schedule.trim().slice(0, 500),
      acquiredSkills: intForm.acquiredSkills.trim().slice(0, 1000),
      evaluationSheet: intForm.evaluationSheet.trim().slice(0, 1200),
      supervisorObservations: intForm.supervisorObservations.trim().slice(0, 1200),
      finalReport: intForm.finalReport.trim().slice(0, 1500),
      score: Math.max(0, Math.min(20, Number(intForm.score) || 0)),
      status: intForm.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingInt?.id) {
        await updateDoc(doc(db, 'practical_internships', editingInt.id), payload);
        setNotice(`Stage ${editingInt.code} mis à jour.`);
      } else {
        const id = newDocId('pstg');
        const code = generateTrainingCode('STG');
        await setDoc(doc(db, 'practical_internships', id), {
          code,
          ...payload,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        setNotice(`Stage pratique ${code} enregistré.`);
      }
      setIntOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editingInt ? OperationType.UPDATE : OperationType.CREATE, 'practical_internships');
    }
  };

  const selectedAssessment = assessments.find((a) => a.id === resForm.assessmentId);
  const eligibleRegs = registrations.filter(
    (r) => r.programId === selectedAssessment?.programId && r.status !== 'refuse' && r.status !== 'desistement'
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('assessments')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold ${
              subTab === 'assessments' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Évaluations &amp; Résultats ({results.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('internships')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold ${
              subTab === 'internships' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            <Stethoscope className="h-3.5 w-3.5" />
            <span>Stages pratiques ({internships.length})</span>
          </button>
        </div>

        {canGrade && subTab === 'assessments' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setAssForm({
                  programId: programs[0]?.id || '',
                  title: '',
                  assessmentType: 'theorique',
                  maxScore: 20,
                  assessmentDate: new Date().toISOString().slice(0, 10),
                  instructions: '',
                  published: false,
                });
                setAssOpen(true);
              }}
              className={secondaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              <span>Nouvelle évaluation</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingResult(null);
                setResForm({
                  assessmentId: assessments[0]?.id || '',
                  participantUserId: '',
                  score: 0,
                  appreciation: '',
                  pedagogicallyValidated: false,
                  outcome: 'en_attente',
                  published: false,
                  lastModifiedReason: '',
                });
                setResOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Plus className="h-4 w-4" />
              <span>Saisir une note</span>
            </button>
          </div>
        )}

        {canGrade && subTab === 'internships' && (
          <button
            type="button"
            onClick={() => {
              setEditingInt(null);
              setIntForm({
                participantUserId: '',
                participantName: '',
                establishmentName: '',
                supervisorName: '',
                practiceDomain: '',
                objectives: '',
                startDate: '',
                endDate: '',
                schedule: '',
                acquiredSkills: '',
                evaluationSheet: '',
                supervisorObservations: '',
                finalReport: '',
                score: 0,
                status: 'planifie',
              });
              setIntOpen(true);
            }}
            className={greenBtnClass}
          >
            <Plus className="h-4 w-4" />
            <span>Nouveau stage pratique</span>
          </button>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'assessments' ? (
        <div className="space-y-4">
          {assessments.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {assessments.map((a) => (
                <div key={a.id} className="border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold text-[#2567E8]">
                    {TRAINING_STATUS_LABELS[a.assessmentType]} · {a.programTitle}
                  </p>
                  <h4 className="mt-1 font-display text-sm font-semibold text-slate-900">{a.title}</h4>
                  <p className="mt-1 font-mono text-xs text-slate-500">
                    {a.assessmentDate} · Barème /{a.maxScore}
                  </p>
                </div>
              ))}
            </div>
          )}

          {results.length === 0 ? (
            <EmptyState
              title="Aucun résultat enregistré"
              description="Créez une évaluation puis saisissez les notes. Toute réussite nécessite une validation pédagogique humaine."
            />
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Participant</th>
                    <th className="px-4 py-3">Évaluation / Formation</th>
                    <th className="px-4 py-3">Note</th>
                    <th className="px-4 py-3">Décision pédagogique</th>
                    <th className="px-4 py-3">Publication</th>
                    {canGrade && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.participantName}</td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-800">{r.assessmentTitle}</p>
                        <p className="text-slate-500">{r.programTitle}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold tabular-nums text-slate-900">
                        {r.score} / {r.maxScore}
                      </td>
                      <td className="px-4 py-3">
                        <TrainingStatusBadge status={r.outcome || 'en_attente'} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {r.published ? 'Publié' : 'Interne'}
                      </td>
                      {canGrade && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingResult(r);
                              setResForm({
                                assessmentId: r.assessmentId,
                                participantUserId: r.participantUserId,
                                score: r.score,
                                appreciation: r.appreciation || '',
                                pedagogicallyValidated: r.pedagogicallyValidated,
                                outcome: r.outcome || 'en_attente',
                                published: r.published,
                                lastModifiedReason: '',
                              });
                              setResOpen(true);
                            }}
                            className="border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Modifier / Valider
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : internships.length === 0 ? (
        <EmptyState
          title="Aucun stage pratique enregistré"
          description="Planifiez et évaluez les stages encadrés dans les établissements partenaires autorisés."
        />
      ) : (
        <div className="overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Code / Participant</th>
                <th className="px-4 py-3">Structure d&apos;accueil</th>
                <th className="px-4 py-3">Domaine &amp; Période</th>
                <th className="px-4 py-3">Note / 20</th>
                <th className="px-4 py-3">Statut</th>
                {canGrade && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {internships.map((st) => (
                <tr key={st.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-slate-500">{st.code}</p>
                    <p className="font-medium text-slate-900">{st.participantName}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p className="font-medium">{st.establishmentName}</p>
                    <p className="text-slate-500">Superviseur : {st.supervisorName}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p>{st.practiceDomain}</p>
                    <p className="font-mono">{st.startDate}{st.endDate ? ` → ${st.endDate}` : ''}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">
                    {st.score ? `${st.score}/20` : '—'}
                  </td>
                  <td className="px-4 py-3"><TrainingStatusBadge status={st.status} /></td>
                  {canGrade && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingInt(st);
                          setIntForm({
                            participantUserId: st.participantUserId,
                            participantName: st.participantName,
                            establishmentName: st.establishmentName,
                            supervisorName: st.supervisorName,
                            practiceDomain: st.practiceDomain,
                            objectives: st.objectives || '',
                            startDate: st.startDate,
                            endDate: st.endDate || '',
                            schedule: st.schedule || '',
                            acquiredSkills: st.acquiredSkills || '',
                            evaluationSheet: st.evaluationSheet || '',
                            supervisorObservations: st.supervisorObservations || '',
                            finalReport: st.finalReport || '',
                            score: st.score ?? 0,
                            status: st.status,
                          });
                          setIntOpen(true);
                        }}
                        className="border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Évaluer / Suivre
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Assessment modal */}
      <ModalDialog open={assOpen} title="Nouvelle évaluation pédagogique" onClose={() => setAssOpen(false)}>
        <form onSubmit={saveAssessment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Programme" required>
              <select required value={assForm.programId} onChange={(e) => setAssForm({ ...assForm, programId: e.target.value })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
            <Field label="Type d'évaluation" required>
              <select value={assForm.assessmentType} onChange={(e) => setAssForm({ ...assForm, assessmentType: e.target.value as AssessmentType })} className={inputClass}>
                {ASSESSMENT_TYPES.map((t) => (
                  <option key={t} value={t}>{TRAINING_STATUS_LABELS[t]}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Intitulé" required>
            <input required value={assForm.title} onChange={(e) => setAssForm({ ...assForm, title: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" required>
              <input type="date" required value={assForm.assessmentDate} onChange={(e) => setAssForm({ ...assForm, assessmentDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Note maximale" required>
              <input type="number" min={1} max={100} value={assForm.maxScore} onChange={(e) => setAssForm({ ...assForm, maxScore: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <Field label="Consignes">
            <textarea rows={2} value={assForm.instructions} onChange={(e) => setAssForm({ ...assForm, instructions: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setAssOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Créer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Result modal */}
      <ModalDialog open={resOpen} title={editingResult ? 'Modifier / Valider un résultat' : 'Saisir une note'} onClose={() => setResOpen(false)}>
        <form onSubmit={saveResult} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Évaluation" required>
              <select required disabled={Boolean(editingResult)} value={resForm.assessmentId} onChange={(e) => setResForm({ ...resForm, assessmentId: e.target.value, participantUserId: '' })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {assessments.map((a) => (
                  <option key={a.id} value={a.id}>{a.title} ({a.programTitle})</option>
                ))}
              </select>
            </Field>
            <Field label="Participant" required>
              <select required disabled={Boolean(editingResult)} value={resForm.participantUserId} onChange={(e) => setResForm({ ...resForm, participantUserId: e.target.value })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {eligibleRegs.map((r) => (
                  <option key={r.id} value={r.userId}>{r.fullName}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={`Note obtenue (sur ${selectedAssessment?.maxScore || 20})`} required>
            <input type="number" step="0.5" min={0} max={selectedAssessment?.maxScore || 20} required value={resForm.score} onChange={(e) => setResForm({ ...resForm, score: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Field label="Appréciation pédagogique">
            <textarea rows={2} value={resForm.appreciation} onChange={(e) => setResForm({ ...resForm, appreciation: e.target.value })} className={inputClass} />
          </Field>
          {canAdmin && (
            <div className="space-y-3 border border-slate-200 bg-slate-50 p-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800">
                <input type="checkbox" checked={resForm.pedagogicallyValidated} onChange={(e) => setResForm({ ...resForm, pedagogicallyValidated: e.target.checked })} className="h-4 w-4 accent-[#088A26]" />
                <span>Validation pédagogique humaine confirmée (obligatoire pour statuer sur la réussite)</span>
              </label>
              {resForm.pedagogicallyValidated && (
                <Field label="Décision finale">
                  <select value={resForm.outcome} onChange={(e) => setResForm({ ...resForm, outcome: e.target.value as NonNullable<TrainingResultDoc['outcome']> })} className={inputClass}>
                    <option value="en_attente">En attente</option>
                    <option value="reussi">Réussi (validé)</option>
                    <option value="ajourne">Ajourné</option>
                    <option value="a_rattraper">À rattraper</option>
                  </select>
                </Field>
              )}
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={resForm.published} onChange={(e) => setResForm({ ...resForm, published: e.target.checked })} className="h-4 w-4 accent-[#2567E8]" />
                <span>Publier ce résultat dans l&apos;espace personnel du participant</span>
              </label>
            </div>
          )}
          {editingResult && (
            <Field label="Motif de la modification (journal d'audit)" required>
              <input required value={resForm.lastModifiedReason} onChange={(e) => setResForm({ ...resForm, lastModifiedReason: e.target.value })} className={inputClass} />
            </Field>
          )}
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setResOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Internship modal */}
      <ModalDialog open={intOpen} title={editingInt ? `Stage pratique (${editingInt.code})` : 'Nouveau stage pratique'} onClose={() => setIntOpen(false)}>
        <form onSubmit={saveInternship} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom du participant" required>
              <input required value={intForm.participantName} onChange={(e) => setIntForm({ ...intForm, participantName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="UID participant (optionnel)">
              <input value={intForm.participantUserId} onChange={(e) => setIntForm({ ...intForm, participantUserId: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Établissement d'accueil autorisé" required>
              <input required value={intForm.establishmentName} onChange={(e) => setIntForm({ ...intForm, establishmentName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Responsable de stage" required>
              <input required value={intForm.supervisorName} onChange={(e) => setIntForm({ ...intForm, supervisorName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Domaine de pratique" required>
              <input required value={intForm.practiceDomain} onChange={(e) => setIntForm({ ...intForm, practiceDomain: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={intForm.status} onChange={(e) => setIntForm({ ...intForm, status: e.target.value as PracticalInternshipDoc['status'] })} className={inputClass}>
                <option value="demande">Demandé</option>
                <option value="planifie">Planifié</option>
                <option value="en_cours">En cours</option>
                <option value="evalue">Évalué</option>
                <option value="termine">Terminé</option>
                <option value="annule">Annulé</option>
              </select>
            </Field>
            <Field label="Début" required>
              <input type="date" required value={intForm.startDate} onChange={(e) => setIntForm({ ...intForm, startDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Fin">
              <input type="date" value={intForm.endDate} onChange={(e) => setIntForm({ ...intForm, endDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Objectifs du stage">
            <textarea rows={2} value={intForm.objectives} onChange={(e) => setIntForm({ ...intForm, objectives: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Compétences acquises">
            <textarea rows={2} value={intForm.acquiredSkills} onChange={(e) => setIntForm({ ...intForm, acquiredSkills: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Note de stage / 20">
              <input type="number" step="0.5" min={0} max={20} value={intForm.score} onChange={(e) => setIntForm({ ...intForm, score: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Planning">
              <input value={intForm.schedule} onChange={(e) => setIntForm({ ...intForm, schedule: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Observations du superviseur">
            <textarea rows={2} value={intForm.supervisorObservations} onChange={(e) => setIntForm({ ...intForm, supervisorObservations: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Rapport final">
            <textarea rows={2} value={intForm.finalReport} onChange={(e) => setIntForm({ ...intForm, finalReport: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setIntOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
