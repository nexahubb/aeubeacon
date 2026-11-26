import { ShieldCheck, Award, Radio } from 'lucide-react';

interface TrustIndicatorsProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  technicalStatus?: string;
  citationStatus?: string;
  reachStatus?: string;
}

export function TrustIndicators({
  variant = 'dark',
  compact = false,
  technicalStatus = 'Verified Checks',
  citationStatus = 'Source Mapped',
  reachStatus = '8 LLMs Covered',
}: TrustIndicatorsProps) {
  const isLight = variant === 'light';

  const items = [
    {
      label: 'Technical Health',
      status: technicalStatus,
      detail: 'Robots, canonicals & JSON-LD schema',
      icon: ShieldCheck,
      accent: isLight ? 'text-teal-700' : 'text-teal-400',
    },
    {
      label: 'Citation Authority',
      status: citationStatus,
      detail: 'Third-party & first-party source parity',
      icon: Award,
      accent: isLight ? 'text-blue-700' : 'text-blue-400',
    },
    {
      label: 'AI Reach',
      status: reachStatus,
      detail: 'ChatGPT, Perplexity, Claude, Gemini & more',
      icon: Radio,
      accent: isLight ? 'text-indigo-700' : 'text-indigo-400',
    },
  ];

  return (
    <div
      aria-label="Audit trust indicators"
      className={`grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x ${
        isLight
          ? 'divide-slate-200 bg-slate-50/80 border-b border-slate-200'
          : 'divide-slate-800 bg-[#080E1D] border border-slate-800 rounded-lg'
      }`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className={`${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'} flex items-start gap-2.5`}
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${item.accent}`} aria-hidden="true" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {item.label}
                </span>
                <span className={`text-[11px] font-medium whitespace-nowrap ${item.accent}`}>
                  {item.status}
                </span>
              </div>
              {!compact && (
                <p
                  className={`text-[11px] mt-0.5 leading-snug ${
                    isLight ? 'text-slate-600' : 'text-slate-400'
                  }`}
                >
                  {item.detail}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
