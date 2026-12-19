import React, { useEffect } from 'react';
import { UemLogo } from './UemLogo';
import { UEM_IDENTITY } from '../types/uem';

interface SplashScreenProps {
  logoDataUrl?: string;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ logoDataUrl, onFinish }) => {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = prefersReduced ? 250 : 1200;
    const timer = window.setTimeout(onFinish, delay);
    return () => window.clearTimeout(timer);
  }, [onFinish]);

  return (
    <div
      onClick={onFinish}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onFinish();
      }}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-white px-6 text-center"
    >
      <div className="flex flex-col items-center">
        <UemLogo logoDataUrl={logoDataUrl} height={112} className="max-w-[90vw]" />
        <div className="mt-8 h-1 w-40 overflow-hidden bg-slate-100">
          <div
            className="h-full w-full animate-pulse"
            style={{ background: 'linear-gradient(90deg, #09CE33 0%, #528EFF 100%)' }}
          />
        </div>
        <p className="mt-4 text-xs text-slate-500">
          {UEM_IDENTITY.location}
        </p>
      </div>
    </div>
  );
};
