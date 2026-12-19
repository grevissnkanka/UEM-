import React from 'react';
import { OFFICIAL_LOGO_PATH } from '../types/uem';

interface UemLogoProps {
  logoDataUrl?: string;
  height?: number;
  /** Kept for backwards compatibility if a caller passes size */
  size?: number;
  className?: string;
}

/**
 * Displays the intact, unedited official U.E.M. logo lockup.
 * For the bundled 1024x1024 official PNG, frames tightly around its
 * ink bounding box (x:165..883, y:332..600) so the logo stays sharp
 * and free of blank margin padding without mutating the source asset.
 */
export const UemLogo: React.FC<UemLogoProps> = ({
  logoDataUrl,
  height,
  size,
  className = '',
}) => {
  const src = logoDataUrl && logoDataUrl.trim().length > 0 ? logoDataUrl : OFFICIAL_LOGO_PATH;
  const h = height ?? size ?? 40;

  if (src === OFFICIAL_LOGO_PATH) {
    // Source dimensions: 1024x1024, tight box: left 165, top 332, width 718, height 268
    const boxRatio = 718 / 268;
    const width = Math.round(h * boxRatio);
    return (
      <div
        className={`relative shrink-0 overflow-hidden bg-white ${className}`}
        style={{ width, height: h }}
      >
        <img
          src={OFFICIAL_LOGO_PATH}
          alt="U.E.M. — Unité d'Emploi Médical"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute max-w-none select-none"
          style={{
            width: `${(1024 / 718) * 100}%`,
            height: `${(1024 / 268) * 100}%`,
            left: `${-(165 / 718) * 100}%`,
            top: `${-(332 / 268) * 100}%`,
          }}
        />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="U.E.M. — Unité d'Emploi Médical"
      referrerPolicy="no-referrer"
      className={`shrink-0 object-contain ${className}`}
      style={{ height: h, width: 'auto' }}
    />
  );
};
