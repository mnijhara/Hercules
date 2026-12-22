import React from 'react';
import { ArrowRight, Bot, CalendarDays, ShieldCheck, UserRound } from 'lucide-react';

interface OperatingRhythmSectionProps {
  onOpenBookModal: () => void;
}

const first30Days = [
  {
    phase: 'WEEK 1',
    title: 'Diagnose & stop the bleeding',
    summary:
      'Audit open hires, manager bottlenecks, pending people issues, and immediate exposure. Resolve the highest-urgency decisions first.',
    deliverable: 'People Priority & Risk Brief',
  },
  {
    phase: 'WEEK 2',
    title: 'Install repeatable workflows',
    summary:
      'Set up agreed AI workflows inside your existing channels (Slack, Meet, WhatsApp, or email) for candidate follow-ups, onboarding, and routine Q&A.',
    deliverable: 'Live Workspace Execution Layer',
  },
  {
    phase: 'WEEK 3–4',
    title: 'Build the leadership rhythm',
    summary:
      'Establish role scorecards, compensation bands, manager 1:1 habits, and a clear escalation path so people decisions stop interrupting your week.',
    deliverable: '30-Day Operating Cadence & Scorecard',
  },
];

const decisionBoundaries = [
  {
    area: 'Hiring & Offers',
    ai: 'Drafts JDs, scorecards, candidate nudges, interview summaries, and offer packets.',
    chro: 'Calibrates the hiring bar, senior role tradeoffs, closing strategy, and comp exceptions.',
  },
  {
    area: 'Onboarding & Daily Ops',
    ai: 'Runs pre-boarding checklists, answers routine policy questions, and tracks Day 7/30 follow-ups.',
    chro: 'Coaches new leaders and resolves friction that automation cannot see.',
  },
  {
    area: 'Performance & Exits',
    ai: 'Organizes timelines, objective documentation, and review meeting briefs.',
    chro: 'Owns sensitive feedback coaching, PIP design, termination judgement, and legal coordination.',
  },
  {
    area: 'Org Design & Compensation',
    ai: 'Compiles headcount scenarios, leveling templates, and structured planning docs.',
    chro: 'Advises founders on reporting lines, spans of control, promotion philosophy, and equity allocation.',
  },
  {
    area: 'Culture & Policy',
    ai: 'Drafts handbooks, team updates, and Q&A threads ready for review.',
    chro: 'Shapes operating principles, manager accountability, and executive alignment.',
  },
];

export const OperatingRhythmSection: React.FC<OperatingRhythmSectionProps> = ({ onOpenBookModal }) => (
  <section id="operating-rhythm" className="border-b border-slate-200 bg-white py-12 sm:py-20">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      {/* First 30 Days */}
      <div className="max-w-3xl">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-slate-700">
          <CalendarDays className="h-3.5 w-3.5 text-sky-600" />
          First 30 days
        </div>
        <h2 className="text-3xl font-extrabold leading-[1.08] tracking-[-0.025em] text-slate-950 sm:text-5xl">
          How an executive People function gets built in weeks, not quarters.
        </h2>
        <p className="mt-3 max-w-2xl text-[15px] leading-6 text-slate-600 sm:text-lg sm:leading-relaxed">
          Clear milestones, tangible deliverables, and a calm weekly cadence — so you never spend time managing HR.
        </p>
      </div>

      <div className="mt-8 grid items-stretch gap-4 md:grid-cols-3 md:gap-5">
        {first30Days.map((step) => (
          <article
            key={step.phase}
            className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/60 p-6 transition hover:border-slate-300 hover:bg-white hover:shadow-sm sm:rounded-3xl"
          >
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-sky-700">
              {step.phase}
            </span>
            <h3 className="mt-2 text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
              {step.title}
            </h3>
            <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">
              {step.summary}
            </p>
            <div className="mt-5 border-t border-slate-200/80 pt-3.5">
              <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Deliverable
              </span>
              <span className="mt-0.5 block text-xs font-bold text-slate-900">
                {step.deliverable}
              </span>
            </div>
          </article>
        ))}
      </div>

      {/* Decision Boundary Matrix */}
      <div className="mt-14 sm:mt-20">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-sky-800">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
              Governance &amp; accountability
            </div>
            <h3 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
              A sharp line between execution and judgement.
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">
              You shouldn&apos;t pay senior leadership to format checklists — and AI should never make a consequential call about a human being alone.
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:rounded-3xl">
          <div className="hidden grid-cols-[0.9fr_1.05fr_1.05fr] border-b border-slate-200 bg-slate-50 px-6 py-3.5 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-600 md:grid">
            <span>Operating Area</span>
            <span className="inline-flex items-center gap-1.5 text-sky-800">
              <Bot className="h-3.5 w-3.5 text-sky-600" /> Hercules AI · Execution
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-900">
              <UserRound className="h-3.5 w-3.5 text-slate-700" /> Fractional CHRO · Judgement
            </span>
          </div>

          <div className="divide-y divide-slate-200/80">
            {decisionBoundaries.map((row) => (
              <div
                key={row.area}
                className="grid gap-3 px-5 py-4 md:grid-cols-[0.9fr_1.05fr_1.05fr] md:gap-6 md:px-6 md:py-5"
              >
                <div className="text-sm font-extrabold text-slate-950">{row.area}</div>
                <div className="text-[13px] leading-5.5 text-slate-600">
                  <span className="mb-1 flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-700 md:hidden">
                    <Bot className="h-3 w-3" /> Hercules AI
                  </span>
                  {row.ai}
                </div>
                <div className="text-[13px] leading-5.5 text-slate-800 font-medium">
                  <span className="mb-1 flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600 md:hidden">
                    <UserRound className="h-3 w-3" /> Fractional CHRO
                  </span>
                  {row.chro}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-7 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-5 sm:flex-row sm:items-center sm:px-7">
          <div>
            <p className="text-sm font-extrabold text-slate-950 sm:text-base">
              Want a candid read on your top 3 People priorities?
            </p>
            <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
              Start with a focused intro conversation — no slides, no multi-year commitment.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenBookModal}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-slate-900 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800"
          >
            <span>Book Week-1 Diagnostic</span>
            <ArrowRight className="h-4 w-4 text-sky-400" />
          </button>
        </div>
      </div>
    </div>
  </section>
);
