import React from 'react';
import { AlertCircle, ArrowRight, Clock, Shield, Users } from 'lucide-react';

const problems = [
  {
    number: '01',
    title: 'Hiring misses compound fast',
    text: 'Between 10 and 80 people, one misaligned senior hire stalls product velocity and morale for months. Role calibration, bar-raising, and offer strategy need experienced judgement.',
    icon: Clock,
    tone: 'text-sky-700',
  },
  {
    number: '02',
    title: 'Every manager escalates to you',
    text: 'First-time leads do not yet have playbooks for feedback, leveling, or tough conversations — so onboarding, requests, and follow-ups quietly land back on the founder’s desk.',
    icon: Users,
    tone: 'text-slate-800',
  },
  {
    number: '03',
    title: 'High-stakes calls need a sounding board',
    text: 'Performance exits, co-founder alignment, comp exceptions, and retention risks deserve calm, confidential guidance backed by clean documentation — not improvised late-night decisions.',
    icon: Shield,
    tone: 'text-indigo-700',
  },
];

export const ProblemSection: React.FC = () => (
  <section id="the-problem" className="border-b border-slate-200 bg-slate-50 py-12 sm:py-16">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      <div className="mb-7 max-w-3xl sm:mb-10">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-sky-800">
          <AlertCircle className="h-3.5 w-3.5 text-sky-600" />
          The inflection point
        </div>
        <h2 className="text-3xl font-extrabold leading-[1.08] tracking-[-0.025em] text-slate-950 sm:text-5xl">
          People work quietly becomes the CEO&apos;s second job.
        </h2>
        <p className="mt-3 max-w-2xl text-[15px] leading-6 text-slate-600 sm:text-lg sm:leading-relaxed">
          Most high-growth teams hit real organizational complexity long before they are ready to hire a full-time Chief People Officer.
        </p>
      </div>

      <div className="grid items-stretch gap-4 md:grid-cols-3 md:gap-5">
        {problems.map(({ number, title, text, icon: Icon, tone }) => (
          <article key={number} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:rounded-3xl sm:p-7">
            <div className={`mb-4 flex items-center justify-between ${tone}`}>
              <span className="font-mono text-xl font-black sm:text-2xl">{number}</span>
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">{title}</h3>
            <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{text}</p>
          </article>
        ))}
      </div>

      <div className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-6 sm:px-7">
        <div>
          <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Without Hercules
          </span>
          <p className="mt-0.5 text-sm font-semibold text-slate-700">
            Founder acts as HR helpdesk, hiring coordinator, and escalation queue.
          </p>
        </div>
        <ArrowRight className="hidden h-5 w-5 text-sky-600 sm:block" aria-hidden="true" />
        <div>
          <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-sky-700">
            With Hercules
          </span>
          <p className="mt-0.5 text-sm font-bold text-slate-950">
            Fractional CHRO owns strategy &amp; tough calls. AI executes the repeatable work.
          </p>
        </div>
      </div>
    </div>
  </section>
);
