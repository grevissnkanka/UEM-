import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, newDocId } from './firebase';

export async function sendNotification(payload: {
  recipientId: string;
  senderId: string;
  title: string;
  body: string;
}): Promise<void> {
  if (!payload.recipientId || !payload.senderId) return;
  try {
    const id = newDocId('notif');
    await setDoc(doc(db, 'notifications', id), {
      recipientId: payload.recipientId.slice(0, 128),
      senderId: payload.senderId.slice(0, 128),
      title: payload.title.trim().slice(0, 140),
      body: payload.body.trim().slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking: notification delivery must not fail the primary business action.
  }
}

export async function sendTrainingNotification(payload: {
  recipientId: string;
  senderId: string;
  programId?: string;
  eventType:
    | 'publication_formation'
    | 'ouverture_inscriptions'
    | 'confirmation_inscription'
    | 'decision_dossier'
    | 'modification_calendrier'
    | 'rappel_seance'
    | 'absence_enregistree'
    | 'publication_resultats'
    | 'fin_formation'
    | 'attestation_disponible'
    | 'difficulte_pedagogique'
    | 'general';
  title: string;
  body: string;
}): Promise<void> {
  if (!payload.recipientId || !payload.senderId) return;
  try {
    const id = newDocId('tnotif');
    await setDoc(doc(db, 'training_notifications', id), {
      recipientId: payload.recipientId.slice(0, 128),
      senderId: payload.senderId.slice(0, 128),
      programId: (payload.programId || '').slice(0, 128),
      eventType: payload.eventType,
      title: payload.title.trim().slice(0, 140),
      body: payload.body.trim().slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Also mirror to general notifications for unified visibility
    await sendNotification({
      recipientId: payload.recipientId,
      senderId: payload.senderId,
      title: payload.title,
      body: payload.body,
    });
  } catch {
    // Non-blocking
  }
}

