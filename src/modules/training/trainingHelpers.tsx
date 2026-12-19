import React from 'react';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../../lib/firebase';
import { TRAINING_STATUS_LABELS, trainingStatusColor } from '../../types/training';

export const TrainingStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const label = TRAINING_STATUS_LABELS[status] || status;
  const cls = trainingStatusColor(status);
  return <span className={`text-xs font-semibold ${cls}`}>{label}</span>;
};

export async function uploadTrainingFile(
  file: File,
  folder: 'training_resources' | 'trainers' | 'training_registrations',
  ownerUid: string,
  maxMb = 10
): Promise<{ url?: string; error?: string }> {
  if (file.size > maxMb * 1024 * 1024) {
    return { error: `Fichier trop volumineux (maximum ${maxMb} Mo).` };
  }
  const allowed = /\.(pdf|png|jpe?g|webp|gif|doc|docx|ppt|pptx|xls|xlsx|mp4|webm)$/i;
  if (!allowed.test(file.name)) {
    return {
      error: 'Formats acceptés : PDF, image (JPG/PNG/WEBP), Word, PowerPoint, Excel ou vidéo (MP4/WEBM).',
    };
  }
  try {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const path = `${folder}/${ownerUid}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, path);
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

export function getTrainingErrorMessage(error: unknown, fallback = "Une erreur s'est produite."): string {
  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      return error.message || fallback;
    }
  }
  return fallback;
}
