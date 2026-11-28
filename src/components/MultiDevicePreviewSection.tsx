import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileSearch,
  GitCompare,
  Laptop,
  Link2,
  ListChecks,
  Monitor,
  Smartphone,
  Tablet,
  Wifi,
  Battery,
} from 'lucide-react';
import {
  AIPlatformId,
  AUDIT_FINDINGS,
  CITATION_SOURCES,
  COMPETITOR_ROWS,
  OPTIMIZATION_TASKS,
  PLATFORM_METRICS,
  TREND_LABELS,
  VISIBILITY_TREND_SERIES,
} from '../types/admin';
import { trackEvent } from '../lib/analytics';

interface MultiDevicePreviewSectionProps {
  onStartFree: (sourceSection: string) => void;
  onExploreDemo: () => void;
}

type DeviceKey = 'all' | 'desktop' | 'laptop' | 'tablet' | 'smartphone';

const ENGINE_FILTERS: Array<{ id: AIPlatformId; label: string }> = [
  { id: 'all', label: 'All 8 LLMs' },
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'perplexity', label: 'Perplexity' },
  { id: 'claude', label: 'Claude' },
  { id: 'gemini', label: 'Gemini' },
];

const DEVICE_META: Array<{
  id: Exclude<DeviceKey, 'all'>;
  label: string;
  screenLabel: string;
  adaptationNote: string;
  icon: typeof Monitor;
}> = [
  {
    id: 'desktop',
    label: 'Desktop Monitor',
    screenLabel: 'AI Visibility Command Center',
    adaptationNote: 'Full workspace sidebar, 4-metric KPI strip, and 8-month citation trajectory.',
    icon: Monitor,
  },
  {
    id: 'laptop',
    label: 'Laptop',
    screenLabel: 'Competitor Share & Citation Gaps',
    adaptationNote: 'Compact top navigation bar paired with side-by-side share comparison.',
    icon: Laptop,
  },
  {
    id: 'tablet',
    label: 'Tablet',
    screenLabel: 'Website AEO Audit',
    adaptationNote: 'Touch-ready severity filters and structured schema remediation cards.',
    icon: Tablet,
  },
  {
    id: 'smartphone',
    label: 'Smartphone',
    screenLabel: 'Mobile Workspace & Alerts',
    adaptationNote: 'Thumb-reachable bottom navigation, single-column KPIs, and instant actions.',
    icon: Smartphone,
  },
];

function BrandMark({ size = 'sm' }: { size?: 'xs' | 'sm' }) {
  const dim = size === 'xs' ? 'w-4 h-4 rounded-[4px]' : 'w-5 h-5 rounded-md';
  return (
    <span
      aria-hidden="true"
      className={`${dim} inline-flex items-center justify-center bg-gradient-to-br from-blue-500 to-teal-400 text-[#060B19] font-display font-extrabold text-[10px] shrink-0`}
    >
      A
    </span>
  );
}

export function MultiDevicePreviewSection({
  onStartFree,
  onExploreDemo,
}: MultiDevicePreviewSectionProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<AIPlatformId>('all');
  const [focusedDevice, setFocusedDevice] = useState<DeviceKey>('all');
  const prefersReducedMotion = useReducedMotion();

  const trend = VISIBILITY_TREND_SERIES[selectedPlatform] ?? VISIBILITY_TREND_SERIES.all;
  const competitors = (COMPETITOR_ROWS[selectedPlatform] ?? COMPETITOR_ROWS.all).slice(0, 4);
  const currentVis = trend[trend.length - 1];
  const netDelta = currentVis - trend[0];

  const platformSummary =
    selectedPlatform === 'all'
      ? { label: 'All 8 LLMs', mentions: 285, recRate: 26, delta: '+10%' }
      : {
          label: PLATFORM_METRICS[selectedPlatform].name,
          mentions: PLATFORM_METRICS[selectedPlatform].mentionCount,
          recRate: PLATFORM_METRICS[selectedPlatform].topRecommendationRate,
          delta: PLATFORM_METRICS[selectedPlatform].delta,
        };

  const minTrend = Math.min(...trend) - 4;
  const maxTrend = Math.max(...trend) + 4;
  const range = Math.max(8, maxTrend - minTrend);

  const svgPoints = trend
    .map((val, idx) => {
      const x = (idx / (trend.length - 1)) * 280;
      const y = 74 - ((val - minTrend) / range) * 62;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const mobileSvgPoints = trend
    .map((val, idx) => {
      const x = (idx / (trend.length - 1)) * 160;
      const y = 38 - ((val - minTrend) / range) * 30;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const auditItems = AUDIT_FINDINGS.slice(0, 3);
  const topTask = OPTIMIZATION_TASKS[0];
  const topCitationGap = CITATION_SOURCES.find((c) => !c.mentionsYourBrand) ?? CITATION_SOURCES[0];

  const handleEngineSelect = (engine: AIPlatformId) => {
    setSelectedPlatform(engine);
    trackEvent('interactive_demo_action', {
      section: 'multi_device_preview',
      label: `engine_${engine}`,
    });
  };

  const handleDeviceFocus = (device: DeviceKey) => {
    setFocusedDevice((prev) => (prev === device && device !== 'all' ? 'all' : device));
    trackEvent('interactive_demo_action', {
      section: 'multi_device_preview',
      label: `device_${device}`,
    });
  };

  const getDeviceEmphasisClass = (device: Exclude<DeviceKey, 'all'>) => {
    if (focusedDevice === 'all') {
      return 'opacity-100 scale-100';
    }
    return focusedDevice === device
      ? 'opacity-100 ring-2 ring-blue-400/70 scale-[1.015] z-30'
      : 'opacity-55 scale-[0.99]';
  };

  const activeDeviceInfo =
    focusedDevice === 'all'
      ? null
      : DEVICE_META.find((item) => item.id === focusedDevice) ?? null;

  return (
    <section
      id="multi-device-preview"
      className="relative overflow-hidden bg-[#060B19] text-slate-100 py-20 lg:py-28 border-b border-slate-800/80"
    >
      {/* Subtle Architectural Backdrop Lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(900px circle at 50% 42%, rgba(37, 99, 235, 0.14), rgba(20, 184, 166, 0.05) 45%, transparent 75%)',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Heading & Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10 lg:mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-teal-400">
              Cross-Device Product Experience
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              One workspace, adapted cleanly for every screen your team uses.
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              Monitor AI visibility, inspect competitor mention share, run website AEO audits, and
              review priority actions seamlessly across desktop monitors, laptops, tablets, and
              smartphones.
            </p>
          </div>

          {/* Live AI Engine Switcher updating all 4 screens simultaneously */}
          <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
            <span className="text-xs text-slate-400">
              Sync live data across all four devices
            </span>
            <div
              role="group"
              aria-label="Sync preview engine across devices"
              className="flex items-center gap-1 bg-[#0B1224] border border-slate-800 p-1 rounded-lg overflow-x-auto max-w-full"
            >
              {ENGINE_FILTERS.map((engine) => {
                const active = selectedPlatform === engine.id;
                return (
                  <button
                    key={engine.id}
                    type="button"
                    onClick={() => handleEngineSelect(engine.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {engine.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Device Selector & Layout Adaptation Caption Bar */}
        <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#0B1224]/90 border border-slate-800/90 rounded-xl px-4 py-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            <button
              type="button"
              onClick={() => handleDeviceFocus('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                focusedDevice === 'all'
                  ? 'bg-[#1A264B] text-teal-300 border border-blue-500/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              All 4 Devices
            </button>
            {DEVICE_META.map((dev) => {
              const Icon = dev.icon;
              const active = focusedDevice === dev.id;
              return (
                <button
                  key={dev.id}
                  type="button"
                  onClick={() => handleDeviceFocus(dev.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#1A264B] text-teal-300 border border-blue-500/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{dev.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-400 truncate">
            {activeDeviceInfo
              ? `${activeDeviceInfo.screenLabel} — ${activeDeviceInfo.adaptationNote}`
              : `Viewing Kestrel Billing (${platformSummary.label}) · Click any device to inspect its responsive layout`}
          </p>
        </div>

        {/* Multi-Device Hardware Stage: 4 Realistic Devices Simultaneously Visible */}
        <div className="relative">
          {/* Desktop (lg+): Layered Studio Composition | Tablet (md): 2x2 Grid | Mobile: Stacked Sequence */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:block gap-7 lg:relative lg:min-h-[670px] xl:min-h-[710px]">
            {/* 1. DESKTOP MONITOR (Centerpiece Back Anchor) */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => handleDeviceFocus('desktop')}
              className={`md:col-span-2 lg:w-[68%] lg:mx-auto relative cursor-pointer rounded-2xl transition-all duration-300 ease-out hover:-translate-y-1 ${getDeviceEmphasisClass(
                'desktop',
              )}`}
            >
              {/* Studio Monitor Hardware Frame */}
              <div className="rounded-2xl bg-[#131B2E] p-2 sm:p-2.5 border border-slate-700/80 shadow-[0_30px_80px_rgba(0,0,0,0.68)]">
                {/* Tiny Webcam Dot */}
                <div className="flex justify-center pb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-700" aria-hidden="true" />
                </div>

                {/* Desktop Screen Viewport */}
                <div className="rounded-xl bg-[#060B19] border border-slate-800/90 overflow-hidden">
                  {/* Browser / App Title Bar */}
                  <div className="px-3.5 py-2 bg-[#0B1224] border-b border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 text-slate-400">
                      <BrandMark size="xs" />
                      <span className="font-display font-semibold text-white">AEOBeacon</span>
                      <span className="text-slate-600">/</span>
                      <span className="font-mono text-teal-400 truncate">kestrelbilling.com</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-400">
                      <span className="hidden sm:inline">Workspace · Pro Plan</span>
                      <span className="font-mono text-slate-300 tabular-nums">120 prompts/wk</span>
                    </div>
                  </div>

                  {/* Desktop Full Workspace Split (Sidebar + Analytics Main Panel) */}
                  <div className="grid grid-cols-12 min-h-[275px] sm:min-h-[320px]">
                    {/* Left Desktop Sidebar */}
                    <div className="hidden sm:flex sm:col-span-3 flex-col justify-between bg-[#0B1224] border-r border-slate-800 p-3">
                      <div className="space-y-3">
                        <div className="pb-2 border-b border-slate-800/80">
                          <div className="text-xs font-semibold text-white truncate">
                            Kestrel Billing
                          </div>
                          <div className="text-[10px] text-slate-400">8 LLMs monitored</div>
                        </div>

                        <div className="space-y-1 text-[10px]">
                          <div className="flex items-center gap-2 px-2 py-1 rounded bg-blue-600 text-white font-medium">
                            <BarChart3 className="w-3 h-3 shrink-0" />
                            <span className="truncate">AI Visibility</span>
                          </div>
                          <div className="flex items-center gap-2 px-2 py-1 rounded text-slate-300">
                            <CheckCircle2 className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">Prompts</span>
                          </div>
                          <div className="flex items-center gap-2 px-2 py-1 rounded text-slate-300">
                            <GitCompare className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">Competitors</span>
                          </div>
                          <div className="flex items-center gap-2 px-2 py-1 rounded text-slate-300">
                            <Link2 className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">Citations</span>
                          </div>
                          <div className="flex items-center gap-2 px-2 py-1 rounded text-slate-300">
                            <FileSearch className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">Website Audit</span>
                          </div>
                          <div className="flex items-center gap-2 px-2 py-1 rounded text-slate-300">
                            <ListChecks className="w-3 h-3 shrink-0 text-slate-400" />
                            <span className="truncate">Tasks &amp; Reports</span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-800/80 text-[10px] text-slate-400 space-y-1">
                        <div className="flex justify-between">
                          <span>Illustrative Demo</span>
                          <span className="font-mono text-slate-200 tabular-nums">94/120</span>
                        </div>
                        <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                          <div className="h-full w-[78%] bg-teal-400 rounded-full" />
                        </div>
                      </div>
                    </div>

                    {/* Main Desktop Dashboard Panel */}
                    <div className="col-span-12 sm:col-span-9 p-3.5 sm:p-4 space-y-3.5 bg-[#060B19]">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-white">
                            AI Visibility Overview · {platformSummary.label}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            May – Dec prompt benchmark across tracked buyer queries
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-teal-400 tabular-nums">
                          +{netDelta} pts net growth
                        </span>
                      </div>

                      {/* 4-Column Desktop KPI Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="bg-[#0B1224] border border-slate-800/90 rounded-lg p-2.5">
                          <div className="text-[10px] text-slate-400">Visibility</div>
                          <div className="mt-0.5 flex items-baseline gap-1.5">
                            <span className="font-mono text-base font-bold text-white tabular-nums">
                              {currentVis}%
                            </span>
                            <span className="font-mono text-[10px] text-teal-400 tabular-nums">
                              {platformSummary.delta}
                            </span>
                          </div>
                        </div>
                        <div className="bg-[#0B1224] border border-slate-800/90 rounded-lg p-2.5">
                          <div className="text-[10px] text-slate-400">Prompt Mentions</div>
                          <div className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">
                            {platformSummary.mentions}
                          </div>
                        </div>
                        <div className="bg-[#0B1224] border border-slate-800/90 rounded-lg p-2.5">
                          <div className="text-[10px] text-slate-400">Top Rec Rate</div>
                          <div className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">
                            {platformSummary.recRate}%
                          </div>
                        </div>
                        <div className="bg-[#0B1224] border border-slate-800/90 rounded-lg p-2.5">
                          <div className="text-[10px] text-slate-400">Cited Domains</div>
                          <div className="mt-0.5 font-mono text-base font-bold text-white tabular-nums">
                            89
                          </div>
                        </div>
                      </div>

                      {/* Desktop Trend Chart + Engine Mini Summary */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 lg:pb-10">
                        <div className="sm:col-span-8 bg-[#0B1224] border border-slate-800/90 rounded-lg p-3">
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-2">
                            <span className="font-medium text-slate-200">
                              Monthly Visibility Trajectory
                            </span>
                            <span className="font-mono text-sky-400 tabular-nums">
                              {TREND_LABELS[0]} → {TREND_LABELS[TREND_LABELS.length - 1]}
                            </span>
                          </div>
                          <svg
                            viewBox="0 0 280 82"
                            className="w-full h-24 overflow-visible"
                            aria-label="Desktop monitor AI visibility trend chart"
                          >
                            <defs>
                              <linearGradient id="mdDesktopArea" x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.26" />
                                <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
                              </linearGradient>
                            </defs>
                            <line
                              x1="0"
                              y1="22"
                              x2="280"
                              y2="22"
                              stroke="#1E293B"
                              strokeDasharray="3 3"
                              strokeWidth="1"
                            />
                            <line
                              x1="0"
                              y1="48"
                              x2="280"
                              y2="48"
                              stroke="#1E293B"
                              strokeDasharray="3 3"
                              strokeWidth="1"
                            />
                            <polygon
                              points={`0,78 ${svgPoints} 280,78`}
                              fill="url(#mdDesktopArea)"
                            />
                            <polyline
                              fill="none"
                              stroke="#38BDF8"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={svgPoints}
                            />
                            {trend.map((val, idx) => {
                              const x = (idx / (trend.length - 1)) * 280;
                              const y = 74 - ((val - minTrend) / range) * 62;
                              return (
                                <circle
                                  key={TREND_LABELS[idx]}
                                  cx={x}
                                  cy={y}
                                  r="3"
                                  fill="#14B8A6"
                                  stroke="#060B19"
                                  strokeWidth="1.5"
                                />
                              );
                            })}
                          </svg>
                          <div className="flex justify-between text-[9px] font-mono text-slate-500 mt-1">
                            {TREND_LABELS.map((m) => (
                              <span key={m}>{m}</span>
                            ))}
                          </div>
                        </div>

                        <div className="sm:col-span-4 bg-[#0B1224] border border-slate-800/90 rounded-lg p-3 space-y-2">
                          <div className="text-[10px] font-medium text-slate-200">
                            Top Engines
                          </div>
                          {(['perplexity', 'ai_overviews', 'gemini', 'chatgpt'] as const).map(
                            (eid) => {
                              const em = PLATFORM_METRICS[eid];
                              return (
                                <div key={eid} className="space-y-1">
                                  <div className="flex justify-between text-[10px]">
                                    <span className="text-slate-300">{em.name}</span>
                                    <span className="font-mono text-white tabular-nums">
                                      {em.visibilityPct}%
                                    </span>
                                  </div>
                                  <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-blue-500"
                                      style={{ width: `${em.visibilityPct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            },
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Studio Monitor Aluminum Neck & Stand Base */}
              <div aria-hidden="true" className="hidden sm:flex flex-col items-center">
                <div className="w-20 h-9 bg-gradient-to-b from-slate-700 to-slate-800 border-x border-slate-600/40" />
                <div className="w-44 h-2.5 rounded-t-md bg-gradient-to-r from-slate-800 via-slate-600 to-slate-800 border-t border-slate-500/40" />
              </div>
              <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 lg:hidden">
                <Monitor className="w-3.5 h-3.5 text-blue-400" />
                <span>Desktop Monitor · Full Sidebar Workspace</span>
              </div>
            </motion.div>

            {/* 2. LAPTOP (Foreground Left — Competitor Share & Citation Gaps) */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.48, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => handleDeviceFocus('laptop')}
              className={`lg:absolute lg:left-0 lg:bottom-2 lg:w-[43%] xl:w-[41%] z-20 cursor-pointer rounded-xl transition-all duration-300 ease-out hover:-translate-y-1.5 ${getDeviceEmphasisClass(
                'laptop',
              )}`}
            >
              {/* Laptop Lid Screen Bezel */}
              <div className="rounded-t-xl bg-[#131C31] p-2 border border-slate-700/80 shadow-[0_24px_60px_rgba(0,0,0,0.7)]">
                <div className="flex justify-center pb-1">
                  <div className="w-10 h-1 rounded-full bg-slate-800" aria-hidden="true" />
                </div>

                <div className="rounded-lg bg-[#060B19] border border-slate-800 overflow-hidden">
                  {/* Compact Laptop Top Nav */}
                  <div className="px-3 py-2 bg-[#0B1224] border-b border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <BrandMark size="xs" />
                      <span className="font-display text-[11px] font-semibold text-white">
                        Kestrel Billing
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px]">
                      <span className="text-slate-400">Visibility</span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-medium">
                        Competitors
                      </span>
                      <span className="text-slate-400">Citations</span>
                    </div>
                  </div>

                  {/* Competitor Share Benchmark Content */}
                  <div className="p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-white">
                        Competitor Benchmark · {platformSummary.label}
                      </span>
                      <span className="font-mono text-slate-400">Mention %</span>
                    </div>

                    <div className="space-y-1.5">
                      {competitors.map((row) => (
                        <div
                          key={row.domain}
                          className={`px-2.5 py-1.5 rounded-md border ${
                            row.isOwnBrand
                              ? 'bg-[#0F1B3B] border-blue-500/40'
                              : 'bg-[#0B1224] border-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] mb-1">
                            <span
                              className={
                                row.isOwnBrand
                                  ? 'font-semibold text-teal-300'
                                  : 'font-medium text-slate-200'
                              }
                            >
                              {row.brand}
                            </span>
                            <div className="flex items-center gap-2 font-mono tabular-nums">
                              <span className="text-slate-400">#{row.avgPosition.toFixed(1)}</span>
                              <span className="text-white font-semibold">{row.mentionShare}%</span>
                              <span
                                className={
                                  row.trend.startsWith('-') ? 'text-amber-300' : 'text-teal-400'
                                }
                              >
                                {row.trend}
                              </span>
                            </div>
                          </div>
                          <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.isOwnBrand ? 'bg-teal-400' : 'bg-blue-500/70'
                              }`}
                              style={{ width: `${row.mentionShare}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Citation Gap Bar */}
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#0B1224] border border-slate-800 text-[10px]">
                      <span className="text-slate-300 truncate">
                        Gap: <strong className="text-white">{topCitationGap.domain}</strong> (
                        {topCitationGap.frequency} answers)
                      </span>
                      <span className="text-amber-300 font-semibold whitespace-nowrap shrink-0">
                        Missing Brand
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Precision Aluminum Laptop Deck / Lip */}
              <div aria-hidden="true" className="relative mx-auto w-[104%] -ml-[2%] h-3 rounded-b-xl bg-gradient-to-b from-slate-600 to-slate-800 border-t border-slate-500/50 shadow-lg flex justify-center">
                <div className="w-14 h-1 rounded-b bg-slate-900/80" />
              </div>
              <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 lg:hidden">
                <Laptop className="w-3.5 h-3.5 text-teal-400" />
                <span>Laptop · Competitor Benchmarks</span>
              </div>
            </motion.div>

            {/* 3. TABLET (Foreground Center-Right — Website AEO Audit & Tasks) */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => handleDeviceFocus('tablet')}
              className={`lg:absolute lg:right-[17%] lg:bottom-2 lg:w-[33%] xl:w-[32%] z-20 cursor-pointer rounded-[20px] transition-all duration-300 ease-out hover:-translate-y-1.5 ${getDeviceEmphasisClass(
                'tablet',
              )}`}
            >
              {/* Anodized Tablet Slate Bezel */}
              <div className="rounded-[20px] bg-[#141D33] p-2.5 border border-slate-700/85 shadow-[0_24px_60px_rgba(0,0,0,0.72)]">
                <div className="rounded-[13px] bg-[#060B19] border border-slate-800 overflow-hidden">
                  {/* Tablet Adaptive Header */}
                  <div className="px-3 py-2 bg-[#0B1224] border-b border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <BrandMark size="xs" />
                      <span className="font-display text-[11px] font-semibold text-white">
                        Website AEO Audit
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[9px] bg-[#060B19] border border-slate-800 rounded p-0.5">
                      <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-medium">
                        All
                      </span>
                      <span className="px-1.5 py-0.5 text-slate-400">High</span>
                      <span className="px-1.5 py-0.5 text-slate-400">Pass</span>
                    </div>
                  </div>

                  {/* Tablet Findings Grid */}
                  <div className="p-3 space-y-2">
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="bg-[#0B1224] border border-slate-800 rounded p-1.5">
                        <div className="text-[9px] text-slate-400">Schema</div>
                        <div className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                          2 Fixes
                        </div>
                      </div>
                      <div className="bg-[#0B1224] border border-slate-800 rounded p-1.5">
                        <div className="text-[9px] text-slate-400">AI Crawlers</div>
                        <div className="font-mono text-xs font-semibold text-teal-400 tabular-nums">
                          Allowed
                        </div>
                      </div>
                      <div className="bg-[#0B1224] border border-slate-800 rounded p-1.5">
                        <div className="text-[9px] text-slate-400">Pages</div>
                        <div className="font-mono text-xs font-semibold text-white tabular-nums">
                          18/25
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {auditItems.map((finding) => (
                        <div
                          key={finding.id}
                          className="p-2 rounded-md bg-[#0B1224] border border-slate-800/90 space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[9px]">
                            <span className="font-mono text-slate-400 truncate">
                              {finding.affectedUrl}
                            </span>
                            <span
                              className={`font-semibold shrink-0 ${
                                finding.severity === 'High'
                                  ? 'text-red-400'
                                  : finding.severity === 'Medium'
                                    ? 'text-amber-300'
                                    : 'text-teal-400'
                              }`}
                            >
                              {finding.severity === 'Pass' ? 'Verified' : `${finding.severity}`}
                            </span>
                          </div>
                          <div className="text-[10px] font-medium text-white truncate">
                            {finding.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 lg:hidden">
                <Tablet className="w-3.5 h-3.5 text-sky-400" />
                <span>Tablet · Technical Website Audit</span>
              </div>
            </motion.div>

            {/* 4. SMARTPHONE (Foreground Far-Right — Mobile Workspace & Alerts) */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 26 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.52, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => handleDeviceFocus('smartphone')}
              className={`max-w-[260px] mx-auto w-full lg:max-w-none lg:absolute lg:right-0 lg:bottom-0 lg:w-[19%] xl:w-[18.5%] z-30 cursor-pointer rounded-[28px] transition-all duration-300 ease-out hover:-translate-y-2 ${getDeviceEmphasisClass(
                'smartphone',
              )}`}
            >
              {/* Precision Smartphone Hardware Shell */}
              <div className="rounded-[28px] bg-[#162038] p-2 border border-slate-600/80 shadow-[0_28px_70px_rgba(0,0,0,0.82)]">
                <div className="rounded-[21px] bg-[#060B19] border border-slate-800 overflow-hidden flex flex-col">
                  {/* iOS / Android Top Status Bar & Dynamic Pill */}
                  <div className="px-3 pt-2 pb-1.5 flex items-center justify-between text-[9px] text-slate-300">
                    <span className="font-mono font-semibold tabular-nums">9:41</span>
                    <span className="w-11 h-3 rounded-full bg-black border border-slate-800" aria-hidden="true" />
                    <span className="flex items-center gap-1 text-slate-400">
                      <Wifi className="w-2.5 h-2.5" />
                      <Battery className="w-3 h-3" />
                    </span>
                  </div>

                  {/* Mobile Compact Workspace Header */}
                  <div className="px-3 py-1.5 border-b border-slate-800/90 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <BrandMark size="xs" />
                      <span className="font-display text-[10px] font-bold text-white truncate">
                        Kestrel Billing
                      </span>
                    </div>
                    <span className="text-[9px] font-mono text-teal-400 shrink-0">PRO</span>
                  </div>

                  {/* Mobile Workspace Content */}
                  <div className="p-2.5 space-y-2">
                    {/* Mobile KPI Row */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="bg-[#0B1224] border border-slate-800 rounded-lg p-2">
                        <div className="text-[9px] text-slate-400">AI Visibility</div>
                        <div className="mt-0.5 flex items-baseline gap-1">
                          <span className="font-mono text-sm font-bold text-white tabular-nums">
                            {currentVis}%
                          </span>
                          <span className="font-mono text-[9px] text-teal-400 tabular-nums">
                            {platformSummary.delta}
                          </span>
                        </div>
                      </div>
                      <div className="bg-[#0B1224] border border-slate-800 rounded-lg p-2">
                        <div className="text-[9px] text-slate-400">Top Rec</div>
                        <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                          {platformSummary.recRate}%
                        </div>
                      </div>
                    </div>

                    {/* Compact Mobile Sparkline Card */}
                    <div className="bg-[#0B1224] border border-slate-800 rounded-lg p-2">
                      <div className="flex items-center justify-between text-[9px] text-slate-400 mb-1">
                        <span>{platformSummary.label} Trend</span>
                        <span className="font-mono text-teal-400 tabular-nums">+{netDelta} pts</span>
                      </div>
                      <svg
                        viewBox="0 0 160 42"
                        className="w-full h-9 overflow-visible"
                        aria-label="Smartphone visibility trend chart"
                      >
                        <polyline
                          fill="none"
                          stroke="#14B8A6"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={mobileSvgPoints}
                        />
                      </svg>
                    </div>

                    {/* Mobile Quick Optimization Alert */}
                    <div className="bg-[#0E1935] border border-blue-500/35 rounded-lg p-2 space-y-1">
                      <div className="flex items-center gap-1 text-[9px] text-teal-300 font-medium">
                        <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                        <span>Next Action</span>
                      </div>
                      <div className="text-[10px] font-medium text-white leading-snug line-clamp-2">
                        {topTask.title}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Bottom Thumb Navigation + Home Bar */}
                  <div className="mt-auto border-t border-slate-800 bg-[#0B1224] px-2 pt-1.5 pb-1">
                    <div className="grid grid-cols-4 gap-1 text-center text-[8px]">
                      <div className="flex flex-col items-center text-blue-400 font-semibold">
                        <BarChart3 className="w-3 h-3 mb-0.5" />
                        <span>Home</span>
                      </div>
                      <div className="flex flex-col items-center text-slate-400">
                        <GitCompare className="w-3 h-3 mb-0.5" />
                        <span>Rivals</span>
                      </div>
                      <div className="flex flex-col items-center text-slate-400">
                        <FileSearch className="w-3 h-3 mb-0.5" />
                        <span>Audit</span>
                      </div>
                      <div className="flex flex-col items-center text-slate-400">
                        <ListChecks className="w-3 h-3 mb-0.5" />
                        <span>Tasks</span>
                      </div>
                    </div>
                    <div className="mt-1.5 flex justify-center">
                      <span className="w-10 h-1 rounded-full bg-slate-700" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 lg:hidden">
                <Smartphone className="w-3.5 h-3.5 text-teal-400" />
                <span>Smartphone · Mobile Workspace</span>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Bottom Quiet Proof & Conversion Row */}
        <div className="mt-10 lg:mt-12 pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-slate-400">
            Zero separate mobile download needed · Synchronized across Desktop, Laptop, Tablet, and
            Mobile browsers.
          </p>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                trackEvent('interactive_demo_action', {
                  section: 'multi_device_preview',
                  label: 'explore_live_sandbox',
                });
                onExploreDemo();
              }}
              className="px-4 py-2 text-xs font-semibold text-slate-200 bg-[#0B1224] hover:bg-[#111A36] border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try Interactive Workspace
            </button>
            <button
              type="button"
              onClick={() => {
                trackEvent('section_conversion', {
                  section: 'multi_device_preview',
                  label: 'Start Free',
                });
                onStartFree('multi_device_preview');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Start Free</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
