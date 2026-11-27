import { useEffect } from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  variant?: 'success' | 'info';
}

interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const isInfo = toast.variant === 'info';

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto w-full sm:w-96 rounded-xl bg-[#0B1224]/95 backdrop-blur-md border border-teal-500/45 shadow-[0_18px_45px_rgba(2,6,23,0.75)] p-4 flex items-start gap-3 text-slate-100 transition-all"
    >
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
          isInfo
            ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
            : 'bg-teal-500/15 text-teal-300 border border-teal-500/30'
        }`}
      >
        {isInfo ? <Info className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="font-display text-sm font-semibold text-white leading-snug">
          {toast.title}
        </div>
        {toast.message && (
          <p className="text-xs text-slate-300 leading-relaxed">{toast.message}</p>
        )}
      </div>

      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="w-6 h-6 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed top-4 right-4 left-4 sm:left-auto z-[100] flex flex-col items-end gap-2.5">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
