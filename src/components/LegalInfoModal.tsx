import React from 'react';
import { ShieldCheck, FileText, X } from 'lucide-react';
import { useModalFocus } from './useModalFocus';

export type LegalTab = 'privacy' | 'terms';

interface LegalInfoModalProps {
  activeTab: LegalTab | null;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

export const LegalInfoModal: React.FC<LegalInfoModalProps> = ({ activeTab, onChangeTab, onClose }) => {
  const isOpen = activeTab !== null;
  const dialogRef = useModalFocus(isOpen, onClose);
  if (!isOpen || !activeTab) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-3 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hercules-legal-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative my-4 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl outline-none sm:rounded-3xl"
      >
        <div className="flex items-start justify-between border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-7 sm:py-5">
          <div>
            <div className="mb-1.5 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-sky-800">
              {activeTab === 'privacy' ? <ShieldCheck className="h-3.5 w-3.5 text-sky-600" /> : <FileText className="h-3.5 w-3.5 text-sky-600" />}
              <span>{activeTab === 'privacy' ? 'Privacy & Data Security' : 'Terms of Service'}</span>
            </div>
            <h2 id="hercules-legal-title" className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              {activeTab === 'privacy' ? 'How Hercules handles your data' : 'Service terms overview'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal details"
            className="rounded-full bg-white p-2 text-slate-500 ring-1 ring-slate-200 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-200 bg-white px-5 py-2.5 sm:px-7" role="tablist" aria-label="Legal documents">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'privacy'}
            onClick={() => onChangeTab('privacy')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === 'privacy' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Privacy &amp; Security
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'terms'}
            onClick={() => onChangeTab('terms')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              activeTab === 'terms' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Terms of Service
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-5 text-sm leading-6 text-slate-600 sm:px-7 sm:py-6">
          {activeTab === 'privacy' ? (
            <>
              <section>
                <h3 className="font-bold text-slate-900">1. What this website collects</h3>
                <p className="mt-1">
                  When you submit a callback, workspace setup, or CHRO conversation form, we store the contact details and context you enter solely to follow up on your request. Basic privacy-preserving usage events (page views and button clicks) use a hashed session identifier.
                </p>
              </section>
              <section>
                <h3 className="font-bold text-slate-900">2. Interactive AI demo</h3>
                <p className="mt-1">
                  Please do not paste real employee personal data, salaries, or confidential HR records into the public website demo. Production engagements run in isolated organization-scoped workspaces confirmed with you before any integration is connected.
                </p>
              </section>
              <section>
                <h3 className="font-bold text-slate-900">3. Workspace data &amp; AI training</h3>
                <p className="mt-1">
                  Customer documents, candidate information, and people records are isolated per engagement and are not used to train public foundation models. Access permissions are confirmed with you prior to connecting Slack, email, or HRIS tools.
                </p>
              </section>
              <section>
                <h3 className="font-bold text-slate-900">4. Retention &amp; deletion requests</h3>
                <p className="mt-1">
                  To request access, correction, or deletion of any inquiry submitted through this site, leave a note via the callback form at the bottom of the page and our team will respond directly.
                </p>
              </section>
            </>
          ) : (
            <>
              <section>
                <h3 className="font-bold text-slate-900">1. Informational overview</h3>
                <p className="mt-1">
                  This website outlines Hercules HR&apos;s Fractional CHRO and AI-assisted HR workflow offerings. Calculator estimates, demo walkthroughs, and sample AI replies are illustrative planning aids — not binding quotes, guarantees, or employment advice.
                </p>
              </section>
              <section>
                <h3 className="font-bold text-slate-900">2. Human judgement &amp; legal advice</h3>
                <p className="mt-1">
                  AI-prepared drafts, policies, and summaries are reviewed before use. Consequential employment, compliance, and separation decisions require human judgement and, where appropriate, jurisdiction-specific legal counsel.
                </p>
              </section>
              <section>
                <h3 className="font-bold text-slate-900">3. Flexible engagements</h3>
                <p className="mt-1">
                  Specific deliverables, SLAs, data-processing terms, and billing cycles are confirmed in a written statement of work prior to onboarding. Plans may be adjusted or paused with 30 days written notice as stated in your agreement.
                </p>
              </section>
              <section>
                <h3 className="font-bold text-slate-900">4. No automatic workspace access</h3>
                <p className="mt-1">
                  Submitting a setup form never automatically connects Hercules to your Slack, Google Workspace, payroll, or HRIS accounts. Integrations are enabled only after explicit approval from your team.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-7">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-slate-900 px-5 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
