import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  Link2,
  Play,
  Radar,
} from 'lucide-react';
import { trackEvent } from '../lib/analytics';
import { MouseTiltCard } from './InteractiveSurface';
import {
  PLATFORM_METRICS,
  COMPETITOR_ROWS,
  VISIBILITY_TREND_SERIES,
  TREND_LABELS,
} from '../data/demoData';

interface HeroSectionProps {
  onStartFree: (sourceSection: string) => void;
  onWatchDemo: () => void;
  onExploreDemo: () => void;
}

const PREVIEW_PLATFORMS = [
  'perplexity',
  'chatgpt',
  'ai_overviews',
  'gemini',
  'claude',
  'copilot',
  'grok',
  'deepseek',
] as const;

export function HeroSection({ onStartFree, onWatchDemo, onExploreDemo }: HeroSectionProps) {
  const [activePlatformIdx, setActivePlatformIdx] = useState(0);
  const heroRef = useRef<HTMLElement>(null);
  const [ambientPos, setAmbientPos] = useState({ x: 70, y: 20 });
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActivePlatformIdx((prev) => (prev + 1) % PREVIEW_PLATFORMS.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, []);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = heroRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setAmbientPos({ x, y });
  };

  const activePlatformKey = PREVIEW_PLATFORMS[activePlatformIdx];
  const activePlatform = PLATFORM_METRICS[activePlatformKey];
  const trendData = VISIBILITY_TREND_SERIES[activePlatformKey];
  const competitors = COMPETITOR_ROWS[activePlatformKey].slice(0, 3);

  const maxTrend = Math.max(...trendData);
  const minTrend = Math.min(...trendData) - 4;
  const sparklinePoints = trendData
    .map((val, idx) => {
      const x = (idx / (trendData.length - 1)) * 220;
      const y = 52 - ((val - minTrend) / (maxTrend - minTrend)) * 44;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section
      ref={heroRef}
      onMouseMove={handleHeroMouseMove}
      id="top"
      className="relative overflow-hidden bg-[#060B19] pt-12 pb-20 lg:pt-20 lg:pb-28 border-b border-slate-800/80"
    >
      {/* Mouse-reactive architectural radial field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-all duration-300 ease-out"
        style={{
          background: `radial-gradient(750px circle at ${ambientPos.x}% ${ambientPos.y}%, rgba(37,99,235,0.18), rgba(20,184,166,0.06) 40%, transparent 72%)`,
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Column: Value Proposition & CTAs */}
          <div className="lg:col-span-6 space-y-6">
            <p className="text-sm font-medium text-teal-400 tracking-wide">
              AI Search Visibility &amp; Citation Intelligence
            </p>

            <h1 className="font-display font-bold text-white tracking-tight text-[clamp(2.4rem,4.4vw,3.9rem)] leading-[1.08] [text-wrap:balance]">
              Be the brand AI recommends.
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              Track how AI platforms discover, mention and recommend your business. Understand your
              competitors, uncover citation opportunities and turn AI search visibility into
              measurable growth.
            </p>

            {/* Primary, Secondary, and Tertiary Actions */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  trackEvent('hero_cta_click', { section: 'hero', label: 'Start Free' });
                  onStartFree('hero');
                }}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Start Free</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  trackEvent('hero_cta_click', { section: 'hero', label: 'Watch Product Demo' });
                  onWatchDemo();
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-100 bg-[#111A36] hover:bg-[#1A264B] border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 text-teal-400" />
                <span>Watch Product Demo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  trackEvent('hero_cta_click', {
                    section: 'hero',
                    label: 'Explore an Interactive Demo',
                  });
                  onExploreDemo();
                }}
                className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer underline-offset-4 hover:underline"
              >
                <Compass className="w-4 h-4 text-blue-400" />
                <span>Explore an Interactive Demo</span>
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-400 pt-1">
              Start exploring right away with zero obligation—no sales representative or credit card
              required.
            </p>
          </div>

          {/* Right Column: Layered Animated Product Preview with 3D Tilt & Floating AI Discovery Badges */}
          <div className="lg:col-span-6 relative lg:px-3 lg:py-4">
            {/* Floating Badge 1: AI Discovery (Desktop Top-Left Perimeter) */}
            <motion.div
              aria-hidden="true"
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      y: [0, -5, 0],
                      opacity: [0.92, 1, 0.92],
                    }
              }
              transition={{
                duration: 4.6,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="hidden lg:flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#0D1731]/95 backdrop-blur-md border border-blue-500/35 shadow-[0_12px_32px_rgba(6,11,25,0.75)] absolute -top-2 left-0 z-20 pointer-events-none"
            >
              <motion.span
                animate={prefersReducedMotion ? undefined : { opacity: [0.65, 1, 0.65], scale: [0.96, 1.06, 0.96] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300"
              >
                <Radar className="w-3.5 h-3.5" />
              </motion.span>
              <div>
                <div className="text-xs font-semibold text-white leading-tight whitespace-nowrap">
                  AI Discovery
                </div>
                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                  8 answer engines scanned
                </div>
              </div>
            </motion.div>

            {/* Floating Badge 2: Real-time monitoring (Desktop Top-Right Perimeter) */}
            <motion.div
              aria-hidden="true"
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      y: [0, 5, 0],
                      opacity: [0.9, 1, 0.9],
                    }
              }
              transition={{
                duration: 5.2,
                delay: 0.6,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="hidden lg:flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#0D1731]/95 backdrop-blur-md border border-teal-500/35 shadow-[0_12px_32px_rgba(6,11,25,0.75)] absolute top-14 -right-3 z-20 pointer-events-none"
            >
              <motion.span
                animate={prefersReducedMotion ? undefined : { opacity: [0.6, 1, 0.6], scale: [0.95, 1.08, 0.95] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-teal-500/15 border border-teal-400/40 text-teal-300"
              >
                <Activity className="w-3.5 h-3.5" />
              </motion.span>
              <div>
                <div className="text-xs font-semibold text-white leading-tight whitespace-nowrap">
                  Real-time monitoring
                </div>
                <div className="text-[10px] text-teal-300/90 whitespace-nowrap">
                  Brand mention alerts
                </div>
              </div>
            </motion.div>

            <MouseTiltCard intensity={4.5}>
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                className="relative"
              >
              {/* Main Application Shell */}
              <div className="rounded-xl bg-[#0B1224] border border-slate-800 shadow-2xl overflow-hidden">
                {/* Product Window Header */}
                <div className="px-4 py-3 border-b border-slate-800/90 bg-[#0E1730] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-300 font-medium min-w-0">
                    <span className="font-display font-semibold text-white whitespace-nowrap">
                      Kestrel Billing
                    </span>
                    <span className="text-slate-600">/</span>
                    <span className="text-slate-400 truncate">AI Visibility Workspace</span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                    Illustrative Preview
                  </span>
                </div>

                {/* Platform Switcher Strip */}
                <div className="px-4 py-2.5 border-b border-slate-800/70 flex items-center gap-1.5 overflow-x-auto">
                  {PREVIEW_PLATFORMS.map((pid, idx) => {
                    const item = PLATFORM_METRICS[pid];
                    const isSelected = idx === activePlatformIdx;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setActivePlatformIdx(idx)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        {item.name}
                      </button>
                    );
                  })}
                </div>

                {/* Core Dashboard Metrics & Trend */}
                <div className="p-4 sm:p-5 space-y-5">
                  <div className="grid grid-cols-3 gap-2 sm:gap-4 border-b border-slate-800/80 pb-4">
                    <div>
                      <div className="text-[11px] sm:text-xs text-slate-400">AI Visibility</div>
                      <div className="mt-1 flex flex-wrap items-baseline gap-1 sm:gap-2">
                        <span className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                          {activePlatform.visibilityPct}%
                        </span>
                        <span className="font-mono text-[11px] sm:text-xs text-teal-400 tabular-nums">
                          {activePlatform.delta}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] sm:text-xs text-slate-400">Mentions</div>
                      <div className="mt-1 flex flex-wrap items-baseline gap-1 sm:gap-2">
                        <span className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                          {activePlatform.mentionCount}
                        </span>
                        <span className="text-[10px] sm:text-xs text-slate-400">prompts</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] sm:text-xs text-slate-400">Top Rec Rate</div>
                      <div className="mt-1 flex items-baseline gap-2">
                        <span className="font-mono text-xl sm:text-2xl font-semibold text-white tabular-nums">
                          {activePlatform.topRecommendationRate}%
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Visibility Trend + Competitor Comparison Split */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Trend Sparkline */}
                    <div className="bg-[#080E1D] border border-slate-800/80 rounded-lg p-3.5">
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-medium text-slate-200">
                          {activePlatform.name} Visibility Trend
                        </span>
                        <span className="text-slate-400">8 months</span>
                      </div>
                      <svg
                        viewBox="0 0 220 60"
                        className="w-full h-16 overflow-visible"
                        aria-label={`${activePlatform.name} visibility trend chart`}
                      >
                        <defs>
                          <linearGradient id="heroTrendFill" x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        <polygon
                          points={`0,58 ${sparklinePoints} 220,58`}
                          fill="url(#heroTrendFill)"
                        />
                        <polyline
                          fill="none"
                          stroke="#3B82F6"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={sparklinePoints}
                        />
                      </svg>
                      <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                        <span>{TREND_LABELS[0]}</span>
                        <span>{TREND_LABELS[3]}</span>
                        <span>{TREND_LABELS[7]}</span>
                      </div>
                    </div>

                    {/* Competitor Share */}
                    <div className="bg-[#080E1D] border border-slate-800/80 rounded-lg p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-200">Competitor Comparison</span>
                        <span className="text-slate-400">Mention %</span>
                      </div>
                      <div className="space-y-2">
                        {competitors.map((comp) => (
                          <div key={comp.domain} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={
                                  comp.isOwnBrand
                                    ? 'font-semibold text-teal-300'
                                    : 'text-slate-300'
                                }
                              >
                                {comp.brand}
                              </span>
                              <span className="font-mono text-slate-300 tabular-nums">
                                {comp.mentionShare}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <motion.div
                                initial={false}
                                animate={{ width: `${comp.mentionShare}%` }}
                                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                className={`h-full rounded-full ${
                                  comp.isOwnBrand ? 'bg-teal-400' : 'bg-blue-500/70'
                                }`}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Strip: Citation Source + Optimization Recommendation */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="border border-slate-800/90 bg-[#080E1D] rounded-lg p-3.5">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>Top Citation Opportunity</span>
                        <span className="font-mono text-amber-400">38 prompts</span>
                      </div>
                      <div className="mt-1.5 text-sm font-medium text-white truncate">
                        saasbenchmark.org
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400 truncate">
                        Cites Ordway Systems &amp; RivetBooks · Missing your brand
                      </p>
                    </div>

                    <div className="border border-blue-500/30 bg-[#0E1935] rounded-lg p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-blue-300 font-medium flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                          <span>Optimization Action</span>
                        </span>
                        <span className="text-slate-400">High impact</span>
                      </div>
                      <div className="mt-1.5 text-sm font-medium text-white truncate">
                        Add FAQPage JSON-LD to /solutions
                      </div>
                      <button
                        type="button"
                        onClick={onExploreDemo}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-teal-300 hover:text-teal-200 cursor-pointer"
                      >
                        <span>Inspect in live preview</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
            </MouseTiltCard>

            {/* Floating Badge 3: Citation tracking (Desktop Bottom-Left Perimeter) */}
            <motion.div
              aria-hidden="true"
              animate={
                prefersReducedMotion
                  ? undefined
                  : {
                      y: [0, -4, 0],
                      opacity: [0.92, 1, 0.92],
                    }
              }
              transition={{
                duration: 4.9,
                delay: 1.1,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className="hidden lg:flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#0D1731]/95 backdrop-blur-md border border-blue-500/35 shadow-[0_12px_32px_rgba(6,11,25,0.75)] absolute -bottom-2 left-4 z-20 pointer-events-none"
            >
              <motion.span
                animate={prefersReducedMotion ? undefined : { opacity: [0.65, 1, 0.65], scale: [0.96, 1.06, 0.96] }}
                transition={{ duration: 3.0, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300"
              >
                <Link2 className="w-3.5 h-3.5" />
              </motion.span>
              <div>
                <div className="text-xs font-semibold text-white leading-tight whitespace-nowrap">
                  Citation tracking
                </div>
                <div className="text-[10px] text-slate-400 whitespace-nowrap">
                  Verified source attribution
                </div>
              </div>
            </motion.div>

            {/* Responsive Mobile / Tablet AI Discovery Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-2.5 lg:hidden">
              <motion.div
                animate={prefersReducedMotion ? undefined : { opacity: [0.88, 1, 0.88] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0D1731] border border-blue-500/35 text-xs font-medium text-slate-200"
              >
                <Radar className="w-3.5 h-3.5 text-blue-400" />
                <span>AI Discovery</span>
              </motion.div>
              <motion.div
                animate={prefersReducedMotion ? undefined : { opacity: [0.88, 1, 0.88] }}
                transition={{ duration: 3.2, delay: 0.5, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0D1731] border border-teal-500/35 text-xs font-medium text-slate-200"
              >
                <Activity className="w-3.5 h-3.5 text-teal-400" />
                <span>Real-time monitoring</span>
              </motion.div>
              <motion.div
                animate={prefersReducedMotion ? undefined : { opacity: [0.88, 1, 0.88] }}
                transition={{ duration: 3.2, delay: 1.0, repeat: Infinity, ease: 'easeInOut' }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0D1731] border border-blue-500/35 text-xs font-medium text-slate-200"
              >
                <Link2 className="w-3.5 h-3.5 text-blue-400" />
                <span>Citation tracking</span>
              </motion.div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
