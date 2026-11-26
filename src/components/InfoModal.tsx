import { X } from 'lucide-react';
import { INFO_MODALS } from '../data/demoData';

interface InfoModalProps {
  modalKey: 'docs' | 'privacy' | 'terms' | 'refund' | 'contact' | null;
  onClose: () => void;
}

export function InfoModal({ modalKey, onClose }: InfoModalProps) {
  if (!modalKey) return null;
  const content = INFO_MODALS[modalKey];
  if (!content) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg bg-[#0B1224] text-slate-100 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 bg-[#0E1730] flex items-center justify-between gap-4">
          <h2 id="info-modal-title" className="font-display text-lg font-bold text-white">
            {content.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          <p className="text-sm text-slate-300">{content.subtitle}</p>
          <div className="space-y-4">
            {content.sections.map((sec) => (
              <div key={sec.heading} className="space-y-1 border-t border-slate-800/80 pt-3">
                <h3 className="text-sm font-semibold text-white">{sec.heading}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{sec.body}</p>
              </div>
            ))}
          </div>
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
