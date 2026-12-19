import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, newDocId, OperationType } from './firebase';
import type { UserRole } from '../types/uem';

export async function logAudit(params: {
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const id = newDocId('log');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorId: params.actorId,
      actorRole: params.actorRole,
      action: params.action.slice(0, 120),
      targetCollection: params.targetCollection.slice(0, 80),
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function sendNotification(params: {
  recipientId: string;
  senderId: string;
  title: string;
  body: string;
}): Promise<void> {
  const id = newDocId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      recipientId: params.recipientId,
      senderId: params.senderId,
      title: params.title.slice(0, 140),
      body: params.body.slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Notifications are restricted to staff senders; surface cleanly if triggered by unauthorized role.
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}
