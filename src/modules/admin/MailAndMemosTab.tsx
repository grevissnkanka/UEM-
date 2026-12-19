import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Archive,
  ExternalLink,
  Mail,
  Plus,
  Printer,
  Send,
  Upload,
} from 'lucide-react';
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
  ADMIN_STATUS_LABELS,
  generateAdminCode,
  type ConfidentialityLevel,
  type IncomingMailDoc,
  type InternalMemoDoc,
  type MailStatus,
  type MemoType,
  type OutgoingMailDoc,
  type OutgoingMailStatus,
} from '../../types/admin';
import {
  AdminStatusBadge,
  logAdminAudit,
  printAdminPdf,
  sendAdminNotification,
  uploadAdminFile,
} from './adminHelpers';

interface MailAndMemosTabProps {
  incomingMail: IncomingMailDoc[];
  outgoingMail: OutgoingMailDoc[];
  memos: InternalMemoDoc[];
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

export const MailAndMemosTab: React.FC<MailAndMemosTabProps> = ({
  incomingMail,
  outgoingMail,
  memos,
  onReload,
}) => {
  const { firebaseUser, profile } = useAuth();
  const canManage = isHRRole(profile?.role);
  const canDirection = isDirectionRole(profile?.role);

  const [subTab, setSubTab] = useState<'incoming' | 'outgoing' | 'memos'>('incoming');
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  // Incoming mail modal
  const [inOpen, setInOpen] = useState(false);
  const [inForm, setInForm] = useState({
    receivedDate: new Date().toISOString().slice(0, 10),
    senderName: '',
    organization: '',
    subject: '',
    category: 'Courrier administratif',
    fileUrl: '',
    assignedToName: '',
    priority: 'normale' as IncomingMailDoc['priority'],
    notes: '',
    status: 'recu' as MailStatus,
  });

  // Outgoing mail modal
  const [outOpen, setOutOpen] = useState(false);
  const [outForm, setOutForm] = useState({
    sentDate: new Date().toISOString().slice(0, 10),
    recipientName: '',
    organization: '',
    subject: '',
    content: '',
    attachmentUrl: '',
    status: 'brouillon' as OutgoingMailStatus,
  });

  // Internal memo modal
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoForm, setMemoForm] = useState({
    memoType: 'note_service' as MemoType,
    title: '',
    body: '',
    recipientsText: 'Tous les services U.E.M.',
    service: 'Direction générale',
    publishedDate: new Date().toISOString().slice(0, 10),
    confidentiality: 'interne' as ConfidentialityLevel,
    status: 'publie' as InternalMemoDoc['status'],
  });

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    folder: 'incoming_mail' | 'outgoing_mail'
  ) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setUploadMsg(null);
    const res = await uploadAdminFile(file, folder, firebaseUser.uid, 10);
    setUploading(false);
    if (res.url) {
      if (folder === 'incoming_mail') {
        setInForm((p) => ({ ...p, fileUrl: res.url! }));
      } else {
        setOutForm((p) => ({ ...p, attachmentUrl: res.url! }));
      }
      setUploadMsg(`Fichier téléversé : ${file.name}`);
    } else if (res.error) {
      setUploadMsg(res.error);
    }
  };

  const saveIncoming = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const id = newDocId('inm');
    const registrationNumber = generateAdminCode('CE');
    try {
      await setDoc(doc(db, 'incoming_mail', id), {
        registrationNumber,
        receivedDate: inForm.receivedDate.slice(0, 20),
        senderName: inForm.senderName.trim().slice(0, 140),
        organization: inForm.organization.trim().slice(0, 160),
        subject: inForm.subject.trim().slice(0, 200),
        category: inForm.category.trim().slice(0, 80),
        fileUrl: inForm.fileUrl.trim().slice(0, 600),
        assignedToName: inForm.assignedToName.trim().slice(0, 120),
        priority: inForm.priority,
        notes: inForm.notes.trim().slice(0, 1000),
        archived: false,
        status: inForm.status,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'ENREGISTREMENT_COURRIER_ENTRANT',
        targetCollection: 'incoming_mail',
        targetId: id,
        summary: `Courrier entrant ${registrationNumber} : ${inForm.subject}`,
      });
      await sendAdminNotification({
        recipientId: firebaseUser.uid,
        senderId: firebaseUser.uid,
        eventType: 'courrier_recu',
        title: `Courrier entrant : ${registrationNumber}`,
        body: `${inForm.senderName} — ${inForm.subject}`,
      });
      setInOpen(false);
      setNotice(`Courrier entrant enregistré (${registrationNumber}).`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'incoming_mail');
    }
  };

  const updateIncomingStatus = async (m: IncomingMailDoc, status: MailStatus) => {
    if (!m.id || !canManage) return;
    try {
      await updateDoc(doc(db, 'incoming_mail', m.id), {
        status,
        archived: status === 'archive',
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `incoming_mail/${m.id}`);
    }
  };

  const saveOutgoing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canManage) return;
    const id = newDocId('oum');
    const reference = generateAdminCode('CS');
    try {
      await setDoc(doc(db, 'outgoing_mail', id), {
        reference,
        sentDate: outForm.sentDate.slice(0, 20),
        recipientName: outForm.recipientName.trim().slice(0, 140),
        organization: outForm.organization.trim().slice(0, 160),
        subject: outForm.subject.trim().slice(0, 200),
        content: outForm.content.trim().slice(0, 6000),
        attachmentUrl: outForm.attachmentUrl.trim().slice(0, 600),
        responsibleName: profile.displayName.slice(0, 120),
        responsibleId: firebaseUser.uid,
        archived: false,
        status: outForm.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'CREATION_COURRIER_SORTANT',
        targetCollection: 'outgoing_mail',
        targetId: id,
        summary: `Courrier sortant ${reference} : ${outForm.subject}`,
      });
      setOutOpen(false);
      setNotice(`Courrier sortant enregistré (${reference}).`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'outgoing_mail');
    }
  };

  const archiveOutgoing = async (m: OutgoingMailDoc) => {
    if (!m.id || !canManage) return;
    try {
      await updateDoc(doc(db, 'outgoing_mail', m.id), {
        archived: true,
        status: 'archive',
        updatedAt: serverTimestamp(),
      });
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `outgoing_mail/${m.id}`);
    }
  };

  const saveMemo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !canDirection) return;
    const id = newDocId('mem');
    const reference = generateAdminCode('NS');
    try {
      await setDoc(doc(db, 'internal_memos', id), {
        reference,
        memoType: memoForm.memoType,
        title: memoForm.title.trim().slice(0, 180),
        body: memoForm.body.trim().slice(0, 6000),
        authorId: firebaseUser.uid,
        authorName: profile.displayName.slice(0, 120),
        recipientsText: memoForm.recipientsText.trim().slice(0, 300),
        publishedDate: memoForm.publishedDate.slice(0, 20),
        service: memoForm.service.trim().slice(0, 100),
        confidentiality: memoForm.confidentiality,
        status: memoForm.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit({
        actorId: firebaseUser.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        action: 'PUBLICATION_NOTE_INTERNE',
        targetCollection: 'internal_memos',
        targetId: id,
        summary: `${ADMIN_STATUS_LABELS[memoForm.memoType]} publiée : ${reference} — ${memoForm.title}`,
      });
      await sendAdminNotification({
        recipientId: firebaseUser.uid,
        senderId: firebaseUser.uid,
        eventType: memoForm.memoType === 'decision' ? 'decision_publiee' : 'note_service',
        title: `${ADMIN_STATUS_LABELS[memoForm.memoType]} : ${memoForm.title}`,
        body: `Réf. ${reference} — Destinataires : ${memoForm.recipientsText}`,
      });
      setMemoOpen(false);
      setNotice(`Note interne ${reference} enregistrée.`);
      await onReload();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'internal_memos');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-slate-200 bg-white p-1">
          <button type="button" onClick={() => setSubTab('incoming')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'incoming' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Courriers entrants ({incomingMail.length})
          </button>
          <button type="button" onClick={() => setSubTab('outgoing')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'outgoing' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Courriers sortants ({outgoingMail.length})
          </button>
          <button type="button" onClick={() => setSubTab('memos')} className={`px-3.5 py-1.5 text-xs font-semibold ${subTab === 'memos' ? 'bg-[#2567E8] text-white' : 'text-slate-600'}`}>
            Notes &amp; décisions ({memos.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {subTab === 'incoming' && canManage && (
            <button type="button" onClick={() => { setUploadMsg(null); setInOpen(true); }} className={primaryBtnClass}>
              <Mail className="h-4 w-4" />
              <span>Enregistrer un courrier reçu</span>
            </button>
          )}
          {subTab === 'outgoing' && canManage && (
            <button type="button" onClick={() => { setUploadMsg(null); setOutOpen(true); }} className={greenBtnClass}>
              <Send className="h-4 w-4" />
              <span>Rédiger un courrier sortant</span>
            </button>
          )}
          {subTab === 'memos' && canDirection && (
            <button type="button" onClick={() => setMemoOpen(true)} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              <span>Nouvelle note / décision</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {subTab === 'incoming' && (
        incomingMail.length === 0 ? (
          <EmptyState title="Aucun courrier entrant" description="Enregistrez les correspondances reçues avec pièce jointe scannée, priorité et suivi de traitement." />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">N° / Date</th>
                  <th className="px-4 py-3">Expéditeur / Objet</th>
                  <th className="px-4 py-3">Priorité</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {incomingMail.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      <p className="font-semibold text-slate-900">{m.registrationNumber}</p>
                      <p>{m.receivedDate}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-slate-900">{m.subject}</p>
                      <p className="text-slate-500">{m.senderName}{m.organization ? ` (${m.organization})` : ''}</p>
                    </td>
                    <td className="px-4 py-3"><AdminStatusBadge status={m.priority} /></td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <select
                          aria-label="Statut courrier"
                          value={m.status}
                          onChange={(e) => void updateIncomingStatus(m, e.target.value as MailStatus)}
                          className="border border-slate-200 bg-white px-2 py-1 text-xs"
                        >
                          <option value="recu">Reçu</option>
                          <option value="en_attente">En attente</option>
                          <option value="en_cours">En cours</option>
                          <option value="traite">Traité</option>
                          <option value="transmis">Transmis</option>
                          <option value="archive">Archivé</option>
                        </select>
                      ) : (
                        <AdminStatusBadge status={m.status} />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {isSafeUrl(m.fileUrl) && (
                        <a href={m.fileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex p-1.5 text-[#2567E8] hover:bg-[#EDF4FF]" title="Pièce jointe">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {subTab === 'outgoing' && (
        outgoingMail.length === 0 ? (
          <EmptyState title="Aucun courrier sortant" description="Rédigez, prévisualisez en PDF et archivez les lettres officielles envoyées par U.E.M." />
        ) : (
          <div className="overflow-x-auto border border-slate-200 bg-white">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Réf. / Date</th>
                  <th className="px-4 py-3">Destinataire / Objet</th>
                  <th className="px-4 py-3">Responsable</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {outgoingMail.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      <p className="font-semibold text-slate-900">{m.reference}</p>
                      <p>{m.sentDate}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-slate-900">{m.subject}</p>
                      <p className="text-slate-500">{m.recipientName}{m.organization ? ` (${m.organization})` : ''}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{m.responsibleName}</td>
                    <td className="px-4 py-3"><AdminStatusBadge status={m.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            printAdminPdf({
                              title: m.subject,
                              reference: m.reference,
                              subtitle: `À l'attention de : ${m.recipientName}${m.organization ? ` — ${m.organization}` : ''}`,
                              date: m.sentDate,
                              bodyText: m.content,
                              leftSignerLabel: 'Accusé de réception',
                              rightSignerLabel: "Pour l'Unité d'Emploi Médical (U.E.M.)",
                            })
                          }
                          title="PDF / Imprimer"
                          className="p-1.5 text-slate-600 hover:text-[#2567E8]"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        {canManage && !m.archived && (
                          <button type="button" onClick={() => void archiveOutgoing(m)} title="Archiver" className="p-1.5 text-slate-600 hover:text-[#088A26]">
                            <Archive className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {subTab === 'memos' && (
        memos.length === 0 ? (
          <EmptyState title="Aucune note de service ou décision" description="La Direction peut publier des notes de service, instructions, décisions, circulaires et convocations internes." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {memos.map((memo) => (
              <article key={memo.id} className="border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[11px] text-slate-500">
                    {memo.reference} · {ADMIN_STATUS_LABELS[memo.memoType]}
                  </p>
                  <AdminStatusBadge status={memo.confidentiality} />
                </div>
                <h4 className="mt-1 font-display text-sm font-semibold text-slate-900">{memo.title}</h4>
                <p className="mt-1 text-xs text-slate-500">
                  Destinataires : {memo.recipientsText} · {memo.publishedDate}
                </p>
                <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs text-slate-700">{memo.body}</p>
                <div className="mt-3 flex justify-end border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      printAdminPdf({
                        title: memo.title,
                        reference: memo.reference,
                        subtitle: `${ADMIN_STATUS_LABELS[memo.memoType]} — Destinataires : ${memo.recipientsText}`,
                        date: memo.publishedDate,
                        bodyText: memo.body,
                        leftSignerLabel: 'Visa du service concerné',
                        rightSignerLabel: `${memo.authorName} — Direction U.E.M.`,
                      })
                    }
                    className={secondaryBtnClass}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      )}

      {/* Incoming Modal */}
      <ModalDialog open={inOpen} title="Enregistrer un courrier entrant" onClose={() => setInOpen(false)}>
        <form onSubmit={saveIncoming} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date de réception" required>
              <input type="date" required value={inForm.receivedDate} onChange={(e) => setInForm({ ...inForm, receivedDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Expéditeur" required>
              <input required value={inForm.senderName} onChange={(e) => setInForm({ ...inForm, senderName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Organisation">
              <input value={inForm.organization} onChange={(e) => setInForm({ ...inForm, organization: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Priorité">
              <select value={inForm.priority} onChange={(e) => setInForm({ ...inForm, priority: e.target.value as IncomingMailDoc['priority'] })} className={inputClass}>
                <option value="normale">Normale</option>
                <option value="haute">Haute</option>
                <option value="urgente">Urgente</option>
              </select>
            </Field>
          </div>
          <Field label="Objet du courrier" required>
            <input required value={inForm.subject} onChange={(e) => setInForm({ ...inForm, subject: e.target.value })} className={inputClass} />
          </Field>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Téléversement...' : 'Joindre le courrier scanné'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" className="sr-only" onChange={(e) => void handleUpload(e, 'incoming_mail')} />
            </label>
            <input value={inForm.fileUrl} onChange={(e) => setInForm({ ...inForm, fileUrl: e.target.value })} placeholder="ou lien HTTPS" className={`${inputClass} mt-2`} />
            {uploadMsg && <p className="mt-1 text-xs text-slate-600">{uploadMsg}</p>}
          </div>
          <Field label="Notes / personne chargée du suivi">
            <textarea rows={2} value={inForm.notes} onChange={(e) => setInForm({ ...inForm, notes: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setInOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Outgoing Modal */}
      <ModalDialog open={outOpen} title="Rédiger un courrier sortant" onClose={() => setOutOpen(false)}>
        <form onSubmit={saveOutgoing} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" required>
              <input type="date" required value={outForm.sentDate} onChange={(e) => setOutForm({ ...outForm, sentDate: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Statut">
              <select value={outForm.status} onChange={(e) => setOutForm({ ...outForm, status: e.target.value as OutgoingMailStatus })} className={inputClass}>
                <option value="brouillon">Brouillon</option>
                <option value="en_revision">En révision</option>
                <option value="pret_envoi">Prêt pour envoi</option>
                <option value="envoye">Envoyé</option>
              </select>
            </Field>
            <Field label="Destinataire" required>
              <input required value={outForm.recipientName} onChange={(e) => setOutForm({ ...outForm, recipientName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Organisation">
              <input value={outForm.organization} onChange={(e) => setOutForm({ ...outForm, organization: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Objet" required>
            <input required value={outForm.subject} onChange={(e) => setOutForm({ ...outForm, subject: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Contenu du courrier" required>
            <textarea required rows={6} value={outForm.content} onChange={(e) => setOutForm({ ...outForm, content: e.target.value })} className={inputClass} />
          </Field>
          <div className="border border-slate-200 bg-slate-50 p-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Téléversement...' : 'Joindre une annexe (facultatif)'}</span>
              <input type="file" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx" className="sr-only" onChange={(e) => void handleUpload(e, 'outgoing_mail')} />
            </label>
            {uploadMsg && <p className="mt-1 text-xs text-slate-600">{uploadMsg}</p>}
          </div>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setOutOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Enregistrer</button>
          </div>
        </form>
      </ModalDialog>

      {/* Memo Modal */}
      <ModalDialog open={memoOpen} title="Publier une note interne / décision" onClose={() => setMemoOpen(false)}>
        <form onSubmit={saveMemo} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type de note" required>
              <select value={memoForm.memoType} onChange={(e) => setMemoForm({ ...memoForm, memoType: e.target.value as MemoType })} className={inputClass}>
                <option value="note_service">Note de service</option>
                <option value="instruction">Instruction administrative</option>
                <option value="decision">Décision</option>
                <option value="circulaire">Circulaire</option>
                <option value="communication_interne">Communication interne</option>
                <option value="convocation">Convocation</option>
                <option value="avis_officiel">Avis officiel</option>
              </select>
            </Field>
            <Field label="Confidentialité">
              <select value={memoForm.confidentiality} onChange={(e) => setMemoForm({ ...memoForm, confidentiality: e.target.value as ConfidentialityLevel })} className={inputClass}>
                <option value="public_interne">Public interne</option>
                <option value="interne">Interne</option>
                <option value="confidentiel">Confidentiel</option>
                <option value="direction_strict">Direction strict</option>
              </select>
            </Field>
            <Field label="Titre" required>
              <input required value={memoForm.title} onChange={(e) => setMemoForm({ ...memoForm, title: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Destinataires" required>
              <input required value={memoForm.recipientsText} onChange={(e) => setMemoForm({ ...memoForm, recipientsText: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Contenu officiel" required>
            <textarea required rows={6} value={memoForm.body} onChange={(e) => setMemoForm({ ...memoForm, body: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setMemoOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Publier</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
