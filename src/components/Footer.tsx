import React from 'react';
import { MessageSquare } from 'lucide-react';
import type { LegalTab } from './LegalInfoModal';

interface FooterProps {
  onOpenAddSlackModal: () => void;
  onOpenLegalModal: (tab: LegalTab) => void;
}

const footerLinks = [
  ['#how-it-works', 'How it works'],
  ['#model', 'The model'],
  ['#operating-rhythm', 'First 30 days'],
  ['#workspace-ai', 'See it work'],
  ['#calculator', 'Founder calculator'],
  ['#pricing', 'Pricing'],
  ['#faq', 'FAQ'],
  ['#callback-form', 'Contact'],
];

export const Footer: React.FC<FooterProps> = ({ onOpenAddSlackModal, onOpenLegalModal }) => (
  <footer className="relative overflow-hidden border-t border-slate-800 bg-slate-900 pb-7 pt-8 text-slate-400 sm:pb-8 sm:pt-10">
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="grid gap-6 border-b border-slate-800 pb-7 md:grid-cols-2 lg:grid-cols-12 lg:gap-7">
        <div className="space-y-2.5 lg:col-span-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-sky-500 to-blue-600 p-0.5 shadow-sm">
              <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-slate-950 text-sm font-black text-white">H</div>
            </div>
            <span className="text-lg font-extrabold tracking-tight text-white">HERCULES HR</span>
          </div>
          <p className="max-w-md text-[13px] leading-5.5 text-slate-400">
            Fractional CHRO leadership with an AI HR workforce for hiring, people operations, manager support and follow-through across your existing workspace.
          </p>
          <span className="inline-flex rounded border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-[10px] text-sky-400">
            HUMAN JUDGEMENT · AI EXECUTION
          </span>
        </div>

        <div className="space-y-2.5 lg:col-span-3">
          <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-400">Explore</h4>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            {footerLinks.map(([href, label]) => (
              <li key={href}>
                <a href={href} className="transition-colors hover:text-white">{label}</a>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2.5 lg:col-span-3">
          <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-sky-400">Stay focused on growth</h4>
          <p className="text-xs leading-5 text-slate-400">
            Stop losing founder time to people problems. Start with a Fractional CHRO and add the AI workforce behind them.
          </p>
          <button
            type="button"
            onClick={onOpenAddSlackModal}
            className="flex items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-sky-400"
          >
            <MessageSquare className="h-3.5 w-3.5" /> Request workspace setup
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 pt-5 text-xs text-slate-400 md:flex-row md:items-center md:justify-between">
        <span>© 2026 Hercules HR · Fractional CHRO + AI workforce</span>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => onOpenLegalModal('privacy')}
            className="transition-colors hover:text-white"
          >
            Privacy &amp; Data Security
          </button>
          <button
            type="button"
            onClick={() => onOpenLegalModal('terms')}
            className="transition-colors hover:text-white"
          >
            Terms of Service
          </button>
        </div>
      </div>
    </div>
  </footer>
);
