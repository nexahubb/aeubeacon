import { useState } from 'react';
import { PRICING_PLANS, type PricingPlan, type PlanTier, type SiteConfig } from '../types/admin';
import { ArrowRight, Check } from 'lucide-react';
import { trackEvent } from '../lib/analytics';
import type { BillingCycle } from '../config/paddle';

interface PricingSectionProps {
  onSelectPlan: (planId: PricingPlan['id'], billingCycle: BillingCycle) => void;
  siteConfig?: SiteConfig | null;
  currentPlan?: PlanTier | null;
}

export function PricingSection({ onSelectPlan, siteConfig, currentPlan }: PricingSectionProps) {
  const [annual, setAnnual] = useState(true);

  const plans: PricingPlan[] = PRICING_PLANS.map((plan) => {
    if (!siteConfig) return plan;
    if (plan.id === 'starter') {
      return {
        ...plan,
        allowances: plan.allowances.map((a) => {
          if (a.label === 'Monitored prompts') {
            return {
              ...a,
              value: `${siteConfig.starterPromptsPerWeek} prompts / week (~2% of Growth volume)`,
            };
          }
          if (a.label === 'AI platforms') {
            return {
              ...a,
              value: `${siteConfig.starterLlmsCount} core LLMs (ChatGPT, Perplexity)`,
            };
          }
          if (a.label === 'Website AEO audit') {
            return {
              ...a,
              value: `${siteConfig.starterAuditPages} pages / month (summary only)`,
            };
          }
          return a;
        }),
      };
    }
    if (plan.id === 'growth') {
      return {
        ...plan,
        annualPrice: siteConfig.growthAnnualPrice,
        priceNote: `Billed annually ($${siteConfig.growthAnnualPrice * 12}/yr) or $${plan.monthlyPrice} monthly`,
      };
    }
    if (plan.id === 'agency') {
      return {
        ...plan,
        annualPrice: siteConfig.agencyAnnualPrice,
        priceNote: `Billed annually ($${siteConfig.agencyAnnualPrice * 12}/yr) or $${plan.monthlyPrice} monthly`,
      };
    }
    return plan;
  });

  const handleToggle = (isAnnual: boolean) => {
    setAnnual(isAnnual);
    trackEvent('pricing_interaction', {
      section: 'pricing',
      label: isAnnual ? 'billing_annual' : 'billing_monthly',
    });
  };

  const handlePlanClick = (plan: PricingPlan) => {
    trackEvent('pricing_interaction', {
      section: 'pricing',
      label: `select_plan_${plan.id}`,
      metadata: { billing_cycle: annual ? 'annual' : 'monthly' },
    });
    onSelectPlan(plan.id, annual ? 'annual' : 'monthly');
  };

  return (
    <section id="pricing" className="bg-white text-slate-900 py-20 lg:py-28 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-semibold text-blue-700">Transparent Pricing</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              Clear allowances with zero hidden prompt overages.
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Every plan explicitly states tracked domain limits, prompt schedules, platform
              coverage, and page crawl capacity.
            </p>
          </div>

          {/* Billing Cycle Toggle */}
          <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => handleToggle(false)}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                !annual ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => handleToggle(true)}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                annual ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Annual (Save 21%)
            </button>
          </div>
        </div>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
          {plans.map((plan) => {
            const displayPrice = annual ? plan.annualPrice : plan.monthlyPrice;
            return (
              <div
                key={plan.id}
                className={`rounded-xl p-6 flex flex-col justify-between transition-colors ${
                  plan.highlighted
                    ? 'bg-[#0B1224] text-slate-100 border border-blue-500/60 shadow-xl'
                    : 'bg-slate-50 text-slate-900 border border-slate-200'
                }`}
              >
                <div className="space-y-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className={`font-display text-xl font-bold ${
                          plan.highlighted ? 'text-white' : 'text-slate-950'
                        }`}
                      >
                        {plan.name}
                      </h3>
                      {currentPlan &&
                        (currentPlan === plan.id ||
                          (currentPlan === 'scale' && plan.id === 'agency')) && (
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded border shrink-0 ${
                              plan.highlighted
                                ? 'bg-teal-500/20 text-teal-300 border-teal-400/50'
                                : 'bg-blue-100 text-blue-800 border-blue-200'
                            }`}
                          >
                            Current Plan
                          </span>
                        )}
                    </div>
                    <p
                      className={`text-xs mt-1 ${
                        plan.highlighted ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {plan.audience}
                    </p>
                  </div>

                  <div className="pt-1 pb-4 border-b border-slate-700/20">
                    {displayPrice === null ? (
                      <div
                        className={`font-display text-3xl font-bold ${
                          plan.highlighted ? 'text-white' : 'text-slate-950'
                        }`}
                      >
                        Custom
                      </div>
                    ) : (
                      <div className="flex items-baseline gap-1.5">
                        <span
                          className={`font-mono text-3xl font-bold tabular-nums ${
                            plan.highlighted ? 'text-white' : 'text-slate-950'
                          }`}
                        >
                          ${displayPrice}
                        </span>
                        <span
                          className={`text-xs ${
                            plan.highlighted ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          / month
                        </span>
                      </div>
                    )}
                    <p
                      className={`text-xs mt-1.5 ${
                        plan.highlighted ? 'text-teal-300' : 'text-slate-500'
                      }`}
                    >
                      {plan.priceNote}
                    </p>
                  </div>

                  <ul className="space-y-3 text-xs">
                    {plan.allowances.map((item) => (
                      <li key={item.label} className="flex items-start gap-2.5">
                        <Check
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            plan.highlighted ? 'text-teal-400' : 'text-blue-700'
                          }`}
                        />
                        <div>
                          <span
                            className={
                              plan.highlighted ? 'text-slate-400' : 'text-slate-500'
                            }
                          >
                            {item.label}:{' '}
                          </span>
                          <span
                            className={`font-semibold ${
                              plan.highlighted ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {item.value}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-6 mt-6">
                  <button
                    type="button"
                    onClick={() => handlePlanClick(plan)}
                    className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      plan.highlighted
                        ? 'bg-blue-600 hover:bg-blue-500 text-white'
                        : 'bg-[#0B1224] hover:bg-[#111A36] text-white'
                    }`}
                  >
                    <span>{plan.ctaLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Why Teams Upgrade Beyond Starter */}
        <div className="mt-10 bg-slate-50 border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="md:col-span-1">
            <div className="text-xs font-semibold text-blue-700">Why Choose Growth or Scale</div>
            <div className="font-display text-lg font-bold text-slate-950 mt-1">
              Starter tests the waters. Paid plans drive outcomes.
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">280x Daily Prompt Depth</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Move from 5 weekly manual checks to 200+ automated daily runs across buyer intent stages.
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">All 8 LLMs + Citations</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Unlock Claude, Gemini, AI Overviews, Copilot, Grok, DeepSeek, and missing citation alerts.
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-slate-900">Actionable Schema Fixes</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Expand from a 15-page summary to 500–2,500 weekly audited pages with copy-ready JSON-LD.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
