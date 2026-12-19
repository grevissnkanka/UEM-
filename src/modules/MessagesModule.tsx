import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Bell, Send } from 'lucide-react';
import { db, formatTimestamp, handleFirestoreError, newDocId, OperationType } from '../lib/firebase';
import { isHRRole, isStaffRole } from '../lib/permissions';
import { sendNotification } from '../lib/audit';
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
} from '../components/ui/DataPrimitives';
import type { MessageDoc } from '../types/uem';

export const MessagesModule: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const [messages, setMessages] = useState<MessageDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [composeOpen, setComposeOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [recipientId, setRecipientId] = useState('UEM_DIRECTION');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifRecipient, setNotifRecipient] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoading(true);
    try {
      if (isHRRole(profile.role)) {
        const snap = await getDocs(query(collection(db, 'messages'), limit(100)));
        setMessages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as MessageDoc) })));
      } else {
        const [sentSnap, recvSnap] = await Promise.all([
          getDocs(query(collection(db, 'messages'), where('senderId', '==', firebaseUser.uid), limit(50))),
          getDocs(query(collection(db, 'messages'), where('recipientId', '==', firebaseUser.uid), limit(50))),
        ]);
        const merged = new Map<string, MessageDoc>();
        [...sentSnap.docs, ...recvSnap.docs].forEach((d) => {
          merged.set(d.id, { id: d.id, ...(d.data() as MessageDoc) });
        });
        setMessages(Array.from(merged.values()));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'messages');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const id = newDocId('msg');
    const cleanRecipient = recipientId.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'UEM_DIRECTION';
    try {
      await setDoc(doc(db, 'messages', id), {
        senderId: firebaseUser.uid,
        senderName: profile.displayName.slice(0, 120),
        recipientId: cleanRecipient.slice(0, 128),
        subject: subject.trim().slice(0, 160),
        body: body.trim().slice(0, 2000),
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setComposeOpen(false);
      setSubject('');
      setBody('');
      setNotice('Message transmis à votre destinataire.');
      await load();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `messages/${id}`);
    }
  };

  const handleSendNotif = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    await sendNotification({
      recipientId: notifRecipient.trim().replace(/[^a-zA-Z0-9_-]/g, ''),
      senderId: firebaseUser.uid,
      title: notifTitle.trim(),
      body: notifBody.trim(),
    });
    setNotifOpen(false);
    setNotifTitle('');
    setNotifBody('');
    setNotifRecipient('');
    setNotice('Notification envoyée.');
  };

  const markRead = async (m: MessageDoc) => {
    if (!m.id || m.read) return;
    try {
      await updateDoc(doc(db, 'messages', m.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, read: true } : x)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `messages/${m.id}`);
    }
  };

  return (
    <div>
      <SectionHeader
        title="Messagerie & notifications"
        subtitle="Échanges directs entre professionnels, établissements, étudiants et U.E.M."
        action={
          <div className="flex flex-wrap gap-2">
            {isStaffRole(profile?.role) && (
              <button type="button" onClick={() => setNotifOpen(true)} className={greenBtnClass}>
                <Bell className="h-4 w-4" />
                <span>Notifier un membre</span>
              </button>
            )}
            <button type="button" onClick={() => setComposeOpen(true)} className={primaryBtnClass}>
              <Send className="h-4 w-4" />
              <span>Nouveau message</span>
            </button>
          </div>
        }
      />

      {notice && (
        <p className="mb-4 border border-[#088A26]/30 bg-[#E8FCEC] px-4 py-2 text-xs font-medium text-[#088A26]">
          {notice}
        </p>
      )}

      {loading ? (
        <LoadingRows rows={4} />
      ) : messages.length === 0 ? (
        <EmptyState
          title="Aucun message"
          description="Utilisez le bouton « Nouveau message » pour écrire à l'équipe U.E.M. ou à un membre."
        />
      ) : (
        <div className="divide-y divide-slate-200 border border-slate-200 bg-white">
          {messages.map((m) => (
            <article key={m.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className={`font-display text-base ${m.read ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}>
                    {m.subject}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    De : {m.senderName} · Destinataire : <span className="font-mono">{m.recipientId}</span> · {formatTimestamp(m.createdAt)}
                  </p>
                </div>
                {!m.read && (m.recipientId === firebaseUser?.uid || isHRRole(profile?.role)) && (
                  <button
                    type="button"
                    onClick={() => void markRead(m)}
                    className="text-xs font-semibold text-[#088A26] hover:underline"
                  >
                    Marquer comme lu
                  </button>
                )}
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {m.body}
              </p>
            </article>
          ))}
        </div>
      )}

      <ModalDialog open={composeOpen} title="Envoyer un message interne" onClose={() => setComposeOpen(false)}>
        <form onSubmit={sendMessage} className="space-y-4">
          <Field label="Identifiant du destinataire (UEM_DIRECTION pour l'équipe U.E.M.)" required>
            <input required value={recipientId} onChange={(e) => setRecipientId(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Objet" required>
            <input required value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Message" required>
            <textarea required rows={4} value={body} onChange={(e) => setBody(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setComposeOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={primaryBtnClass}>Envoyer</button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={notifOpen} title="Envoyer une notification" onClose={() => setNotifOpen(false)}>
        <form onSubmit={handleSendNotif} className="space-y-4">
          <Field label="UID du destinataire" required>
            <input required value={notifRecipient} onChange={(e) => setNotifRecipient(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Titre" required>
            <input required value={notifTitle} onChange={(e) => setNotifTitle(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Contenu" required>
            <textarea required rows={3} value={notifBody} onChange={(e) => setNotifBody(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={() => setNotifOpen(false)} className={secondaryBtnClass}>Annuler</button>
            <button type="submit" className={greenBtnClass}>Envoyer</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
