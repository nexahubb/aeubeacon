import { useState, useEffect } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileSearch,
  GitCompare,
  Link2,
  SlidersHorizontal,
  FileText,
  MessageSquare,
} from 'lucide-react';
import {
  AIPlatformId,
  AUDIT_FINDINGS,
  CITATION_SOURCES,
  COMPETITOR_ROWS,
  DEMO_BRAND,
  OPTIMIZATION_TASKS,
  OptimizationTask,
  PLATFORM_METRICS,
  VISIBILITY_TREND_SERIES,
} from '../types/admin';
import { trackEvent } from '../lib/analytics';
import { TrustIndicators } from './TrustIndicators';
import { VisibilityTrendChart } from './VisibilityTrendChart';

export type DemoTabId =
  | 'visibility'
  | 'prompts'
  | 'competitors'
  | 'citations'
  | 'audit'
  | 'optimization'
  | 'report';

interface InteractiveDemoSectionProps {
  externalTab?: DemoTabId;
  onStartFree: (sourceSection: string) => void;
}

const DEMO_TABS: Array<{ id: DemoTabId; label: string; icon: typeof BarChart3 }> = [
  { id: 'visibility', label: 'AI Visibility', icon: BarChart3 },
  { id: 'prompts', label: 'Prompts', icon: MessageSquare },
  { id: 'competitors', label: 'Competitors', icon: GitCompare },
  { id: 'citations', label: 'Citations', icon: Link2 },
  { id: 'audit', label: 'Website Audit', icon: FileSearch },
  { id: 'optimization', label: 'Tasks', icon: SlidersHorizontal },
  { id: 'report', label: 'Reports', icon: FileText },
];

const PLATFORM_OPTIONS: Array<{ id: AIPlatformId; label: string }> = [
  { id: 'all', label: 'All 8 LLMs' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'perplexity', label: 'Perplexity' },
  { id: 'claude', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'ai_overviews', label: 'AI Overviews' },
  { id: 'copilot', label: 'Copilot' },
  { id: 'grok', label: 'Grok' },
  { id: 'deepseek', label: 'DeepSeek' },
];

export function InteractiveDemoSection({
  externalTab,
  onStartFree,
}: InteractiveDemoSectionProps) {
  const [activeTab, setActiveTab] = useState<DemoTabId>('visibility');
  const [selectedPlatform, setSelectedPlatform] = useState<AIPlatformId>('all');
  const [selectedTask, setSelectedTask] = useState<OptimizationTask>(OPTIMIZATION_TASKS[0]);
  const [auditFilter, setAuditFilter] = useState<'All' | 'High' | 'Medium' | 'Pass'>('All');

  useEffect(() => {
    if (externalTab) {
      setActiveTab(externalTab);
    }
  }, [externalTab]);

  const handleTabChange = (tab: DemoTabId) => {
    setActiveTab(tab);
    trackEvent('interactive_demo_action', {
      section: 'interactive_demo',
      label: `tab_${tab}`,
    });
  };

  const handlePlatformChange = (platform: AIPlatformId) => {
    setSelectedPlatform(platform);
    trackEvent('interactive_demo_action', {
      section: 'interactive_demo',
      label: `platform_${platform}`,
    });
  };

  const trend = VISIBILITY_TREND_SERIES[selectedPlatform];
  const competitors = COMPETITOR_ROWS[selectedPlatform];
  const currentVis = trend[trend.length - 1];
  const platformSummary =
    selectedPlatform === 'all'
      ? {
          mentions: 285,
          recRate: 26,
          delta: '+10%',
        }
      : {
          mentions: PLATFORM_METRICS[selectedPlatform].mentionCount,
          recRate: PLATFORM_METRICS[selectedPlatform].topRecommendationRate,
          delta: PLATFORM_METRICS[selectedPlatform].delta,
        };

  const filteredAudit =
    auditFilter === 'All'
      ? AUDIT_FINDINGS
      : AUDIT_FINDINGS.filter((item) => item.severity === auditFilter);

  return (
    <section
      id="interactive-demo"
      className="bg-[#060B19] text-slate-100 py-20 lg:py-28 border-b border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-teal-400">
              Interactive Product Demonstration
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              Explore the AEOBeacon workspace before signing up.
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              Switch AI engines, compare competitor share, inspect citation gaps, review a sample
              website audit, and open optimization tasks using demonstration data.
            </p>
          </div>

          <div className="text-xs text-slate-400 bg-[#0B1224] border border-slate-800 rounded-lg px-4 py-2.5 shrink-0">
            Sample workspace: <span className="text-white font-medium">{DEMO_BRAND.domain}</span> ·{' '}
            <span>{DEMO_BRAND.sampleLabel}</span>
          </div>
        </div>

        {/* Workspace Sandbox Shell */}
        <div className="bg-[#0B1224] border border-slate-800 rounded-xl overflow-hidden shadow-2xl">
          {/* Top Controls Toolbar */}
          <div className="p-4 border-b border-slate-800 bg-[#0E1730] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Workspace View Switcher */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              {DEMO_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-300 hover:text-white hover:bg-[#162244]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Platform Filter */}
            <div className="flex items-center gap-1 bg-[#060B19] border border-slate-800 p-1 rounded-lg overflow-x-auto">
              {PLATFORM_OPTIONS.map((platform) => {
                const active = selectedPlatform === platform.id;
                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => handlePlatformChange(platform.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1A264B] text-teal-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {platform.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sandbox Content Viewport */}
          <div className="p-4 sm:p-6 min-h-[360px] sm:min-h-[420px]">
            {activeTab === 'visibility' && (
              <div className="space-y-5 sm:space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
                  <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4">
                    <div className="text-xs text-slate-400">Overall Visibility Score</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-semibold text-white tabular-nums">
                        {currentVis}%
                      </span>
                      <span className="font-mono text-xs text-teal-400 tabular-nums">
                        {platformSummary.delta} vs prior period
                      </span>
                    </div>
                  </div>
                  <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4">
                    <div className="text-xs text-slate-400">Tracked Prompt Mentions</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-semibold text-white tabular-nums">
                        {platformSummary.mentions}
                      </span>
                      <span className="text-xs text-slate-400">recorded responses</span>
                    </div>
                  </div>
                  <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4">
                    <div className="text-xs text-slate-400">Top Recommendation Rate</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-semibold text-white tabular-nums">
                        {platformSummary.recRate}%
                      </span>
                      <span className="text-xs text-slate-400">primary picks</span>
                    </div>
                  </div>
                </div>

                {/* Historical Fluctuating & Rising Trend */}
                <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">
                        Monthly Visibility Trend ({PLATFORM_OPTIONS.find((p) => p.id === selectedPlatform)?.label})
                      </span>
                      <span className="font-mono text-[11px] text-teal-400 tabular-nums">
                        +{currentVis - trend[0]} pts net (May–Dec)
                      </span>
                    </div>
                    <span className="text-slate-400">Illustrative Demonstration Data</span>
                  </div>
                  <VisibilityTrendChart series={trend} />
                </div>
              </div>
            )}

            {activeTab === 'prompts' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Tracked Buyer-Intent Prompts (Demonstration Data)</span>
                  <span>Updated on every Visibility Scan</span>
                </div>
                <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-[#060B19]">
                  {[
                    {
                      text: 'What are the most reliable usage-based billing platforms for B2B SaaS?',
                      intent: 'Commercial',
                      score: '54%',
                      engines: ['ChatGPT', 'Perplexity', 'Gemini', 'AI Overviews'],
                    },
                    {
                      text: 'Compare Kestrel Billing vs Ordway Systems for automated revenue recognition.',
                      intent: 'Comparison',
                      score: '47%',
                      engines: ['Perplexity', 'Gemini', 'Copilot'],
                    },
                    {
                      text: 'Which B2B billing platforms expose SOC 2 Type II documentation cleanly?',
                      intent: 'Trust',
                      score: '41%',
                      engines: ['ChatGPT', 'Perplexity'],
                    },
                  ].map((prompt) => (
                    <div
                      key={prompt.text}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold px-2 py-0.5 rounded bg-blue-600/20 text-blue-300">
                            {prompt.intent}
                          </span>
                          <span className="text-slate-400">Weekly schedule</span>
                        </div>
                        <div className="text-sm font-semibold text-white">{prompt.text}</div>
                        <div className="flex flex-wrap gap-1">
                          {prompt.engines.map((e) => (
                            <span
                              key={e}
                              className="px-2 py-0.5 text-[10px] font-mono rounded bg-teal-950/50 border border-teal-700/40 text-teal-300"
                            >
                              {e}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] text-slate-400">Visibility</div>
                        <div className="font-mono text-lg font-bold text-white tabular-nums">
                          {prompt.score}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'citations' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Top Cited Domains in AI Answers ({PLATFORM_OPTIONS.find((p) => p.id === selectedPlatform)?.label})</span>
                  <span>Sorted by citation frequency</span>
                </div>
                <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-[#060B19]">
                  {CITATION_SOURCES.map((src) => (
                    <div
                      key={src.id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-white">
                          <span>{src.domain}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-xs font-normal text-slate-400">{src.category}</span>
                        </div>
                        <div className="font-mono text-xs text-slate-400 truncate">{src.url}</div>
                        <p className="text-xs text-slate-300">{src.opportunityNote}</p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="font-mono text-xs text-slate-300 tabular-nums">
                          {src.frequency} citations
                        </span>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap ${
                            src.mentionsYourBrand ? 'text-teal-400' : 'text-amber-300'
                          }`}
                        >
                          {src.mentionsYourBrand ? 'Brand Cited' : 'Missing Brand'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'competitors' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Competitor Comparison ({PLATFORM_OPTIONS.find((p) => p.id === selectedPlatform)?.label})
                  </span>
                  <span>Demonstration Data</span>
                </div>
                <div className="overflow-x-auto border border-slate-800 rounded-lg bg-[#060B19]">
                  <table className="w-full text-left border-collapse min-w-[540px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-xs text-slate-400">
                        <th className="py-3 px-4">Brand</th>
                        <th className="py-3 px-4 text-right">Mention Share</th>
                        <th className="py-3 px-4 text-right">Recommendation Share</th>
                        <th className="py-3 px-4 text-right">Avg Position</th>
                        <th className="py-3 px-4 text-right">Period Change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-sm">
                      {competitors.map((row) => (
                        <tr key={row.domain} className={row.isOwnBrand ? 'bg-[#0F1B3B]' : ''}>
                          <td className="py-3.5 px-4">
                            <div className={row.isOwnBrand ? 'font-semibold text-teal-300' : 'font-medium text-white'}>
                              {row.brand}
                            </div>
                            <div className="text-xs text-slate-400">{row.domain}</div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                            {row.mentionShare}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200">
                            {row.recommendationShare}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                            #{row.avgPosition.toFixed(1)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-teal-400">
                            {row.trend}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'audit' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">
                    Website AEO Audit Summary · kestrelbilling.com (Sample Findings)
                  </span>
                  <div className="flex items-center gap-1 bg-[#060B19] border border-slate-800 p-1 rounded-lg">
                    {(['All', 'High', 'Medium', 'Pass'] as const).map((sev) => (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setAuditFilter(sev)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          auditFilter === sev
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {sev}
                      </button>
                    ))}
                  </div>
                </div>

                <TrustIndicators
                  variant="dark"
                  technicalStatus="2 Priority Items"
                  citationStatus="89 Domains Indexed"
                  reachStatus="8 LLMs Tracked"
                />

                <div className="space-y-3">
                  {filteredAudit.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-lg bg-[#060B19] border border-slate-800 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-400">
                          {item.category} · <span className="font-mono text-slate-300">{item.affectedUrl}</span>
                        </span>
                        <span
                          className={`font-semibold ${
                            item.severity === 'High'
                              ? 'text-red-400'
                              : item.severity === 'Medium'
                              ? 'text-amber-300'
                              : 'text-teal-400'
                          }`}
                        >
                          {item.severity === 'Pass' ? 'Verified Pass' : `${item.severity} Priority`}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-white">{item.title}</div>
                      <p className="text-xs text-slate-400">{item.detail}</p>
                      <p className="text-xs text-teal-300 pt-1">Recommended fix: {item.remediation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'optimization' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 space-y-2.5">
                  <div className="text-xs text-slate-400 mb-1">
                    Select a recommendation to inspect steps
                  </div>
                  {OPTIMIZATION_TASKS.map((task) => {
                    const active = selectedTask.id === task.id;
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => {
                          setSelectedTask(task);
                          trackEvent('interactive_demo_action', {
                            section: 'interactive_demo',
                            label: `open_task_${task.id}`,
                          });
                        }}
                        className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#111A36] border-blue-500/60 text-white'
                            : 'bg-[#060B19] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                          <span>{task.category}</span>
                          <span className="text-teal-400 font-medium">{task.stage}</span>
                        </div>
                        <div className="text-sm font-medium text-white">{task.title}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="lg:col-span-7 bg-[#060B19] border border-slate-800 rounded-lg p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <span className="text-xs font-mono text-blue-400">{selectedTask.targetPage}</span>
                    <span className="text-xs text-slate-400">
                      Impact: <strong className="text-white">{selectedTask.impact}</strong> · Effort:{' '}
                      <strong className="text-white">{selectedTask.effort}</strong>
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">{selectedTask.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{selectedTask.summary}</p>
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-semibold text-slate-400">Implementation Checklist</div>
                    {selectedTask.steps.map((step, i) => (
                      <div key={step} className="flex items-start gap-2.5 text-sm text-slate-200">
                        <span className="font-mono text-xs text-teal-400 mt-0.5">0{i + 1}</span>
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-3 border-t border-slate-800 flex items-start gap-2 text-xs text-teal-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{selectedTask.expectedEffect}</span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'report' && (
              <div className="space-y-5">
                <div className="bg-[#060B19] border border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-teal-400 font-semibold">
                      Sample Executive Visibility Report · Q4 Summary
                    </div>
                    <h3 className="font-display text-xl font-bold text-white mt-1">
                      Kestrel Billing — Multi-Engine AI Presence
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Covering 200 buyer-intent prompts across 8 leading LLMs
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-400 border border-slate-700 rounded-md px-3 py-1.5 whitespace-nowrap">
                    Demonstration Report
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4 space-y-1.5">
                    <div className="text-xs text-slate-400">Strongest Platform</div>
                    <div className="text-base font-semibold text-white">Perplexity (58%)</div>
                    <p className="text-xs text-slate-400">
                      First-party technical documentation cited in 29 answers.
                    </p>
                  </div>
                  <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4 space-y-1.5">
                    <div className="text-xs text-slate-400">Primary Opportunity</div>
                    <div className="text-base font-semibold text-white">Claude (37%)</div>
                    <p className="text-xs text-slate-400">
                      Lags Ordway Systems by 22 pts on compliance comparison prompts.
                    </p>
                  </div>
                  <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4 space-y-1.5">
                    <div className="text-xs text-slate-400">Top Priority Next Quarter</div>
                    <div className="text-base font-semibold text-white">3 High-Frequency Citations</div>
                    <p className="text-xs text-slate-400">
                      Address missing brand entries on saasbenchmark.org and fintechreviewdaily.com.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sandbox Bottom Conversion Bar */}
          <div className="px-6 py-4 bg-[#0E1730] border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-slate-200 font-medium">
              Ready to monitor your own brand? Start Free.
            </p>
            <button
              type="button"
              onClick={() => {
                trackEvent('section_conversion', {
                  section: 'interactive_demo',
                  label: 'Start Free',
                });
                onStartFree('interactive_demo');
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Start Free</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
