import React from 'react';
import { ArrowRight, Calculator, Play, Sparkles, UserRound } from 'lucide-react';

interface HeroSectionProps {
  onOpenVideoDemo: () => void;
  onOpenBookModal?: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onOpenVideoDemo, onOpenBookModal }) => (
  <section id="how-it-works" className="relative overflow-hidden border-b border-slate-200 bg-white pb-12 pt-[84px] sm:pb-16 sm:pt-28">
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(14,165,233,0.10),transparent_70%)]" />
    <div className="relative z-10 mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-800">
        <Sparkles className="h-3.5 w-3.5 text-sky-600" />
        <span>Fractional CHRO + AI HR Workforce</span>
      </div>
      <h1 className="mb-4 text-4xl font-extrabold leading-[1.06] tracking-[-0.03em] text-slate-900 sm:text-6xl md:text-7xl">
        Stop losing founder time <br className="hidden sm:inline" />
        <span className="text-sky-600">to people problems.</span>
      </h1>
      <p className="mx-auto mb-7 max-w-2xl text-base leading-relaxed text-slate-600 sm:mb-9 sm:text-xl">
        Get a senior Fractional CHRO as your strategic HR partner — backed by an AI HR workforce that handles the everyday work across your existing workspace.
      </p>

      <div className="mb-8 flex flex-col items-center justify-center gap-3 sm:mb-10 sm:flex-row">
        {onOpenBookModal ? (
          <button
            type="button"
            onClick={onOpenBookModal}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-slate-900/15 transition-all hover:bg-slate-800 active:scale-[0.98] sm:w-auto"
          >
            <UserRound className="h-4 w-4 text-sky-400" />
            <span>Talk to a Fractional CHRO</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={onOpenVideoDemo}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 py-3.5 text-sm font-bold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 active:scale-[0.98] sm:w-auto"
        >
          <Play className="h-3.5 w-3.5 fill-sky-600 text-sky-600" />
          <span>Watch interactive demo</span>
        </button>

        <a
          href="#calculator"
          className="flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-sky-700 transition hover:bg-sky-50 hover:text-sky-900 sm:w-auto"
        >
          <Calculator className="h-4 w-4" />
          <span>Estimate founder hours</span>
        </a>
      </div>

      <div className="mx-auto grid max-w-4xl grid-cols-2 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-4 sm:gap-6 sm:pt-7">
        <div>
          <div className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">&lt; 48 hrs</div>
          <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Target onboarding</div>
        </div>
        <div>
          <div className="text-xl font-black tracking-tight text-sky-700 sm:text-2xl">Human-led</div>
          <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Escalation on sensitive calls</div>
        </div>
        <div>
          <div className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">30 days</div>
          <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Notice to pause or switch</div>
        </div>
        <div>
          <div className="text-xl font-black tracking-tight text-emerald-700 sm:text-2xl">Your tools</div>
          <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Slack, Meet, WhatsApp & email</div>
        </div>
      </div>
    </div>
  </section>
);
