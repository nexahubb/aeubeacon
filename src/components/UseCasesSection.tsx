import { useState } from 'react';
import { INDUSTRY_USE_CASES } from '../data/demoData';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { trackEvent } from '../lib/analytics';

interface UseCasesSectionProps {
  onStartFree: (sourceSection: string) => void;
}

export function UseCasesSection({ onStartFree }: UseCasesSectionProps) {
  const [selectedId, setSelectedId] = useState(INDUSTRY_USE_CASES[0].id);
  const current = INDUSTRY_USE_CASES.find((u) => u.id === selectedId) ?? INDUSTRY_USE_CASES[0];

  return (
    <section className="bg-white text-slate-900 py-20 lg:py-24 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-3 mb-12">
          <p className="text-sm font-semibold text-blue-700">Industry Use Cases</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
            Built for teams whose buyers ask AI before they click.
          </h2>
          <p className="text-base text-slate-600 leading-relaxed">
            Explore how organizations across software, commerce, advisory services, and multi-client
            agencies apply AEOBeacon to monitor and strengthen AI discoverability.
          </p>
        </div>

        {/* Industry Selector Tabs */}
        <div
          role="tablist"
          aria-label="Industry use cases"
          className="flex flex-wrap gap-2 mb-8"
        >
          {INDUSTRY_USE_CASES.map((item) => {
            const active = item.id === current.id;
            return (
              <button
                key={item.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  trackEvent('interactive_demo_action', {
                    section: 'industry_use_cases',
                    label: item.id,
                  });
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0B1224] text-white border-[#0B1224]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {item.name}
              </button>
            );
          })}
        </div>

        {/* Selected Use Case Detail */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 bg-slate-50 border border-slate-200 rounded-xl p-6 sm:p-8 items-start">
          <div className="lg:col-span-7 space-y-5">
            <div className="text-xs font-semibold text-blue-700">
              {current.name} · {current.audience}
            </div>
            <h3 className="font-display text-2xl font-bold text-slate-950">
              {current.challenge}
            </h3>
            <p className="text-base text-slate-600 leading-relaxed">{current.workflow}</p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  trackEvent('section_conversion', {
                    section: 'industry_use_cases',
                    label: `Start Free (${current.name})`,
                  });
                  onStartFree(`use_case_${current.id}`);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Explore for {current.name}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="text-xs font-semibold text-slate-500">
              Example Buyer Prompts Tracked
            </div>
            <div className="space-y-3">
              {current.examplePrompts.map((prompt) => (
                <div
                  key={prompt}
                  className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800"
                >
                  {prompt}
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-teal-700 pt-1">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Tracks brand mentions, citations, and competitor share across every prompt.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
