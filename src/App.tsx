/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { ProblemSection } from './components/ProblemSection';
import { ProductOverviewSection } from './components/ProductOverviewSection';
import { OperatingRhythmSection } from './components/OperatingRhythmSection';
import { FounderCalculatorSection, type CalculatorContext } from './components/FounderCalculatorSection';
import { WorkspaceAIDemoSection } from './components/WorkspaceAIDemoSection';
import { PricingSection } from './components/PricingSection';
import { FaqSection } from './components/FaqSection';
import { CallbackFormSection } from './components/CallbackFormSection';
import { VideoDemoModal } from './components/VideoDemoModal';
import { AddSlackModal } from './components/AddSlackModal';
import { BookChroModal } from './components/BookChroModal';
import { LegalInfoModal, type LegalTab } from './components/LegalInfoModal';
import { Footer } from './components/Footer';
import { UserRound } from 'lucide-react';
import { track } from './analytics';

const AdminDashboard = React.lazy(() => import('./AdminDashboard'));

export default function App() {
  const [isVideoDemoOpen, setIsVideoDemoOpen] = useState(false);
  const [isAddSlackOpen, setIsAddSlackOpen] = useState(false);
  const [isBookChroOpen, setIsBookChroOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [calculatorContext, setCalculatorContext] = useState<CalculatorContext | null>(null);
  const [showFloatingWidget, setShowFloatingWidget] = useState(false);

  const openSetupModal = (options?: { plan?: string; calc?: CalculatorContext }) => {
    setSelectedPlan(options?.plan ?? null);
    setCalculatorContext(options?.calc ?? null);
    setIsAddSlackOpen(true);
  };

  useEffect(() => {
    if (window.location.pathname === '/admin') return;
    track('page_view');
    let lastTracked = 0;
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest('input, textarea, select')) return;
      const interactive = target.closest('button, a[href]');
      if (!interactive) return;
      const now = Date.now();
      if (now - lastTracked < 300) return;
      lastTracked = now;
      const label = (interactive.getAttribute('aria-label') || interactive.textContent || '').slice(0, 80).replace(/\s+/g, ' ').trim();
      if (label) track('cta_click', label);
    };
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, []);

  useEffect(() => {
    if (window.location.pathname === '/admin') return;
    const hero = document.getElementById('how-it-works');
    const footer = document.querySelector('footer');
    if (!hero && !footer) return;
    let heroVisible = true;
    let footerVisible = false;
    const update = () => setShowFloatingWidget(!heroVisible && !footerVisible);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === hero) heroVisible = entry.isIntersecting;
          if (entry.target === footer) footerVisible = entry.isIntersecting;
        }
        update();
      },
      { threshold: 0.1 }
    );
    if (hero) observer.observe(hero);
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  if (window.location.pathname === '/admin') {
    return (
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-300">Loading dashboard…</div>}>
        <AdminDashboard />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-white text-slate-900 antialiased selection:bg-sky-500/20 selection:text-sky-950">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-sky-500 focus:px-4 focus:py-2 focus:text-xs focus:font-extrabold focus:text-slate-950 focus:shadow-xl focus:outline-none focus:ring-2 focus:ring-sky-300">
        Skip to main content
      </a>
      <Navbar
        onOpenVideoDemo={() => setIsVideoDemoOpen(true)}
        onOpenAddSlackModal={() => openSetupModal()}
        onOpenBookModal={() => setIsBookChroOpen(true)}
      />
      <main id="main-content">
        <HeroSection
          onOpenVideoDemo={() => setIsVideoDemoOpen(true)}
          onOpenBookModal={() => setIsBookChroOpen(true)}
        />
        <ProblemSection />
        <ProductOverviewSection
          onOpenAddSlackModal={() => openSetupModal()}
          onOpenBookModal={() => setIsBookChroOpen(true)}
        />
        <OperatingRhythmSection onOpenBookModal={() => setIsBookChroOpen(true)} />
        <WorkspaceAIDemoSection onOpenAddSlackModal={() => openSetupModal()} />
        <FounderCalculatorSection
          currency={currency}
          onCurrencyChange={setCurrency}
          onOpenAddSlackModal={(calc) => openSetupModal({ calc })}
        />
        <PricingSection
          currency={currency}
          onCurrencyChange={setCurrency}
          onSelectPlan={(plan) => openSetupModal({ plan })}
        />
        <FaqSection />
        <CallbackFormSection />
      </main>
      <Footer
        onOpenAddSlackModal={() => openSetupModal()}
        onOpenLegalModal={(tab) => setLegalTab(tab)}
      />
      {showFloatingWidget && (
        <button
          type="button"
          onClick={() => setIsBookChroOpen(true)}
          className="fixed bottom-6 right-6 z-30 hidden items-center gap-2 rounded-full border border-slate-700 bg-slate-900 px-4 py-3 font-bold text-white shadow-2xl shadow-slate-900/30 transition-all hover:scale-105 hover:bg-slate-800 active:scale-95 lg:flex"
          id="floating-chro-widget"
          title="Talk to a Fractional CHRO"
          aria-label="Talk to a Fractional CHRO"
        >
          <UserRound className="h-5 w-5 text-sky-400" />
          <span className="text-xs font-extrabold uppercase tracking-wider">Talk to a Fractional CHRO</span>
        </button>
      )}
      <VideoDemoModal
        isOpen={isVideoDemoOpen}
        onClose={() => setIsVideoDemoOpen(false)}
        onOpenAddSlackModal={() => {
          setIsVideoDemoOpen(false);
          openSetupModal();
        }}
      />
      <AddSlackModal
        isOpen={isAddSlackOpen}
        onClose={() => setIsAddSlackOpen(false)}
        selectedPlan={selectedPlan}
        calculatorContext={calculatorContext}
      />
      <BookChroModal isOpen={isBookChroOpen} onClose={() => setIsBookChroOpen(false)} />
      <LegalInfoModal
        activeTab={legalTab}
        onChangeTab={(tab) => setLegalTab(tab)}
        onClose={() => setLegalTab(null)}
      />
    </div>
  );
}
