import React from 'react';
import { X } from 'lucide-react';
import { STATUS_LABELS, statusColorClass } from '../../lib/permissions';

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="mb-6 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
    <div>
      <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
        {title}
      </h2>
      {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const StatusText: React.FC<{ status: string }> = ({ status }) => (
  <span className={`text-xs font-semibold ${statusColorClass(status)}`}>
    {STATUS_LABELS[status] || status}
  </span>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <p className="font-display text-base font-semibold text-slate-900">{title}</p>
    <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{description}</p>
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export const LoadingRows: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-2 border border-slate-200 bg-white p-4">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-9 animate-pulse bg-slate-100" />
    ))}
  </div>
);

export const ModalDialog: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-slate-200 bg-white">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <h3 className="font-display text-lg font-semibold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1 text-slate-500 transition-colors hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export const Field: React.FC<{
  label: string;
  required?: boolean;
  children: React.ReactNode;
}> = ({ label, required, children }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-medium text-slate-700">
      {label}
      {required && <span className="ml-1 text-[#B42318]">*</span>}
    </span>
    {children}
  </label>
);

export const inputClass =
  'w-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2567E8] focus:outline-none focus:ring-2 focus:ring-[#2567E8]/20';

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 bg-[#2567E8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1A4EC2] disabled:opacity-50 whitespace-nowrap shrink-0';

export const greenBtnClass =
  'inline-flex items-center justify-center gap-2 bg-[#088A26] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#066E1E] disabled:opacity-50 whitespace-nowrap shrink-0';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0';
