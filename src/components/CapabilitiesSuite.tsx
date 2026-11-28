import { useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  CheckCircle2,
  FileSearch,
  GitCompare,
  Layers,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import {
  AUDIT_FINDINGS,
  CITATION_SOURCES,
  COMPETITOR_ROWS,
  OPTIMIZATION_TASKS,
  PLATFORM_METRICS,
} from '../types/admin';
import { trackEvent } from '../lib/analytics';
import { TrustIndicators } from './TrustIndicators';

interface CapabilitiesSuiteProps {
  onStartFree: (sourceSection: string) => void;
  onRunAudit: (sourceSection: string) => void;
  onJumpToDemo: (tab: 'visibility' | 'citations' | 'competitors' | 'audit' | 'optimization' | 'report') => void;
}

export function CapabilitiesSuite({
  onStartFree,
  onRunAudit,
  onJumpToDemo,
}: CapabilitiesSuiteProps) {
  const [timeframe, setTimeframe] = useState<'30d' | '90d' | '6m'>('90d');

  const multiplier = timeframe === '30d' ? 0.45 : timeframe === '90d' ? 1 : 1.75;

  return (
    <div id="platform" className="bg-white text-slate-900">
      {/* Section 4 — AI Visibility Intelligence */}
      <section className="py-20 lg:py-24 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                <BarChart2 className="w-4 h-4" />
                <span>AI Visibility Intelligence</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
                Measure how often AI platforms mention and recommend your brand.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Configure your domain, industry, and buyer prompts, then measure brand mentions,
                top recommendation rates, and visibility history across up to 8 AI engines—ChatGPT,
                Perplexity, Claude, Gemini, AI Overviews, Copilot, Grok, and DeepSeek.
              </p>
              <div className="space-y-2.5 text-sm text-slate-700 pt-1">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Guided Workspace Setup for domain, competitors, and buyer prompts</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Compare engine-by-engine coverage side by side</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  <span>Track live visibility history without manual spreadsheets</span>
                </div>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'visibility_intelligence',
                      label: 'See Your AI Visibility',
                    });
                    onStartFree('visibility_intelligence');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1224] hover:bg-[#111A36] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>See Your AI Visibility</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#0B1224] text-slate-100 border border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="text-sm font-semibold text-white">Platform Visibility Comparison</div>
                  <div className="text-xs text-slate-400">Sample brand: Kestrel Billing · Demonstration Data</div>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#060B19] border border-slate-800 rounded-lg">
                  {(['30d', '90d', '6m'] as const).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        timeframe === tf
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {Object.values(PLATFORM_METRICS).map((platform) => (
                  <div
                    key={platform.id}
                    className="bg-[#060B19] border border-slate-800/90 rounded-lg p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display font-semibold text-sm text-white">
                          {platform.name}
                        </div>
                        <div className="text-[11px] text-slate-500">{platform.provider}</div>
                      </div>
                      <span className="font-mono text-xs text-teal-400 tabular-nums">
                        {platform.delta}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between pt-1">
                      <div>
                        <div className="text-[10px] text-slate-400">Visibility</div>
                        <div className="font-mono text-lg font-semibold text-white tabular-nums">
                          {platform.visibilityPct}%
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400">Mentions</div>
                        <div className="font-mono text-xs font-semibold text-slate-200 tabular-nums">
                          {Math.round(platform.mentionCount * multiplier)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400">Top Rec</div>
                        <div className="font-mono text-xs font-semibold text-blue-400 tabular-nums">
                          {platform.topRecommendationRate}%
                        </div>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        style={{ width: `${platform.visibilityPct}%` }}
                        className="h-full rounded-full bg-blue-500 transition-all duration-300"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 5 — Competitor Intelligence */}
      <section className="bg-slate-50 py-20 lg:py-24 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 order-2 lg:order-1 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">
                  Competitor Share of AI Recommendations
                </span>
                <span className="text-xs text-slate-500">Demonstration Data</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-3 px-5">Brand</th>
                      <th className="py-3 px-4 text-right">Mention Share</th>
                      <th className="py-3 px-4 text-right">Rec Share</th>
                      <th className="py-3 px-4 text-right">Avg Position</th>
                      <th className="py-3 px-5 text-right">Citations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {COMPETITOR_ROWS.all.map((row) => (
                      <tr
                        key={row.domain}
                        className={row.isOwnBrand ? 'bg-blue-50/70' : 'hover:bg-slate-50'}
                      >
                        <td className="py-3.5 px-5">
                          <div className="font-semibold text-slate-900">
                            {row.brand}
                            {row.isOwnBrand && (
                              <span className="ml-2 text-xs font-medium text-blue-700">(Your Brand)</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{row.domain}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                          {row.mentionShare}%
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800">
                          {row.recommendationShare}%
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          #{row.avgPosition.toFixed(1)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-700">
                          {row.citationCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 order-1 lg:order-2 space-y-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                <GitCompare className="w-4 h-4" />
                <span>Competitor Intelligence</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
                See which competitors AI recommends instead of you.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Identify the exact competitors appearing in commercial buyer prompts, track their
                recommendation frequency, and inspect why AI models cite their pages ahead of yours.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'competitor_intelligence',
                      label: 'Compare Your Competitors',
                    });
                    onJumpToDemo('competitors');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Compare Your Competitors</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 6 — Citation Intelligence */}
      <section className="py-20 lg:py-24 border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-teal-700">
                <Link2 className="w-4 h-4" />
                <span>Citation Intelligence</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
                Uncover where AI answers get their information.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                AI assistants rely on authoritative third-party reviews, technical docs, and
                industry research to justify recommendations. AEOBeacon maps every cited source and
                flags high-frequency pages that mention competitors while omitting your brand.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'citation_intelligence',
                      label: 'Discover Citation Opportunities',
                    });
                    onJumpToDemo('citations');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B1224] hover:bg-[#111A36] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Discover Citation Opportunities</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {CITATION_SOURCES.slice(0, 4).map((source) => (
                <div
                  key={source.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <span>{source.domain}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs font-medium text-slate-500">{source.category}</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{source.opportunityNote}</p>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {source.frequency} citations
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        source.mentionsYourBrand ? 'text-teal-700' : 'text-amber-700'
                      }`}
                    >
                      {source.mentionsYourBrand ? 'Includes Your Brand' : 'Citation Opportunity'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 7 — Website AEO Audit & Section 8 — Optimization Centre */}
      <section className="bg-slate-50 py-20 lg:py-24 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20">
          {/* Website AEO Audit */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                <FileSearch className="w-4 h-4" />
                <span>Website AEO Audit</span>
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
                Audit technical readiness, structured data, and answer clarity.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                Start with a live free Website AEO Audit inspecting production{' '}
                <span className="font-mono text-xs">/robots.txt</span> AI crawler rules, JSON-LD
                structured data, canonical consistency, and{' '}
                <span className="font-mono text-xs">/sitemap.xml</span>—every flagged issue creates
                a structured fix inside your workspace Tasks pipeline.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700 pt-1">
                <div className="p-3 bg-white border border-slate-200 rounded-lg">
                  <div className="font-semibold text-slate-900">Free Live Audit</div>
                  <div className="text-slate-500 mt-0.5">Live robots.txt, JSON-LD &amp; HTML checks</div>
                </div>
                <div className="p-3 bg-white border border-slate-200 rounded-lg">
                  <div className="font-semibold text-slate-900">Full Workspace ($38/mo)</div>
                  <div className="text-slate-500 mt-0.5">8-LLM scans, Tasks pipeline &amp; CSV reports</div>
                </div>
              </div>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'website_aeo_audit',
                      label: 'Run a Free Website Audit',
                    });
                    onRunAudit('website_aeo_audit');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Run a Free Website Audit</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <span className="text-xs text-slate-500">
                  Instant check · Includes copy-ready fix checklist
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">
                  Example Website Audit Findings
                </span>
                <span className="text-xs text-slate-500">kestrelbilling.com · Sample Audit</span>
              </div>
              <TrustIndicators variant="light" />
              {AUDIT_FINDINGS.map((finding) => (
                <div key={finding.id} className="p-5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">{finding.category}</span>
                      <span>·</span>
                      <span className="font-mono">{finding.affectedUrl}</span>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        finding.severity === 'High'
                          ? 'text-red-700'
                          : finding.severity === 'Medium'
                          ? 'text-amber-700'
                          : 'text-teal-700'
                      }`}
                    >
                      {finding.severity === 'Pass' ? 'Verified Pass' : `${finding.severity} Priority`}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{finding.title}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{finding.remediation}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Section 8 — Optimization Centre & Section 9 — Reporting */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 pt-6 border-t border-slate-200">
            {/* Optimization Tasks */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                  <Layers className="w-4 h-4" />
                  <span>Tasks Pipeline</span>
                </div>
                <h3 className="font-display text-2xl font-bold text-slate-950">
                  Turn audit findings into verifiable tasks.
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Every detected gap becomes a structured task moving cleanly from Detected through
                  Reviewed, Approved, Completed, and Verified.
                </p>
              </div>
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {OPTIMIZATION_TASKS.slice(0, 3).map((task) => (
                  <div key={task.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{task.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {task.category} · Est. {task.effort}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
                      {task.stage}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Reporting & Exports */}
            <div className="bg-[#0B1224] text-slate-100 border border-slate-800 rounded-xl p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-teal-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Reports &amp; CSV Exports</span>
                </div>
                <h3 className="font-display text-2xl font-bold text-white">
                  Live executive summaries with instant CSV export.
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Combine AI visibility snapshots, prompt outcomes, competitor share, and verified
                  tasks into downloadable CSV reports saved in your workspace.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="bg-[#060B19] border border-slate-800 rounded-lg p-3.5 flex sm:block items-center justify-between">
                  <div className="text-xs sm:text-[11px] text-slate-400">Visibility Baseline</div>
                  <div className="text-right sm:text-left">
                    <div className="font-mono text-lg font-semibold text-white tabular-nums sm:mt-1">
                      47%
                    </div>
                    <div className="text-[11px] text-teal-400 mt-0.5">Sample Q4 avg</div>
                  </div>
                </div>
                <div className="bg-[#060B19] border border-slate-800 rounded-lg p-3.5 flex sm:block items-center justify-between">
                  <div className="text-xs sm:text-[11px] text-slate-400">Cited Domains</div>
                  <div className="text-right sm:text-left">
                    <div className="font-mono text-lg font-semibold text-white tabular-nums sm:mt-1">
                      89
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">Across 8 LLMs</div>
                  </div>
                </div>
                <div className="bg-[#060B19] border border-slate-800 rounded-lg p-3.5 flex sm:block items-center justify-between">
                  <div className="text-xs sm:text-[11px] text-slate-400">Actions Verified</div>
                  <div className="text-right sm:text-left">
                    <div className="font-mono text-lg font-semibold text-white tabular-nums sm:mt-1">
                      12
                    </div>
                    <div className="text-[11px] text-blue-400 mt-0.5">Audit tasks</div>
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    trackEvent('section_conversion', {
                      section: 'reporting_analytics',
                      label: 'Explore Sample Report',
                    });
                    onJumpToDemo('report');
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-300 hover:text-teal-200 cursor-pointer"
                >
                  <span>Explore Sample Executive Report</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
