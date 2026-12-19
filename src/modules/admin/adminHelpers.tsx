import React from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, newDocId, storage } from '../../lib/firebase';
import { logAudit } from '../../lib/audit';
import { sendNotification } from '../../lib/notifications';
import { escapeHtml, printOfficialDocument } from '../../lib/printUtils';
import {
  ADMIN_STATUS_LABELS,
  adminStatusColor,
  type AdministrativeNotificationDoc,
} from '../../types/admin';
import type { UserRole } from '../../types/uem';

export const AdminStatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`text-xs font-semibold ${adminStatusColor(status)}`}>
    {ADMIN_STATUS_LABELS[status] || status}
  </span>
);

export async function uploadAdminFile(
  file: File,
  folder:
    | 'admin_documents'
    | 'contracts'
    | 'partners'
    | 'incoming_mail'
    | 'outgoing_mail'
    | 'administrative_tasks'
    | 'administrative_meetings',
  ownerUid: string,
  maxMb = 10
): Promise<{ url?: string; error?: string }> {
  if (file.size > maxMb * 1024 * 1024) {
    return { error: `Fichier trop volumineux (maximum ${maxMb} Mo).` };
  }
  const allowed = /\.(pdf|png|jpe?g|webp|doc|docx|xls|xlsx|ppt|pptx)$/i;
  if (!allowed.test(file.name)) {
    return {
      error: 'Formats acceptés : PDF, image (JPG/PNG/WEBP), Word, Excel ou PowerPoint.',
    };
  }
  try {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const storageRef = ref(storage, `${folder}/${ownerUid}/${Date.now()}_${safeName}`);
    await uploadBytes(storageRef, file);
    const url = await getDownloadURL(storageRef);
    return { url };
  } catch {
    return {
      error:
        "Téléversement Storage indisponible (vérifiez l'activation de Firebase Storage et la publication de storage.rules). Vous pouvez saisir un lien HTTPS ou une référence manuellement.",
    };
  }
}

export async function logAdminAudit(payload: {
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'audit_logs', newDocId('aud')), {
      actorId: payload.actorId.slice(0, 128),
      actorName: payload.actorName.slice(0, 120),
      actorRole: payload.actorRole.slice(0, 60),
      action: payload.action.slice(0, 120),
      targetCollection: payload.targetCollection.slice(0, 80),
      targetId: payload.targetId.slice(0, 128),
      summary: payload.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
    // Mirror to legacy auditLogs for unified direction supervision
    await logAudit({
      actorId: payload.actorId,
      actorRole: payload.actorRole,
      action: payload.action,
      targetCollection: payload.targetCollection,
      targetId: payload.targetId,
      summary: payload.summary,
    });
  } catch {
    // Non-blocking audit mirror
  }
}

export async function sendAdminNotification(payload: {
  recipientId: string;
  senderId: string;
  eventType: AdministrativeNotificationDoc['eventType'];
  title: string;
  body: string;
}): Promise<void> {
  if (!payload.recipientId || !payload.senderId) return;
  try {
    await setDoc(doc(db, 'administrative_notifications', newDocId('anot')), {
      recipientId: payload.recipientId.slice(0, 128),
      senderId: payload.senderId.slice(0, 128),
      eventType: payload.eventType,
      title: payload.title.trim().slice(0, 140),
      body: payload.body.trim().slice(0, 600),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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

/**
 * Generates a professional printable PDF document with blank signature zones.
 * NEVER fabricates a signature, stamp, or external legal validation.
 */
export function printAdminPdf(opts: {
  title: string;
  reference: string;
  subtitle?: string;
  date?: string;
  bodyText: string;
  leftSignerLabel?: string;
  rightSignerLabel?: string;
  disclaimer?: string;
}): void {
  const html = `
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:14px;">
      <div>
        <h1>${escapeHtml(opts.title)}</h1>
        ${opts.subtitle ? `<p class="sub" style="margin-bottom:0;">${escapeHtml(opts.subtitle)}</p>` : ''}
      </div>
      <div style="text-align:right;font-size:11px;color:#475569;">
        <div><strong>Réf. :</strong> ${escapeHtml(opts.reference)}</div>
        <div><strong>Date :</strong> ${escapeHtml(opts.date || new Date().toLocaleDateString('fr-FR'))}</div>
      </div>
    </div>
    <div class="block" style="margin-top:12px;">
      <p style="font-size:12px;line-height:1.65;white-space:pre-wrap;">${escapeHtml(opts.bodyText)}</p>
    </div>
    <div class="sig" style="margin-top:52px;">
      <div>${escapeHtml(opts.leftSignerLabel || 'Signature — Partie concernée')}<br/><span style="font-size:10px;color:#64748b;">(Espace réservé à la signature manuscrite)</span></div>
      <div>${escapeHtml(opts.rightSignerLabel || "Signature — Direction U.E.M.")}<br/><span style="font-size:10px;color:#64748b;">(Espace réservé à la signature manuscrite)</span></div>
    </div>
    <p style="margin-top:18px;font-size:10px;color:#64748b;text-align:center;">
      ${escapeHtml(opts.disclaimer || "Document préparé via la plateforme administrative U.E.M. — aucune signature ou cachet n'est généré automatiquement.")}
    </p>
  `;
  printOfficialDocument(`${opts.title} - ${opts.reference}`, html);
}
