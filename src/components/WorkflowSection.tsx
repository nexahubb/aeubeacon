import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Globe,
  CheckCircle2,
  ArrowRight,
  Play,
  Pause,
  BarChart3,
  Link2,
  SlidersHorizontal,
} from 'lucide-react';
import { WORKFLOW_STEPS, COMPETITOR_ROWS, CITATION_SOURCES } from '../types/admin';
import { trackEvent } from '../lib/analytics';
import { SpotlightSurface } from './InteractiveSurface';

const OPTIMIZATION_STAGES = ['Detected', 'Reviewed', 'Approved', 'Completed', 'Verified'] as const;

export function WorkflowSection() {
  const [activeStep, setActiveStep] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [connectProgress, setConnectProgress] = useState(0);
  const [optStageIdx, setOptStageIdx] = useState(0);

  useEffect(() => {
    if (!autoAdvance) return;
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % WORKFLOW_STEPS.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [autoAdvance]);

  useEffect(() => {
    if (activeStep !== 0) return;
    setConnectProgress(0);
    const t1 = window.setTimeout(() => setConnectProgress(1), 450);
    const t2 = window.setTimeout(() => setConnectProgress(2), 1000);
    const t3 = window.setTimeout(() => setConnectProgress(3), 1550);
    const t4 = window.setTimeout(() => setConnectProgress(4), 2100);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [activeStep]);

  useEffect(() => {
    if (activeStep !== 4) return;
    setOptStageIdx(0);
    const interval = window.setInterval(() => {
      setOptStageIdx((prev) => (prev < OPTIMIZATION_STAGES.length - 1 ? prev + 1 : prev));
    }, 800);
    return () => window.clearInterval(interval);
  }, [activeStep]);

  const handleSelectStep = (index: number) => {
    setAutoAdvance(false);
    setActiveStep(index);
    trackEvent('interactive_demo_action', {
      section: 'workflow_section',
      label: `step_${index + 1}_${WORKFLOW_STEPS[index].shortLabel}`,
    });
  };

  return (
    <section id="how-it-works" className="bg-[#060B19] text-slate-100 py-20 lg:py-28 border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-teal-400">How AEOBeacon Works</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]">
              From invisible to discoverable.
            </h2>
            <p className="text-base text-slate-300 leading-relaxed">
              Follow the six-stage workflow teams use to connect a website, track AI recommendations,
              uncover citation gaps, and verify improvements over time.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setAutoAdvance((prev) => !prev)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#111A36] hover:bg-[#1A264B] border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {autoAdvance ? <Pause className="w-3.5 h-3.5 text-teal-400" /> : <Play className="w-3.5 h-3.5 text-blue-400" />}
              <span>{autoAdvance ? 'Pause Walkthrough' : 'Auto-Play Steps'}</span>
            </button>
          </div>
        </div>

        {/* 6-Step Selector + Interactive Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Step List */}
          <div className="lg:col-span-5 space-y-2.5">
            {WORKFLOW_STEPS.map((item, idx) => {
              const isActive = idx === activeStep;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => handleSelectStep(idx)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#111A36] border-blue-500/60 text-white'
                      : 'bg-[#0B1224] border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-display font-semibold text-base text-white">
                      {item.step}. {item.title}
                    </span>
                    <span
                      className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                        isActive ? 'text-teal-400' : 'text-slate-500'
                      }`}
                    >
                      {item.shortLabel}
                    </span>
                  </div>
                  {isActive && (
                    <p className="mt-2 text-sm text-slate-300 leading-relaxed">{item.description}</p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: Animated Visual Stage */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7"
          >
            <SpotlightSurface className="bg-[#0B1224] border border-slate-800 rounded-xl">
            <div className="px-5 py-3.5 border-b border-slate-800 bg-[#0E1730] flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-slate-200">
                Step {WORKFLOW_STEPS[activeStep].step} · {WORKFLOW_STEPS[activeStep].title}
              </span>
              <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                Demonstration Data
              </span>
            </div>

            <div className="p-6 min-h-[410px] flex flex-col justify-between">
              <AnimatePresence mode="wait">
                {activeStep === 0 && (
                  <motion.div
                    key="step-0"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-400">Website Domain</label>
                        <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#060B19] border border-slate-700 min-w-0">
                          <Globe className="w-4 h-4 text-blue-400 shrink-0" />
                          <span className="font-mono text-xs text-white truncate">
                            kestrelbilling.com
                          </span>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-400">Category &amp; Region</label>
                        <div className="px-3.5 py-2.5 rounded-lg bg-[#060B19] border border-slate-700 text-xs text-slate-200 truncate">
                          B2B Billing SaaS · Global
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-1">
                      {[
                        'Brand profile, production domain & alert email saved',
                        'Competitors added (Ordway Systems, RivetBooks, MeterFlow)',
                        'Active AI engines selected (up to 8 LLMs)',
                        'Buyer-intent prompts queued for live visibility scanning',
                      ].map((line, i) => {
                        const done = connectProgress > i;
                        return (
                          <div
                            key={line}
                            className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border transition-colors ${
                              done
                                ? 'bg-[#081229] border-teal-500/40 text-slate-100'
                                : 'bg-[#060B19] border-slate-800/80 text-slate-500'
                            }`}
                          >
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                done ? 'text-teal-400' : 'text-slate-600'
                              }`}
                            />
                            <span className="text-xs sm:text-sm">{line}</span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {activeStep === 1 && (
                  <motion.div
                    key="step-1"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-5"
                  >
                    <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4">
                      <div className="text-xs text-slate-400 mb-1">
                        Example Tracked Buyer Prompt (Demonstration Data)
                      </div>
                      <div className="text-sm font-medium text-white">
                        &ldquo;What are the most reliable usage-based billing platforms for B2B SaaS?&rdquo;
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[
                        { name: 'ChatGPT', status: 'Mentioned #2', vis: '44%' },
                        { name: 'Perplexity', status: 'Rec #1', vis: '58%' },
                        { name: 'Claude', status: 'Omitted', vis: '37%' },
                        { name: 'Gemini', status: 'Mentioned #2', vis: '49%' },
                        { name: 'AI Overviews', status: 'Cited #1', vis: '52%' },
                        { name: 'Copilot', status: 'Mentioned #3', vis: '41%' },
                        { name: 'Grok', status: 'Omitted', vis: '34%' },
                        { name: 'DeepSeek', status: 'Mentioned #2', vis: '39%' },
                      ].map((p) => (
                        <div
                          key={p.name}
                          className="bg-[#060B19] border border-slate-800 rounded-lg p-3 space-y-1"
                        >
                          <div className="text-xs font-semibold text-white truncate">{p.name}</div>
                          <div className="font-mono text-base font-semibold text-teal-400 tabular-nums">
                            {p.vis}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{p.status}</div>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-2 border-t border-slate-800 text-xs">
                      <div className="flex sm:block items-center justify-between">
                        <div className="text-slate-400">Engines Evaluated</div>
                        <div className="font-mono text-sm sm:text-base font-semibold text-white tabular-nums sm:mt-0.5">
                          Up to 8 LLMs
                        </div>
                      </div>
                      <div className="flex sm:block items-center justify-between gap-2">
                        <div className="text-slate-400 shrink-0">Co-Mentions</div>
                        <div className="font-mono text-xs sm:text-sm font-semibold text-white sm:mt-0.5 text-right sm:text-left">
                          Ordway Systems, RivetBooks
                        </div>
                      </div>
                      <div className="flex sm:block items-center justify-between">
                        <div className="text-slate-400">Citations Found</div>
                        <div className="font-mono text-sm sm:text-base font-semibold text-teal-400 tabular-nums sm:mt-0.5">
                          7 unique domains
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {activeStep === 2 && (
                  <motion.div
                    key="step-2"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span>Brand vs. Competitor Recommendation Share</span>
                      <span className="text-amber-300 font-medium">
                        Gap detected: Ordway Systems leads by 15 pts
                      </span>
                    </div>
                    <div className="space-y-3">
                      {COMPETITOR_ROWS.all.map((row) => (
                        <div
                          key={row.domain}
                          className={`p-3.5 rounded-lg border ${
                            row.isOwnBrand
                              ? 'bg-[#0F1B3B] border-teal-500/40'
                              : 'bg-[#060B19] border-slate-800'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm mb-2">
                            <span className={row.isOwnBrand ? 'font-semibold text-teal-300' : 'font-medium text-white'}>
                              {row.brand}
                            </span>
                            <div className="flex items-center gap-3 sm:gap-4 font-mono text-xs tabular-nums">
                              <span className="text-slate-300">Mentions {row.mentionShare}%</span>
                              <span className="text-blue-300">Rec {row.recommendationShare}%</span>
                            </div>
                          </div>
                          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${row.mentionShare}%` }}
                              transition={{ duration: 0.55 }}
                              className={`h-full rounded-full ${
                                row.isOwnBrand ? 'bg-teal-400' : 'bg-blue-500'
                              }`}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}

                {activeStep === 3 && (
                  <motion.div
                    key="step-3"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                      <span>Recurring AI Citation Sources (Demonstration Data)</span>
                      <span className="flex items-center gap-1 text-teal-400">
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Source mapping</span>
                      </span>
                    </div>
                    {CITATION_SOURCES.slice(0, 4).map((src) => (
                      <div
                        key={src.id}
                        className="p-3.5 rounded-lg bg-[#060B19] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-medium text-white">
                            <span>{src.domain}</span>
                            <span className="text-xs text-slate-500">·</span>
                            <span className="text-xs text-slate-400">{src.category}</span>
                          </div>
                          <p className="text-xs text-slate-400 truncate mt-0.5">{src.url}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs text-slate-300 tabular-nums">
                            {src.frequency} citations
                          </span>
                          <span
                            className={`text-xs font-medium ${
                              src.mentionsYourBrand ? 'text-teal-400' : 'text-amber-300'
                            }`}
                          >
                            {src.mentionsYourBrand ? 'Cited' : 'Missing Brand'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </motion.div>
                )}

                {activeStep === 4 && (
                  <motion.div
                    key="step-4"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-5"
                  >
                    <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-blue-400 font-medium flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Live Audit Check → Task Auto-Created</span>
                        </span>
                        <span className="text-slate-400 font-mono text-[11px] truncate">
                          /robots.txt · JSON-LD · /sitemap.xml
                        </span>
                      </div>
                      <div className="text-base font-semibold text-white">
                        Deploy Organization, Product &amp; FAQPage JSON-LD schema
                      </div>
                      <p className="text-xs text-slate-400">
                        Live HTTPS inspection detects missing schema or blocked AI bots and pushes
                        copy-ready tasks directly into your Tasks pipeline.
                      </p>
                    </div>

                    {/* 5-Stage Lifecycle */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2">
                      {OPTIMIZATION_STAGES.map((stage, i) => {
                        const reached = i <= optStageIdx;
                        return (
                          <div
                            key={stage}
                            className={`p-3 rounded-lg border text-center transition-colors ${
                              i === 4 ? 'col-span-2 sm:col-span-1' : ''
                            } ${
                              reached
                                ? 'bg-[#0F1B3B] border-teal-500/50 text-white'
                                : 'bg-[#060B19] border-slate-800 text-slate-500'
                            }`}
                          >
                            <div className="font-mono text-[11px] text-slate-400 mb-1">0{i + 1}</div>
                            <div className="text-xs font-semibold">{stage}</div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="text-xs text-slate-300 bg-[#081229] border border-slate-800 rounded-lg px-4 py-3">
                      Current task stage:{' '}
                      <span className="font-semibold text-teal-400">
                        {OPTIMIZATION_STAGES[optStageIdx]}
                      </span>{' '}
                      — re-run Website Audit anytime to confirm technical fixes.
                    </div>
                  </motion.div>
                )}

                {activeStep === 5 && (
                  <motion.div
                    key="step-5"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-4"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-medium flex items-center gap-1.5">
                        <BarChart3 className="w-4 h-4 text-teal-400" />
                        <span>Executive Summary &amp; CSV Export (Demonstration Data)</span>
                      </span>
                      <span className="font-mono text-teal-400 tabular-nums">24% → 47% (May–Dec)</span>
                    </div>

                    <div className="bg-[#060B19] border border-slate-800 rounded-lg p-4">
                      <div className="grid grid-cols-8 gap-2 items-end h-36 pt-4">
                        {[24, 27, 29, 33, 35, 39, 42, 47].map((val, idx) => (
                          <div key={idx} className="flex flex-col items-center gap-1.5 h-full justify-end">
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {val}%
                            </span>
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: `${val * 1.8}%` }}
                              transition={{ duration: 0.45, delay: idx * 0.04 }}
                              className={`w-full rounded-t-md ${
                                idx >= 5 ? 'bg-teal-400' : 'bg-blue-600/80'
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      Every workspace generates live executive summaries combining AI visibility
                      snapshots, competitor share, and verified tasks—downloadable as CSV anytime.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Step Footer Navigation */}
              <div className="pt-5 mt-5 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Stage {activeStep + 1} of {WORKFLOW_STEPS.length}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectStep((activeStep + 1) % WORKFLOW_STEPS.length)}
                  className="inline-flex items-center gap-1.5 font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  <span>Next stage</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            </SpotlightSurface>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
