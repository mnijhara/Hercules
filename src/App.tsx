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
import { PricingSection } from './components/PricingSection';
import { FaqSection } from './components/FaqSection';
import { CallbackFormSection } from './components/CallbackFormSection';
import { Footer } from './components/Footer';
import { UserRound } from 'lucide-react';
import { track } from './analytics';

const AdminDashboard = React.lazy(() => import('./AdminDashboard'));

// Heavy interactive code most visitors never open (the video walkthrough
// alone is ~800 lines) is split out of the initial bundle and fetched
// only when actually requested; the AI demo section below the fold loads
// in parallel instead of blocking first paint/interaction of the hero.
const WorkspaceAIDemoSection = React.lazy(() =>
  import('./components/WorkspaceAIDemoSection').then((m) => ({ default: m.WorkspaceAIDemoSection }))
);
const VideoDemoModal = React.lazy(() =>
  import('./components/VideoDemoModal').then((m) => ({ default: m.VideoDemoModal }))
);
const AddSlackModal = React.lazy(() =>
  import('./components/AddSlackModal').then((m) => ({ default: m.AddSlackModal }))
);
const BookChroModal = React.lazy(() =>
  import('./components/BookChroModal').then((m) => ({ default: m.BookChroModal }))
);

const modalFallback = (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 text-sm font-semibold text-white"
    role="status"
    aria-live="polite"
  >
    Loading…
  </div>
);

export default function App() {
  const [isVideoDemoOpen, setIsVideoDemoOpen] = useState(false);
  const [isAddSlackOpen, setIsAddSlackOpen] = useState(false);
  const [isBookChroOpen, setIsBookChroOpen] = useState(false);
  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [calculatorContext, setCalculatorContext] = useState<CalculatorContext | null>(null);
  const [showFloatingWidget, setShowFloatingWidget] = useState(false);
  // Lazy modals mount on first open and stay mounted afterwards, so
  // closing one does not discard anything the visitor already typed.
  const [everOpened, setEverOpened] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const opened = [
      isVideoDemoOpen && 'video',
      isAddSlackOpen && 'setup',
      isBookChroOpen && 'chro',
    ].filter(Boolean) as string[];
    if (opened.some((key) => !everOpened.has(key))) {
      setEverOpened((prev) => new Set([...prev, ...opened]));
    }
  }, [isVideoDemoOpen, isAddSlackOpen, isBookChroOpen, everOpened]);

  const openSetupModal = (options?: { plan?: string; calc?: CalculatorContext }) => {
    setSelectedPlan(options?.plan ?? null);
    setCalculatorContext(options?.calc ?? null);
    setIsAddSlackOpen(true);
  };

  useEffect(() => {
    if (window.location.pathname.replace(/\/+$/, '') === '/admin') return;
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
    if (window.location.pathname.replace(/\/+$/, '') === '/admin') return;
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

  if (window.location.pathname.replace(/\/+$/, '') === '/admin') {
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
        <Suspense
          fallback={
            <section id="workspace-ai" className="flex min-h-[480px] items-center justify-center bg-slate-50 text-sm font-semibold text-slate-500" role="status" aria-live="polite">
              Loading the workspace demo…
            </section>
          }
        >
          <WorkspaceAIDemoSection onOpenAddSlackModal={() => openSetupModal()} />
        </Suspense>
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
      <Footer onOpenAddSlackModal={() => openSetupModal()} />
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
      {(isVideoDemoOpen || everOpened.has('video')) && (
        <Suspense fallback={modalFallback}>
          <VideoDemoModal
            isOpen={isVideoDemoOpen}
            onClose={() => setIsVideoDemoOpen(false)}
            onOpenAddSlackModal={() => {
              setIsVideoDemoOpen(false);
              openSetupModal();
            }}
          />
        </Suspense>
      )}
      {(isAddSlackOpen || everOpened.has('setup')) && (
        <Suspense fallback={modalFallback}>
          <AddSlackModal
            isOpen={isAddSlackOpen}
            onClose={() => setIsAddSlackOpen(false)}
            selectedPlan={selectedPlan}
            calculatorContext={calculatorContext}
          />
        </Suspense>
      )}
      {(isBookChroOpen || everOpened.has('chro')) && (
        <Suspense fallback={modalFallback}>
          <BookChroModal isOpen={isBookChroOpen} onClose={() => setIsBookChroOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
