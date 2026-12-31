import React, { useEffect, useRef, useState } from 'react';
import { X, MessageSquare, CheckCircle2, ShieldCheck, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { useModalFocus } from './useModalFocus';
import { LeadHoneypotField } from './LeadSpamTrap';
import { submitLead } from '../leadSubmission';
import type { CalculatorContext } from './FounderCalculatorSection';

interface AddSlackModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPlan?: string | null;
  calculatorContext?: CalculatorContext | null;
}

const CHANNELS = ['Slack', 'Microsoft Teams', 'WhatsApp', 'Google Meet', 'Gmail / Email', 'Other workspace'];
const TEAM_SIZES = ['1–10 people', '11–25 people', '26–50 people', '51+ people'];

const teamSizeBucket = (count?: number) => {
  if (!count) return TEAM_SIZES[1];
  if (count <= 10) return TEAM_SIZES[0];
  if (count <= 25) return TEAM_SIZES[1];
  if (count <= 50) return TEAM_SIZES[2];
  return TEAM_SIZES[3];
};

export const AddSlackModal: React.FC<AddSlackModalProps> = ({
  isOpen,
  onClose,
  selectedPlan,
  calculatorContext,
}) => {
  const [step, setStep] = useState<'form' | 'success'>('form');
  const [workspaceName, setWorkspaceName] = useState('');
  const [founderEmail, setFounderEmail] = useState('');
  const [teamSize, setTeamSize] = useState(TEAM_SIZES[1]);
  const [channels, setChannels] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [delivery, setDelivery] = useState<'webhook' | 'local_inbox' | null>(null);
  const dialogRef = useModalFocus(isOpen, onClose);
  const [honeypot, setHoneypot] = useState('');
  const formStartedAtRef = useRef(Date.now());
  // Bumped on every open: a submission still in flight when the modal is
  // closed and reopened must not mark the fresh form as submitted.
  const submitGenerationRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return;
    submitGenerationRef.current += 1;
    setStep('form');
    setError('');
    setSubmitting(false);
    setDelivery(null);
    setWorkspaceName('');
    setFounderEmail('');
    setTeamSize(teamSizeBucket(calculatorContext?.teamSize));
    setChannels([]);
    setHoneypot('');
    formStartedAtRef.current = Date.now();
  }, [isOpen, calculatorContext]);

  if (!isOpen) return null;

  const toggleChannel = (channel: string) =>
    setChannels((current) =>
      current.includes(channel) ? current.filter((item) => item !== channel) : [...current, channel]
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const generation = submitGenerationRef.current;
    setError('');
    const cleanWorkspaceName = workspaceName.trim();
    const cleanFounderEmail = founderEmail.trim();
    if (!cleanWorkspaceName) { setError('Enter your company or startup name.'); return; }
    if (!cleanFounderEmail) { setError('Enter your email address.'); return; }
    if (channels.length === 0) { setError('Select at least one workspace channel so we know where to start.'); return; }
    setSubmitting(true);

    const contextLines = [
      `Requested workspace setup for: ${channels.join(', ')}`,
      selectedPlan ? `Interested plan: ${selectedPlan}` : '',
      calculatorContext
        ? `Calculator estimate: ${calculatorContext.teamSize} people, ~${calculatorContext.hoursPerMonth} hrs/mo, ${calculatorContext.annualValueFormatted}/yr`
        : '',
    ].filter(Boolean);

    try {
      const data = await submitLead({
        name: cleanWorkspaceName,
        company: cleanWorkspaceName,
        email: cleanFounderEmail,
        teamSize,
        topic: selectedPlan || 'Workspace setup request',
        notes: contextLines.join(' | '),
        source: 'workspace-deployment-request',
        company_fax: honeypot,
        formStartedAt: formStartedAtRef.current,
      }, 'We could not submit the setup request. Please try again.');
      if (generation !== submitGenerationRef.current) return;
      setWorkspaceName(cleanWorkspaceName);
      setFounderEmail(cleanFounderEmail);
      setDelivery(data.delivery);
      setStep('success');
    } catch (err) {
      if (generation !== submitGenerationRef.current) return;
      setError(err instanceof Error ? err.message : 'We could not submit the setup request. Please try again.');
    } finally {
      if (generation === submitGenerationRef.current) setSubmitting(false);
    }
  };

  const handleClose = () => {
    setStep('form');
    setError('');
    setSubmitting(false);
    setDelivery(null);
    setWorkspaceName('');
    setFounderEmail('');
    setTeamSize(TEAM_SIZES[1]);
    setChannels([]);
    onClose();
  };

  const confirmation = delivery === 'webhook'
    ? `Thanks — we'll follow up with ${founderEmail} within one business day to confirm onboarding steps for ${workspaceName || 'your workspace'} before anything is connected.`
    : `Thanks — we've saved your request for ${workspaceName || 'your workspace'} and will reach out to ${founderEmail} shortly before anything is connected.`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-3 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hercules-workspace-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative my-4 w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xl outline-none sm:my-8 sm:rounded-3xl sm:p-8"
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close workspace setup form"
          className="absolute right-4 top-4 rounded-full bg-slate-100 p-2 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 sm:right-6 sm:top-6"
        >
          <X className="h-5 w-5" />
        </button>

        {step === 'form' ? (
          <div>
            <div className="mb-5 pr-8">
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-sky-800">
                <MessageSquare className="h-3.5 w-3.5 text-sky-600" />
                WORKSPACE SETUP REQUEST
              </div>
              <h3 id="hercules-workspace-title" className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                Put Hercules in your workspace
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Tell us where your team works. We confirm onboarding steps with you before connecting anything.
              </p>
              {(selectedPlan || calculatorContext) && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {selectedPlan && (
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-800">
                      Plan: {selectedPlan}
                    </span>
                  )}
                  {calculatorContext && (
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[10px] font-bold text-slate-700">
                      Est: ~{calculatorContext.hoursPerMonth} hrs/mo ({calculatorContext.annualValueFormatted}/yr)
                    </span>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="relative space-y-3.5">
              <LeadHoneypotField id="workspace-company-fax" value={honeypot} onChange={setHoneypot} />
              <div>
                <label htmlFor="workspace-company" className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Company / Startup Name *
                </label>
                <input
                  id="workspace-company"
                  type="text"
                  required
                  maxLength={160}
                  autoComplete="organization"
                  placeholder="Your company"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="workspace-email" className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Founder Email *
                </label>
                <input
                  id="workspace-email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@company.com"
                  value={founderEmail}
                  onChange={(e) => setFounderEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Team size
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {TEAM_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={teamSize === size}
                      onClick={() => setTeamSize(size)}
                      className={`rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                        teamSize === size
                          ? 'border-slate-900 bg-slate-900 font-bold text-white shadow-sm'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              <fieldset>
                <legend className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                  Where should Hercules work first? *
                </legend>
                <p className="mb-1.5 text-[11px] leading-4 text-slate-500">
                  Availability is confirmed before anything is connected.
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {CHANNELS.map((channel) => (
                    <label
                      key={channel}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 transition ${
                        channels.includes(channel)
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={channels.includes(channel)}
                        onChange={() => toggleChannel(channel)}
                        className="accent-sky-600"
                      />
                      <span>{channel}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-slate-900 py-3 text-xs font-extrabold uppercase tracking-wider text-white shadow-md transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin text-sky-400" /> : <MessageSquare className="h-4 w-4 text-sky-400" />}
                <span>{submitting ? 'Sending request…' : 'Request workspace setup'}</span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>

              <div className="flex items-center justify-center gap-1.5 font-mono text-[10px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Explicit approval required before connecting any tool.</span>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-4 py-4 text-center" role="status" aria-live="polite">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-sky-700">REQUEST RECEIVED</span>
              <h3 className="text-xl font-extrabold text-slate-900">We&apos;ll help set up Hercules</h3>
              <p className="mx-auto mt-1.5 max-w-sm text-xs leading-5 text-slate-600 sm:text-sm">{confirmation}</p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="rounded-full bg-slate-900 px-7 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
            >
              Return to Hercules
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
