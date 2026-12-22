import React, { useState } from 'react';
import { PRICING_PLANS } from '../data/herculesData';
import { Check, Zap, MessageSquare, ArrowRight, ChevronDown } from 'lucide-react';

interface PricingSectionProps {
  currency: 'INR' | 'USD';
  onCurrencyChange: (currency: 'INR' | 'USD') => void;
  onSelectPlan: (planName: string) => void;
}

const getPlanCtaLabel = (planId: string) => {
  if (planId === 'tier-3') return 'Request custom scope';
  if (planId === 'tier-2') return 'Start with CHRO + AI';
  return 'Start with Fractional CHRO';
};

export const PricingSection: React.FC<PricingSectionProps> = ({
  currency,
  onCurrencyChange,
  onSelectPlan,
}) => {
  const [annualBilling, setAnnualBilling] = useState(true);
  const [showComparison, setShowComparison] = useState(false);

  return (
    <section id="pricing" className="relative border-b border-slate-200 bg-slate-50 py-10 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-7 max-w-3xl text-center sm:mb-10">
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-mono font-bold text-sky-800">
            <Zap className="h-3.5 w-3.5 text-sky-600" />PRICING
          </div>
          <h2 className="text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-5xl">
            Senior HR leadership. <br className="hidden sm:inline" />
            <span className="text-sky-600">AI-powered execution.</span>
          </h2>
          <p className="mb-5 mt-2.5 text-[15px] font-normal leading-6 text-slate-600 sm:mb-7 sm:text-lg sm:leading-relaxed">
            Every Hercules plan combines Fractional CHRO leadership with an AI HR workforce. Choose the level of support that fits your team today, then scale as you grow.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            <div className="inline-flex items-center rounded-full border border-slate-300 bg-slate-200/80 p-1 shadow-inner" role="group" aria-label="Billing interval">
              <button
                type="button"
                aria-pressed={!annualBilling}
                onClick={() => setAnnualBilling(false)}
                className={`rounded-full px-4 py-1.5 text-[11px] font-bold transition-all ${!annualBilling ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-700 hover:text-slate-900'}`}
              >
                Monthly
              </button>
              <button
                type="button"
                aria-pressed={annualBilling}
                onClick={() => setAnnualBilling(true)}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[11px] font-bold transition-all ${annualBilling ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-700 hover:text-slate-900'}`}
              >
                <span>Annual</span>
                <span className="rounded-full border border-sky-200 bg-sky-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-sky-800">Save 20%</span>
              </button>
            </div>

            <div className="inline-flex items-center rounded-full border border-slate-300 bg-slate-200/80 p-1 shadow-inner" role="group" aria-label="Pricing currency">
              <button
                type="button"
                aria-pressed={currency === 'INR'}
                onClick={() => onCurrencyChange('INR')}
                className={`rounded-full px-3.5 py-1.5 text-[11px] font-bold transition-all ${currency === 'INR' ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-700 hover:text-slate-900'}`}
              >
                ₹ INR
              </button>
              <button
                type="button"
                aria-pressed={currency === 'USD'}
                onClick={() => onCurrencyChange('USD')}
                className={`rounded-full px-3.5 py-1.5 text-[11px] font-bold transition-all ${currency === 'USD' ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-700 hover:text-slate-900'}`}
              >
                $ USD
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3 lg:gap-6">
          {PRICING_PLANS.map((plan) => {
            const isUsd = currency === 'USD';
            const price = isUsd
              ? (annualBilling ? (plan.priceAnnualUsd || 0) : (plan.priceMonthlyUsd || 0))
              : (annualBilling ? plan.priceAnnual : plan.priceMonthly);
            const isCustomPricing = price === 0;
            const priceDisplay = isCustomPricing
              ? 'Custom'
              : (isUsd ? `$${price.toLocaleString('en-US')}` : `₹${price.toLocaleString('en-IN')}`);

            return (
              <div
                key={plan.id}
                className={`relative flex h-full flex-col rounded-2xl p-6 transition-all duration-300 sm:rounded-3xl sm:p-7 ${
                  plan.highlighted
                    ? 'border-2 border-sky-600 bg-white shadow-xl shadow-sky-500/10'
                    : 'border border-slate-200 bg-white shadow-sm hover:border-slate-300 hover:shadow-md'
                }`}
              >
                {plan.highlighted && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-sky-600 px-4 py-1 text-[9px] font-extrabold uppercase tracking-widest text-white shadow-md">
                    {plan.badge || 'Most Popular'}
                  </div>
                )}
                <div className="flex flex-1 flex-col">
                  <h3 className="mb-1 text-xl font-extrabold text-slate-900 sm:text-2xl">{plan.name}</h3>
                  <p className="mb-4 min-h-[60px] text-xs leading-5 text-slate-600">{plan.tagline}</p>
                  <div className="mb-5 rounded-xl border border-slate-200/90 bg-slate-50 p-4 sm:rounded-2xl">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl font-extrabold text-slate-900 sm:text-4xl">{priceDisplay}</span>
                      {!isCustomPricing && <span className="text-xs font-semibold text-slate-500">/ month</span>}
                    </div>
                    <span className="mt-1 block font-mono text-[10px] font-bold text-sky-700">
                      {plan.teamSizeLimit}{annualBilling && !isCustomPricing ? ' · billed annually' : ''}
                    </span>
                  </div>
                  <div className="mb-6 flex-1 space-y-2.5">
                    <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-sky-800">What you get</span>
                    <ul className="space-y-2.5 text-xs text-slate-700">
                      {plan.features.map((feat, fi) => (
                        <li key={fi} className="flex items-start gap-2.5">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectPlan(`${plan.name} (${annualBilling ? 'Annual' : 'Monthly'}, ${currency})`)}
                  className={`mt-auto flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-xs font-extrabold uppercase tracking-wider transition-all ${
                    plan.highlighted
                      ? 'bg-slate-900 text-white shadow-md hover:bg-slate-800 active:scale-[0.98]'
                      : 'border border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200 active:scale-[0.98]'
                  }`}
                >
                  <MessageSquare className="h-4 w-4 text-sky-500" />
                  <span>{getPlanCtaLabel(plan.id)}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-700 shadow-sm lg:grid-cols-4 lg:gap-4">
          {[
            'No multi-year lock-in',
            '30-day notice to pause or switch',
            'Approval required before tool access',
            'Written scope confirmed before billing',
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 font-semibold">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{item}</span>
            </div>
          ))}
        </div>

        {/* Feature Comparison Matrix Toggle */}
        <div className="mt-8 text-center sm:mt-10">
          <button
            type="button"
            aria-expanded={showComparison}
            aria-controls="plan-comparison-table"
            onClick={() => setShowComparison(!showComparison)}
            className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-bold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50"
          >
            <span>{showComparison ? 'Hide feature comparison' : 'Compare all plan features'}</span>
            <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${showComparison ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Expandable Comparison Table */}
        {showComparison && (
          <div id="plan-comparison-table" className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:mt-8 sm:rounded-3xl">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                    <th className="p-4 font-bold sm:p-5">Feature Breakdown</th>
                    <th className="p-4 font-extrabold text-slate-900 sm:p-5">Fractional CHRO</th>
                    <th className="p-4 font-extrabold text-sky-700 sm:p-5">CHRO + AI Workforce</th>
                    <th className="p-4 font-extrabold text-slate-900 sm:p-5">Enterprise CHRO + AI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600">
                  <tr className="bg-slate-50/50 font-bold text-slate-900">
                    <td colSpan={4} className="px-4 py-2 text-[11px] uppercase tracking-wider text-sky-800 sm:px-5">
                      Strategic Leadership
                    </td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Dedicated Fractional CHRO</td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Strategic advisory</td>
                    <td className="p-4 font-semibold text-sky-800 sm:p-5">Active leadership partner</td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Dedicated executive capacity</td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Founder Strategy Syncs</td>
                    <td className="p-4 sm:p-5">Bi-weekly</td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Weekly priority sync</td>
                    <td className="p-4 sm:p-5">On-demand executive access</td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Org Design &amp; Career Bands</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Comp &amp; Equity Benchmarks</td>
                    <td className="p-4 sm:p-5">Standard ranges</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Role-level benchmarks</span></td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Bespoke ESOP &amp; comp modeling</td>
                  </tr>

                  <tr className="bg-slate-50/50 font-bold text-slate-900">
                    <td colSpan={4} className="px-4 py-2 text-[11px] uppercase tracking-wider text-sky-800 sm:px-5">
                      AI HR Workforce
                    </td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Workspace AI (Slack, Meet, WhatsApp, Email)</td>
                    <td className="p-4 sm:p-5">Core workflows</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Configured workflows</span></td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Custom workflows &amp; Teams</td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Onboarding Workflows</td>
                    <td className="p-4 sm:p-5">Templates</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Repeatable checklists</span></td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Multi-department automation</td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">HR Policy &amp; Handbook Drafting</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">HRIS &amp; Payroll Coordination</td>
                    <td className="p-4 sm:p-5">Self-serve guidance</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Setup assisted</span></td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Scoped API &amp; SSO integration</td>
                  </tr>

                  <tr className="bg-slate-50/50 font-bold text-slate-900">
                    <td colSpan={4} className="px-4 py-2 text-[11px] uppercase tracking-wider text-sky-800 sm:px-5">
                      Oversight &amp; Support SLA
                    </td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Sensitive Issue Escalation</td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                    <td className="p-4 sm:p-5"><span className="inline-flex items-center gap-1.5 font-medium text-slate-900"><Check className="h-4 w-4 text-sky-600" /> Included</span></td>
                  </tr>
                  <tr>
                    <td className="p-4 sm:p-5">Target Response Window</td>
                    <td className="p-4 sm:p-5">&lt; 24 business hours</td>
                    <td className="p-4 font-semibold text-sky-800 sm:p-5">&lt; 4 business hours</td>
                    <td className="p-4 font-semibold text-slate-900 sm:p-5">Priority escalation SLA</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
