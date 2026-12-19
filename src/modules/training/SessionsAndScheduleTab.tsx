import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Calendar, Clock, Pencil, Plus, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { sendTrainingNotification } from '../../lib/notifications';
import { useAuth } from '../../contexts/AuthContext';
import {
  EmptyState,
  Field,
  inputClass,
  ModalDialog,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/DataPrimitives';
import {
  generateTrainingCode,
  isTrainingAdminRole,
  TRAINING_STATUS_LABELS,
  type TrainerDoc,
  type TrainingProgramV2Doc,
  type TrainingRegistrationDoc,
  type TrainingScheduleDoc,
  type TrainingScheduleEventType,
  type TrainingSessionDoc,
  type TrainingSessionMode,
  type TrainingSessionStatus,
} from '../../types/training';
import { TrainingStatusBadge } from './trainingHelpers';

interface SessionsAndScheduleTabProps {
  programs: TrainingProgramV2Doc[];
  trainers: TrainerDoc[];
  registrations: TrainingRegistrationDoc[];
  sessions: TrainingSessionDoc[];
  schedule: TrainingScheduleDoc[];
  isTrainer: boolean;
  onReload: () => Promise<void>;
}

const EVENT_TYPES: TrainingScheduleEventType[] = [
  'formation',
  'cours',
  'seance_pratique',
  'evaluation',
  'examen',
  'reunion_pedagogique',
  'remise_attestation',
];

export const SessionsAndScheduleTab: React.FC<SessionsAndScheduleTabProps> = ({
  programs,
  trainers,
  registrations,
  sessions,
  schedule,
  isTrainer,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isTrainingAdminRole(profile?.role) || isTrainer;
  const [subTab, setSubTab] = useState<'sessions' | 'calendar'>('sessions');
  const [notice, setNotice] = useState<string | null>(null);

  // Sessions modal
  const [sessionOpen, setSessionOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<TrainingSessionDoc | null>(null);
  const [sessionForm, setSessionForm] = useState({
    programId: '',
    trainerId: '',
    startDate: '',
    endDate: '',
    scheduleHours: '09h00 - 15h00',
    participantCount: 25,
    roomOrLocation: '',
    address: 'Kinshasa',
    mode: 'presentiel' as TrainingSessionMode,
    coursePlan: '',
    rescheduleNote: '',
    status: 'planifiee' as TrainingSessionStatus,
  });

  // Calendar event modal
  const [eventOpen, setEventOpen] = useState(false);
  const [eventForm, setEventForm] = useState({
    programId: '',
    title: '',
    eventType: 'cours' as TrainingScheduleEventType,
    startDateTime: '',
    endDateTime: '',
    locationOrLink: '',
    notes: '',
  });

  const sortedSchedule = useMemo(
    () => [...schedule].sort((a, b) => (a.startDateTime || '').localeCompare(b.startDateTime || '')),
    [schedule]
  );

  const openCreateSession = () => {
    setEditingSession(null);
    setSessionForm({
      programId: programs[0]?.id || '',
      trainerId: '',
      startDate: '',
      endDate: '',
      scheduleHours: '09h00 - 15h00',
      participantCount: 25,
      roomOrLocation: '',
      address: 'Kinshasa',
      mode: 'presentiel',
      coursePlan: '',
      rescheduleNote: '',
      status: 'planifiee',
    });
    setSessionOpen(true);
  };

  const openEditSession = (s: TrainingSessionDoc) => {
    setEditingSession(s);
    setSessionForm({
      programId: s.programId,
      trainerId: s.trainerId || '',
      startDate: s.startDate,
      endDate: s.endDate || '',
      scheduleHours: s.scheduleHours || '',
      participantCount: s.participantCount ?? 25,
      roomOrLocation: s.roomOrLocation || '',
      address: s.address || '',
      mode: s.mode,
      coursePlan: s.coursePlan || '',
      rescheduleNote: s.rescheduleNote || '',
      status: s.status,
    });
    setSessionOpen(true);
  };

  const saveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canManage) return;
    const prog = programs.find((p) => p.id === sessionForm.programId);
    if (!prog?.id) return;
    const trainer = trainers.find((t) => t.id === sessionForm.trainerId);
    const payload = {
      programId: prog.id,
      programTitle: prog.title.slice(0, 160),
      trainerId: trainer?.id || prog.trainerId || '',
      trainerUserId: trainer?.userId || prog.trainerUserId || '',
      trainerName: trainer?.fullName || prog.trainerName || '',
      startDate: sessionForm.startDate.slice(0, 30),
      endDate: sessionForm.endDate.slice(0, 30),
      scheduleHours: sessionForm.scheduleHours.trim().slice(0, 100),
      participantCount: Math.max(0, Number(sessionForm.participantCount) || 0),
      roomOrLocation: sessionForm.roomOrLocation.trim().slice(0, 160),
      address: sessionForm.address.trim().slice(0, 200),
      mode: sessionForm.mode,
      coursePlan: sessionForm.coursePlan.trim().slice(0, 2000),
      rescheduleNote: sessionForm.rescheduleNote.trim().slice(0, 500),
      status: sessionForm.status,
      updatedAt: serverTimestamp(),
    };
    try {
      if (editingSession?.id) {
        await updateDoc(doc(db, 'training_sessions', editingSession.id), payload);
        if (payload.status === 'reportee' || sessionForm.rescheduleNote) {
          const enrolled = registrations.filter(
            (r) => r.programId === prog.id && r.status !== 'refuse' && r.status !== 'desistement'
          );
          for (const r of enrolled) {
            void sendTrainingNotification({
              recipientId: r.userId,
              senderId: firebaseUser.uid,
              programId: prog.id,
              eventType: 'modification_calendrier',
              title: `Session modifiée : ${prog.title}`,
              body: `Nouvelle date : ${payload.startDate} (${payload.scheduleHours}). ${payload.rescheduleNote}`,
            });
          }
        }
        setNotice(`Session ${editingSession.code} mise à jour.`);
      } else {
        const id = newDocId('tses');
        const code = generateTrainingCode('SES');
        await setDoc(doc(db, 'training_sessions', id), {
          code,
          ...payload,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        // Auto-add to calendar
        await setDoc(doc(db, 'training_schedule', newDocId('tsch')), {
          programId: prog.id,
          programTitle: prog.title.slice(0, 160),
          sessionId: id,
          trainerUserId: payload.trainerUserId,
          title: `Session : ${prog.title}`.slice(0, 160),
          eventType: 'formation',
          startDateTime: `${payload.startDate}T09:00`,
          endDateTime: payload.endDate ? `${payload.endDate}T16:00` : '',
          locationOrLink: payload.roomOrLocation || payload.address,
          notes: payload.scheduleHours,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setNotice(`Session ${code} créée et ajoutée au calendrier.`);
      }
      setSessionOpen(false);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, editingSession ? OperationType.UPDATE : OperationType.CREATE, 'training_sessions');
    }
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canManage) return;
    const prog = programs.find((p) => p.id === eventForm.programId);
    try {
      await setDoc(doc(db, 'training_schedule', newDocId('tsch')), {
        programId: prog?.id || '',
        programTitle: prog?.title || '',
        sessionId: '',
        trainerUserId: prog?.trainerUserId || '',
        title: eventForm.title.trim().slice(0, 160),
        eventType: eventForm.eventType,
        startDateTime: eventForm.startDateTime.slice(0, 40),
        endDateTime: eventForm.endDateTime.slice(0, 40),
        locationOrLink: eventForm.locationOrLink.trim().slice(0, 200),
        notes: eventForm.notes.trim().slice(0, 800),
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (prog?.id) {
        const enrolled = registrations.filter(
          (r) => r.programId === prog.id && r.status !== 'refuse' && r.status !== 'desistement'
        );
        for (const r of enrolled) {
          void sendTrainingNotification({
            recipientId: r.userId,
            senderId: firebaseUser.uid,
            programId: prog.id,
            eventType: 'rappel_seance',
            title: `Nouvel événement : ${eventForm.title}`,
            body: `Date : ${eventForm.startDateTime.replace('T', ' ')} · ${eventForm.locationOrLink || 'À confirmer'}.`,
          });
        }
      }
      setEventOpen(false);
      setNotice('Événement ajouté à l’emploi du temps.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'training_schedule');
    }
  };

  const deleteEvent = async (id?: string) => {
    if (!id || !canManage) return;
    try {
      await deleteDoc(doc(db, 'training_schedule', id));
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `training_schedule/${id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('sessions')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold ${
              subTab === 'sessions' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Sessions ({sessions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('calendar')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold ${
              subTab === 'calendar' ? 'bg-[#2567E8] text-white' : 'text-slate-600'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Calendrier &amp; Emploi du temps ({sortedSchedule.length})</span>
          </button>
        </div>

        {canManage && subTab === 'sessions' && (
          <button type="button" onClick={openCreateSession} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            <span>Nouvelle session</span>
          </button>
        )}
        {canManage && subTab === 'calendar' && (
          <button
            type="button"
            onClick={() => {
              setEventForm({
                programId: programs[0]?.id || '',
                title: '',
                eventType: 'cours',
                startDateTime: '',
                endDateTime: '',
                locationOrLink: '',
                notes: '',
              });
              setEventOpen(true);
            }}
            className={primaryBtnClass}
          >
            <Plus className="h-4 w-4" />
            <span>Planifier une séance</span>
          </button>
        )}
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'sessions' ? (
        sessions.length === 0 ? (
          <EmptyState
            title="Aucune session planifiée"
            description="Créez des sessions en présentiel, en ligne ou hybrides pour vos programmes."
          />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code / Formation</th>
                  <th className="px-4 py-3">Formateur</th>
                  <th className="px-4 py-3">Dates &amp; Horaires</th>
                  <th className="px-4 py-3">Mode / Lieu</th>
                  <th className="px-4 py-3">Statut</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono text-[11px] text-slate-500">{s.code}</p>
                      <p className="font-medium text-slate-900">{s.programTitle}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{s.trainerName || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-mono">{s.startDate}{s.endDate ? ` → ${s.endDate}` : ''}</p>
                      <p className="text-slate-500">{s.scheduleHours || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p className="font-medium">{TRAINING_STATUS_LABELS[s.mode] || s.mode}</p>
                      <p>{s.roomOrLocation || s.address || '—'}</p>
                    </td>
                    <td className="px-4 py-3"><TrainingStatusBadge status={s.status} /></td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => openEditSession(s)} className="inline-flex items-center gap-1 border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                          <Pencil className="h-3 w-3" />
                          <span>Modifier / Reporter</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : sortedSchedule.length === 0 ? (
        <EmptyState
          title="Calendrier pédagogique vide"
          description="Planifiez des cours, séances pratiques, évaluations, examens ou remises d'attestations."
        />
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 bg-white">
          {sortedSchedule.map((ev) => (
            <div key={ev.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <p className="text-xs font-semibold text-[#2567E8]">
                  {TRAINING_STATUS_LABELS[ev.eventType] || ev.eventType}
                  {ev.programTitle ? ` · ${ev.programTitle}` : ''}
                </p>
                <h4 className="mt-0.5 font-display text-sm font-semibold text-slate-900">{ev.title}</h4>
                <p className="mt-1 font-mono text-xs text-slate-600">
                  {ev.startDateTime.replace('T', ' ')}
                  {ev.endDateTime ? ` → ${ev.endDateTime.replace('T', ' ')}` : ''}
                  {ev.locationOrLink ? ` · ${ev.locationOrLink}` : ''}
                </p>
                {ev.notes && <p className="mt-1 text-xs text-slate-500">{ev.notes}</p>}
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={() => void deleteEvent(ev.id)}
                  aria-label="Supprimer l'événement"
                  className="p-1.5 text-slate-400 hover:text-[#B42318]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <ModalDialog open={sessionOpen} title={editingSession ? `Modifier session (${editingSession.code})` : 'Nouvelle session de formation'} onClose={() => setSessionOpen(false)}>
        <form onSubmit={saveSession} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Programme" required>
              <select required value={sessionForm.programId} onChange={(e) => setSessionForm({ ...sessionForm, programId: e.target.value })} className={inputClass}>
                <option value="">— Sélectionner —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.title} ({p.code})</option>
                ))}
              </select>
            </Field>
            <Field label="Formateur responsable">
              <select value={sessionForm.trainerId} onChange={(e) => setSessionForm({ ...sessionForm, trainerId: e.target.value })} className={inputClass}>
                <option value="">— Selon programme —</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>{t.fullName}</option>
                ))}
              </select>
            </Field>
            <Field label="Date de début" required>
              <input type="date" required value={sessionForm.startDate} onChange={(e) => setSessionForm({ ...sessionForm, startDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date de fin">
              <input type="date" value={sessionForm.endDate} onChange={(e) => setSessionForm({ ...sessionForm, endDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Horaires">
              <input value={sessionForm.scheduleHours} onChange={(e) => setSessionForm({ ...sessionForm, scheduleHours: e.target.value })} placeholder="09h00 - 15h00" className={inputClass} />
            </Field>
            <Field label="Mode de formation">
              <select value={sessionForm.mode} onChange={(e) => setSessionForm({ ...sessionForm, mode: e.target.value as TrainingSessionMode })} className={inputClass}>
                <option value="presentiel">Présentiel</option>
                <option value="en_ligne">En ligne</option>
                <option value="hybride">Hybride</option>
              </select>
            </Field>
            <Field label="Salle ou lieu">
              <input value={sessionForm.roomOrLocation} onChange={(e) => setSessionForm({ ...sessionForm, roomOrLocation: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Adresse">
              <input value={sessionForm.address} onChange={(e) => setSessionForm({ ...sessionForm, address: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Capacité participants">
              <input type="number" min={1} value={sessionForm.participantCount} onChange={(e) => setSessionForm({ ...sessionForm, participantCount: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={sessionForm.status} onChange={(e) => setSessionForm({ ...sessionForm, status: e.target.value as TrainingSessionStatus })} className={inputClass}>
                <option value="planifiee">Planifiée</option>
                <option value="confirmee">Confirmée</option>
                <option value="en_cours">En cours</option>
                <option value="reportee">Reportée</option>
                <option value="terminee">Terminée</option>
                <option value="annulee">Annulée</option>
              </select>
            </Field>
          </div>
          <Field label="Planning des cours">
            <textarea rows={2} value={sessionForm.coursePlan} onChange={(e) => setSessionForm({ ...sessionForm, coursePlan: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Note de report / notification participants">
            <input value={sessionForm.rescheduleNote} onChange={(e) => setSessionForm({ ...sessionForm, rescheduleNote: e.target.value })} placeholder="Motif en cas de modification d'horaire..." className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setSessionOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={eventOpen} title="Ajouter un événement au calendrier" onClose={() => setEventOpen(false)}>
        <form onSubmit={saveEvent} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type d'événement" required>
              <select value={eventForm.eventType} onChange={(e) => setEventForm({ ...eventForm, eventType: e.target.value as TrainingScheduleEventType })} className={inputClass}>
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>{TRAINING_STATUS_LABELS[t]}</option>
                ))}
              </select>
            </Field>
            <Field label="Programme associé">
              <select value={eventForm.programId} onChange={(e) => setEventForm({ ...eventForm, programId: e.target.value })} className={inputClass}>
                <option value="">— Général / Réunion —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Titre de la séance" required>
            <input required value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Début" required>
              <input type="datetime-local" required value={eventForm.startDateTime} onChange={(e) => setEventForm({ ...eventForm, startDateTime: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Fin">
              <input type="datetime-local" value={eventForm.endDateTime} onChange={(e) => setEventForm({ ...eventForm, endDateTime: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Lieu ou lien visio">
            <input value={eventForm.locationOrLink} onChange={(e) => setEventForm({ ...eventForm, locationOrLink: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Notes">
            <textarea rows={2} value={eventForm.notes} onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setEventOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Ajouter au calendrier</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
