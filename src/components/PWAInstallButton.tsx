import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../lib/pwa';

interface PWAInstallButtonProps {
  variant?: 'light' | 'sidebar' | 'primary';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'light',
  label,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, inIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'sidebar'
      ? 'flex w-full items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#2567E8] border border-[#2567E8]/20 bg-[#EDF4FF] hover:bg-[#DCE9FF] transition-colors whitespace-nowrap shrink-0'
      : variant === 'primary'
      ? 'inline-flex items-center justify-center gap-2 bg-[#088A26] px-5 py-3 text-sm font-semibold text-white hover:bg-[#066E1E] transition-colors whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-2 border border-[#088A26]/40 bg-[#E8FCEC] px-4 py-3 text-sm font-semibold text-[#088A26] hover:bg-[#D5F7DC] transition-colors whitespace-nowrap shrink-0';

  const buttonText =
    label ||
    (isInstallable
      ? 'Installer sur Android / PC'
      : isIOS
      ? 'Installer sur iPhone'
      : isAndroid
      ? 'Installer sur Android'
      : "Installer l'application");

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) return;
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = () => {
    const url = window.location.origin;
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={baseClass}>
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{buttonText}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 shrink-0 text-[#088A26]" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Installer U.E.M. sur votre appareil
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inIframe && (
              <p className="mt-3 border border-[#2567E8]/30 bg-[#EDF4FF] px-3 py-2 text-xs text-[#1A4EC2]">
                Pour installer l&apos;application, ouvrez d&apos;abord l&apos;adresse publique directement dans <strong>Google Chrome</strong> (hors fenêtre d&apos;aperçu).
              </p>
            )}

            <div className="mt-4 space-y-4 text-sm text-slate-700">
              <div className="border-l-2 border-[#088A26] pl-3">
                <p className="font-semibold text-slate-900">Sur Android (Google Chrome)</p>
                <ol className="mt-1.5 space-y-1 text-xs text-slate-600">
                  <li>1. Ouvrez U.E.M. dans <strong>Chrome</strong>.</li>
                  <li>2. Appuyez sur le menu <strong>⋮</strong> (en haut à droite).</li>
                  <li>3. Choisissez <strong>« Installer l&apos;application »</strong> ou <strong>« Ajouter à l&apos;écran d&apos;accueil »</strong>.</li>
                  <li>4. Confirmez : l&apos;icône officielle U.E.M. apparaît sur votre téléphone.</li>
                </ol>
              </div>

              <div className="border-l-2 border-[#2567E8] pl-3">
                <p className="font-semibold text-slate-900">Sur iPhone / iPad (Safari)</p>
                <ol className="mt-1.5 space-y-1 text-xs text-slate-600">
                  <li>1. Appuyez sur le bouton <strong>Partager</strong> dans Safari.</li>
                  <li>2. Sélectionnez <strong>« Sur l&apos;écran d&apos;accueil »</strong> puis <strong>Ajouter</strong>.</li>
                </ol>
              </div>

              <div className="border-l-2 border-slate-300 pl-3">
                <p className="font-semibold text-slate-900">Sur ordinateur (Chrome / Edge)</p>
                <p className="mt-1 text-xs text-slate-600">
                  Cliquez sur l&apos;icône d&apos;installation dans la barre d&apos;adresse à droite du lien.
                </p>
              </div>

              <p className="text-[11px] text-slate-500">
                U.E.M. fonctionne en application web installable (PWA) : installation gratuite, sans fichier APK externe ni passage obligatoire par le Play Store.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex flex-1 items-center justify-center gap-1.5 border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#088A26]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Lien copié' : 'Copier le lien'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 bg-[#2567E8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1A4EC2]"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 border border-amber-700 bg-amber-600 px-3 py-2 text-xs font-medium text-white"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Mode hors ligne — Données en cache affichées.</span>
    </div>
  );
};
