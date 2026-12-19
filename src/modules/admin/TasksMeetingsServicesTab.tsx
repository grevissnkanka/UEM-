import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Calendar, CheckSquare, ExternalLink, FileText, Plus, Printer, Upload } from 'lucide-react';
import { db, handleFirestoreError, newDocId, OperationType } from '../../lib/firebase';
import { isDirectionRole, isHRRole } from '../../lib/permissions';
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
  DEFAULT_ADMIN_SERVICES,
  generateAdminCode,
  isPastDate,
  type AdminMeetingDoc,
  type AdminServiceDoc,
  type AdminTaskDoc,
  type AdminTaskStatus,
  type MeetingMinuteDoc,
} from '../../types/admin';
import {
  AdminStatusBadge,
  logAdminAudit,
  printAdminPdf,
  sendAdminNotification,
  uploadAdminFile,
} from './adminHelpers';

interface TasksMeetingsServicesTabProps {
  tasks: AdminTaskDoc[];
  meetings: AdminMeetingDoc[];
  minutes: MeetingMinuteDoc[];
  services: AdminServiceDoc[];
  onReload: () => Promise<void>;
}

const isSafeUrl = (u?: string) => {
  if (!u) return false;
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:';
  } catch {
    return false;
  }
};

export const TasksMeetingsServicesTab: React.FC<TasksMeetingsServicesTabProps> = ({
  tasks,
  meetings,
  minutes,
  services,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isHRRole(profile?.role);
  const canDirection = isDirectionRole(profile?.role);

  const [subTab, setSubTab] = useState<'tasks' | 'meetings' | 'services'>('tasks');
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  // Task modal
  const [tskOpen, setTskOpen] = useState(false);
  const [tskForm, setTskForm] = useState({
    title: '',
    description: '',
    assigneeName: '',
    service: DEFAULT_ADMIN_SERVICES[7].name,
    dueDate: '',
    priority: 'normale' as AdminTaskDoc['priority'],
    attachmentUrl: '',
    followUpNotes: '',
    status: 'nouvelle' as AdminTaskStatus,
  });

  // Meeting modal
  const [mtgOpen, setMtgOpen] = useState(false);
  const [mtgForm, setMtgForm] = useState({
    subject: '',
    meetingDateTime: '',
    location: 'Siège U.E.M. — Kinshasa',
    participants: '',
    agenda: '',
    prepDocsUrl: '',
    decisions: '',
    actionOwners: '',
    followUpDate: '',
    status: 'planifiee' as AdminMeetingDoc['status'],
  });

  // Minute modal
  const [minOpen, setMinOpen] = useState(false);
  const [minForm, setMinForm] = useState({
    meetingId: '',
    content: '',
    decisions: '',
    actionItems: '',
  });

  // Service modal
  const [srvOpen, setSrvOpen] = useState(false);
  const [srvForm, setSrvForm] = useState({ name: '', headName: '', description: '' });

  const serviceOptions = services.length > 0 ? services.map((s) => s.name) : DEFAULT_ADMIN_SERVICES.map((s) => s.name);

  const handleTaskUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    const res = await uploadAdminFile(file, 'administrative_tasks', firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) setTskForm((p) => ({ ...p, attachmentUrl: res.url! }));
  };

  const saveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const id = newDocId('tsk');
    const code = generateAdminCode('TSK');
    try {
      await setDoc(doc(db, 'administrative_tasks', id), {
        code,
        title: tskForm.title.trim().slice(0, 160),
        description: tskForm.description.trim().slice(0, 1200),
        assigneeName: tskForm.assigneeName.trim().slice(0, 120),
        service: tskForm.service.slice(0, 100),
        dueDate: tskForm.dueDate.slice(0, 20),
        priority: tskForm.priority,
        attachmentUrl: tskForm.attachmentUrl.trim().slice(0, 600),
        followUpNotes: tskForm.followUpNotes.trim().slice(0, 1000),
        status: tskForm.status,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'CREATION_TACHE_ADMIN',
        targetCollection: 'administrative_tasks',
        targetId: id,
        summary: `Tâche ${code} : ${tskForm.title}`,
      });
      setTskOpen(false);
      setNotice(`Tâche ${code} créée.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'administrative_tasks');
    }
  };

  const updateTaskStatus = async (t: AdminTaskDoc, status: AdminTaskStatus) => {
    if (!t.id || !canManage) return;
    try {
      await updateDoc(doc(db, 'administrative_tasks', t.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `administrative_tasks/${t.id}`);
    }
  };

  const saveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const id = newDocId('mtg');
    const code = generateAdminCode('REU');
    try {
      await setDoc(doc(db, 'administrative_meetings', id), {
        code,
        subject: mtgForm.subject.trim().slice(0, 180),
        meetingDateTime: mtgForm.meetingDateTime.slice(0, 30),
        location: mtgForm.location.trim().slice(0, 180),
        participants: mtgForm.participants.trim().slice(0, 600),
        agenda: mtgForm.agenda.trim().slice(0, 2000),
        prepDocsUrl: mtgForm.prepDocsUrl.trim().slice(0, 600),
        decisions: mtgForm.decisions.trim().slice(0, 1500),
        actionOwners: mtgForm.actionOwners.trim().slice(0, 600),
        followUpDate: mtgForm.followUpDate.slice(0, 20),
        status: mtgForm.status,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await sendAdminNotification({
        recipientId: firebaseUser.uid,
        senderId: firebaseUser.uid,
        eventType: 'reunion_programmee',
        title: `Réunion programmée : ${mtgForm.subject}`,
        body: `${mtgForm.meetingDateTime} — ${mtgForm.location}`,
      });
      setMtgOpen(false);
      setNotice(`Réunion ${code} programmée.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'administrative_meetings');
    }
  };

  const saveMinute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const mtg = meetings.find((m) => m.id === minForm.meetingId);
    if (!mtg?.id) return;
    const reference = generateAdminCode('PV');
    const id = newDocId('min');
    try {
      await setDoc(doc(db, 'meeting_minutes', id), {
        reference,
        meetingId: mtg.id,
        meetingSubject: mtg.subject,
        meetingDate: mtg.meetingDateTime.slice(0, 20),
        content: minForm.content.trim().slice(0, 6000),
        decisions: minForm.decisions.trim().slice(0, 2000),
        actionItems: minForm.actionItems.trim().slice(0, 2000),
        authorId: firebaseUser.uid,
        authorName: profile.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'REDACTION_PV_REUNION',
        targetCollection: 'meeting_minutes',
        targetId: id,
        summary: `Procès-verbal ${reference} rédigé pour ${mtg.code}`,
      });
      setMinOpen(false);
      setNotice(`Procès-verbal ${reference} enregistré.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'meeting_minutes');
    }
  };

  const seedServices = async () => {
    if (!firebaseUser || !canDirection) return;
    try {
      for (const s of DEFAULT_ADMIN_SERVICES) {
        if (services.some((x) => x.name === s.name)) continue;
        await setDoc(doc(db, 'admin_services', newDocId('srv')), {
          name: s.name,
          headName: s.headName,
          description: s.description,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }
      setNotice('Services administratifs de base initialisés.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'admin_services');
    }
  };

  const saveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !canDirection || !srvForm.name.trim()) return;
    try {
      await setDoc(doc(db, 'admin_services', newDocId('srv')), {
        name: srvForm.name.trim().slice(0, 120),
        headName: srvForm.headName.trim().slice(0, 120),
        description: srvForm.description.trim().slice(0, 400),
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setSrvOpen(false);
      setSrvForm({ name: '', headName: '', description: '' });
      setNotice('Service administratif ajouté.');
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'admin_services');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button type="button" onClick={() => setSubTab('tasks')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'tasks' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Tâches administratives ({tasks.length})
          </button>
          <button type="button" onClick={() => setSubTab('meetings')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'meetings' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Réunions &amp; PV ({meetings.length})
          </button>
          <button type="button" onClick={() => setSubTab('services')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'services' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Services ({services.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {subTab === 'tasks' && canManage && (
            <button type="button" onClick={() => setTskOpen(true)} className={primaryBtnClass}>
              <CheckSquare className="h-4 w-4" />
              <span>Nouvelle tâche</span>
            </button>
          )}
          {subTab === 'meetings' && canManage && (
            <>
              <button
                type="button"
                disabled={meetings.length === 0}
                onClick={() => {
                  setMinForm({ meetingId: meetings[0]?.id || '', content: '', decisions: '', actionItems: '' });
                  setMinOpen(true);
                }}
                className={secondaryBtnClass}
              >
                <FileText className="h-4 w-4" />
                <span>Rédiger un PV</span>
              </button>
              <button type="button" onClick={() => setMtgOpen(true)} className={greenBtnClass}>
                <Calendar className="h-4 w-4" />
                <span>Programmer une réunion</span>
              </button>
            </>
          )}
          {subTab === 'services' && canDirection && (
            <>
              {services.length === 0 && (
                <button type="button" onClick={() => void seedServices()} className={secondaryBtnClass}>
                  Initialiser les 8 services
                </button>
              )}
              <button type="button" onClick={() => setSrvOpen(true)} className={primaryBtnClass}>
                <Plus className="h-4 w-4" />
                <span>Ajouter un service</span>
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'tasks' && (
        tasks.length === 0 ? (
          <EmptyState title="Aucune tâche administrative" description="Planifiez les tâches, attribuez un responsable et un service, et suivez les échéances." />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Code / Tâche</th>
                  <th className="px-4 py-3">Responsable / Service</th>
                  <th className="px-4 py-3">Échéance</th>
                  <th className="px-4 py-3">Priorité</th>
                  <th className="px-4 py-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tasks.map((t) => {
                  const late = t.status !== 'terminee' && t.status !== 'annulee' && isPastDate(t.dueDate);
                  return (
                    <tr key={t.id}>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono text-[11px] text-slate-500">{t.code}</p>
                        <p className="font-medium text-slate-900">{t.title}</p>
                        {isSafeUrl(t.attachmentUrl) && (
                          <a href={t.attachmentUrl} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#2567E8] hover:underline">
                            <ExternalLink className="h-3 w-3" /> Pièce jointe
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p>{t.assigneeName}</p>
                        <p className="text-slate-500">{t.service}</p>
                      </td>
                      <td className={`px-4 py-3 font-mono text-xs ${late ? 'font-bold text-[#B42318]' : 'text-slate-600'}`}>
                        {t.dueDate || '—'}{late ? ' (retard)' : ''}
                      </td>
                      <td className="px-4 py-3"><AdminStatusBadge status={t.priority} /></td>
                      <td className="px-4 py-3">
                        {canManage ? (
                          <select
                            aria-label="Statut tâche"
                            value={t.status}
                            onChange={(e) => void updateTaskStatus(t, e.target.value as AdminTaskStatus)}
                            className="border border-slate-200 bg-white px-2 py-1 text-xs"
                          >
                            <option value="nouvelle">Nouvelle</option>
                            <option value="attribuee">Attribuée</option>
                            <option value="en_cours">En cours</option>
                            <option value="en_attente">En attente</option>
                            <option value="terminee">Terminée</option>
                            <option value="annulee">Annulée</option>
                          </select>
                        ) : (
                          <AdminStatusBadge status={t.status} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {subTab === 'meetings' && (
        <div className="space-y-6">
          {meetings.length === 0 ? (
            <EmptyState title="Aucune réunion programmée" description="Créez vos réunions administratives pour générer les convocations et rédiger les procès-verbaux PDF." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {meetings.map((m) => (
                <article key={m.id} className="border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-mono text-[11px] text-slate-500">{m.code} · {m.meetingDateTime}</p>
                    <AdminStatusBadge status={m.status} />
                  </div>
                  <h4 className="mt-1 font-display text-sm font-semibold text-slate-900">{m.subject}</h4>
                  <p className="mt-1 text-xs text-slate-600">{m.location} · Participants : {m.participants}</p>
                  <p className="mt-2 whitespace-pre-wrap text-xs text-slate-700">{m.agenda}</p>
                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        printAdminPdf({
                          title: 'CONVOCATION DE RÉUNION',
                          reference: m.code,
                          subtitle: m.subject,
                          date: m.meetingDateTime.slice(0, 10),
                          bodyText: `Date et heure : ${m.meetingDateTime}\nLieu : ${m.location}\nParticipants conviés : ${m.participants}\n\nOrdre du jour :\n${m.agenda}`,
                          leftSignerLabel: 'Présence confirmée',
                          rightSignerLabel: 'Direction U.E.M.',
                        })
                      }
                      className={secondaryBtnClass}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Convocation PDF</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {minutes.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">Procès-verbaux enregistrés</h3>
              {minutes.map((pv) => (
                <div key={pv.id} className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 bg-white px-4 py-3 text-xs">
                  <div>
                    <p className="font-mono text-slate-500">{pv.reference} · {pv.meetingDate}</p>
                    <p className="font-medium text-slate-900">{pv.meetingSubject}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      printAdminPdf({
                        title: 'PROCÈS-VERBAL DE RÉUNION',
                        reference: pv.reference,
                        subtitle: pv.meetingSubject,
                        date: pv.meetingDate,
                        bodyText: `Compte rendu :\n${pv.content}\n\nDécisions prises :\n${pv.decisions || '—'}\n\nActions et responsables :\n${pv.actionItems || '—'}`,
                        leftSignerLabel: `Rédigé par ${pv.authorName}`,
                        rightSignerLabel: 'Visa de la Direction U.E.M.',
                      })
                    }
                    className={secondaryBtnClass}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>PV PDF</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'services' && (
        services.length === 0 ? (
          <EmptyState title="Structure des services à initialiser" description="La Direction peut charger les 8 services types de U.E.M. puis les adapter librement." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((s) => (
              <div key={s.id} className="border border-slate-200 bg-white p-4">
                <h4 className="font-display text-sm font-semibold text-slate-900">{s.name}</h4>
                <p className="mt-1 text-xs font-medium text-[#2567E8]">Responsable : {s.headName || 'À désigner'}</p>
                {s.description && <p className="mt-1.5 text-xs text-slate-600">{s.description}</p>}
              </div>
            ))}
          </div>
        )
      )}

      {/* Task Modal */}
      <ModalDialog open={tskOpen} title="Nouvelle tâche administrative" onClose={() => setTskOpen(false)}>
        <form onSubmit={saveTask} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Titre de la tâche" required>
              <input required value={tskForm.title} onChange={(e) => setTskForm({ ...tskForm, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Responsable désigné" required>
              <input required value={tskForm.assigneeName} onChange={(e) => setTskForm({ ...tskForm, assigneeName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Service">
              <select value={tskForm.service} onChange={(e) => setTskForm({ ...tskForm, service: e.target.value })} className={inputClass}>
                {serviceOptions.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </Field>
            <Field label="Priorité">
              <select value={tskForm.priority} onChange={(e) => setTskForm({ ...tskForm, priority: e.target.value as AdminTaskDoc['priority'] })} className={inputClass}>
                <option value="normale">Normale</option>
                <option value="haute">Haute</option>
                <option value="urgente">Urgente</option>
              </select>
            </Field>
            <Field label="Échéance">
              <input type="date" value={tskForm.dueDate} onChange={(e) => setTskForm({ ...tskForm, dueDate: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Description">
            <textarea rows={2} value={tskForm.description} onChange={(e) => setTskForm({ ...tskForm, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Téléversement...' : 'Pièce jointe (facultatif)'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx" className="sr-only" onChange={(e) => void handleTaskUpload(e)} />
            </label>
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setTskOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Créer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Meeting Modal */}
      <ModalDialog open={mtgOpen} title="Programmer une réunion administrative" onClose={() => setMtgOpen(false)}>
        <form onSubmit={saveMeeting} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Objet de la réunion" required>
              <input required value={mtgForm.subject} onChange={(e) => setMtgForm({ ...mtgForm, subject: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Date et heure" required>
              <input type="datetime-local" required value={mtgForm.meetingDateTime} onChange={(e) => setMtgForm({ ...mtgForm, meetingDateTime: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Lieu / Lien visioconférence" required>
              <input required value={mtgForm.location} onChange={(e) => setMtgForm({ ...mtgForm, location: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Participants" required>
              <input required value={mtgForm.participants} onChange={(e) => setMtgForm({ ...mtgForm, participants: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Ordre du jour" required>
            <textarea required rows={3} value={mtgForm.agenda} onChange={(e) => setMtgForm({ ...mtgForm, agenda: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setMtgOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Programmer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Minutes Modal */}
      <ModalDialog open={minOpen} title="Rédiger un procès-verbal (PV)" onClose={() => setMinOpen(false)}>
        <form onSubmit={saveMinute} className="space-y-4">
          <Field label="Réunion concernée" required>
            <select required value={minForm.meetingId} onChange={(e) => setMinForm({ ...minForm, meetingId: e.target.value })} className={inputClass}>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>{m.code} — {m.subject}</option>
              ))}
            </select>
          </Field>
          <Field label="Compte rendu de la réunion" required>
            <textarea required rows={4} value={minForm.content} onChange={(e) => setMinForm({ ...minForm, content: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Décisions arrêtées">
            <textarea rows={2} value={minForm.decisions} onChange={(e) => setMinForm({ ...minForm, decisions: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Actions, responsables et délais">
            <textarea rows={2} value={minForm.actionItems} onChange={(e) => setMinForm({ ...minForm, actionItems: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setMinOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer le PV</button>
          </div>
        </form>
      </ModalDialog>

      {/* Service Modal */}
      <ModalDialog open={srvOpen} title="Ajouter un service administratif" onClose={() => setSrvOpen(false)}>
        <form onSubmit={saveService} className="space-y-4">
          <Field label="Nom du service" required>
            <input required value={srvForm.name} onChange={(e) => setSrvForm({ ...srvForm, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Responsable">
            <input value={srvForm.headName} onChange={(e) => setSrvForm({ ...srvForm, headName: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Attributions">
            <textarea rows={2} value={srvForm.description} onChange={(e) => setSrvForm({ ...srvForm, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setSrvOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Ajouter</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
