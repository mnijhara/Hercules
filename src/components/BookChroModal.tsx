import React, { useEffect, useRef, useState } from 'react';
import { X, CheckCircle2, UserCheck, Send, Loader2, AlertCircle } from 'lucide-react';
import { useModalFocus } from './useModalFocus';
import { LeadHoneypotField } from './LeadSpamTrap';
import { submitLead } from '../leadSubmission';

interface BookChroModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const TOPICS = [
  'Org Design & Career Bands',
  'Executive Hiring & Compensation',
  'Employee Relations & Manager Support',
  'Founder Alignment & People Strategy',
  'Full Fractional CHRO Retainer',
];

const TEAM_SIZES = ['1–10 people', '11–25 people', '26–50 people', '51+ people'];

export const BookChroModal: React.FC<BookChroModalProps> = ({ isOpen, onClose }) => {
  const [selectedTopic, setSelectedTopic] = useState(TOPICS[0]);
  const [teamSize, setTeamSize] = useState(TEAM_SIZES[1]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const successRef = useRef<HTMLDivElement>(null);
  const [honeypot, setHoneypot] = useState('');
  const formStartedAtRef = useRef(Date.now());
  // Bumped on every open: a submission still in flight when the modal is
  // closed and reopened must not mark the fresh form as submitted.
  const submitGenerationRef = useRef(0);
  const dialogRef = useModalFocus(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    submitGenerationRef.current += 1;
    setSubmitted(false);
    setError('');
    setSubmitting(false);
    setSelectedTopic(TOPICS[0]);
    setTeamSize(TEAM_SIZES[1]);
    setName('');
    setEmail('');
    setPhone('');
    setNotes('');
    setHoneypot('');
    formStartedAtRef.current = Date.now();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const generation = submitGenerationRef.current;
    setError('');
    setSubmitting(true);
    try {
      await submitLead({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        topic: selectedTopic,
        teamSize,
        notes: notes.trim(),
        source: 'fractional-chro-booking',
        company_fax: honeypot,
        formStartedAt: formStartedAtRef.current,
      }, 'We could not submit your request. Please try again.');
      if (generation !== submitGenerationRef.current) return;
      setName(name.trim());
      setEmail(email.trim());
      setPhone(phone.trim());
      setNotes(notes.trim());
      setSubmitted(true);
      requestAnimationFrame(() => successRef.current?.focus());
    } catch (err) {
      if (generation !== submitGenerationRef.current) return;
      setError(err instanceof Error ? err.message : 'We could not submit your request. Please try again.');
    } finally {
      if (generation === submitGenerationRef.current) setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmitted(false);
    setError('');
    setSubmitting(false);
    setSelectedTopic(TOPICS[0]);
    setTeamSize(TEAM_SIZES[1]);
    setName('');
    setEmail('');
    setPhone('');
    setNotes('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-md sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hercules-chro-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative my-3 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-slate-900 shadow-2xl outline-none sm:my-8 sm:rounded-3xl"
      >
        <div className="relative flex shrink-0 items-start justify-between border-b border-slate-200 bg-slate-50 p-5 sm:p-7">
          <div className="space-y-1 pr-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-sky-800 shadow-sm">
              <UserCheck className="h-3.5 w-3.5 text-sky-600" />
              <span>Fractional CHRO consultation</span>
            </div>
            <h3 id="hercules-chro-title" className="pt-0.5 text-lg font-extrabold text-slate-900 sm:text-2xl">
              Talk to your Fractional CHRO
            </h3>
            <p className="text-xs text-slate-600 sm:text-sm">
              Share what&apos;s happening in your people function so we can prepare for a focused conversation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking form"
            className="shrink-0 rounded-full bg-white p-2 text-slate-500 ring-1 ring-slate-200 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5 sm:space-y-6 sm:p-7">
          {submitted ? (
            <div
              ref={successRef}
              tabIndex={-1}
              className="space-y-3 rounded-2xl py-7 text-center outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              role="status"
              aria-live="polite"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h4 className="text-xl font-bold text-slate-900">Request received</h4>
              <p className="mx-auto max-w-md text-xs leading-5 text-slate-600 sm:text-sm">
                Thanks <strong className="text-slate-900">{name}</strong>. We have your note about{' '}
                <span className="font-semibold text-sky-700">{selectedTopic}</span> and will reach out to{' '}
                <strong className="text-slate-900">{email}</strong> within one business day to confirm a time.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-full bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="relative space-y-4">
              <LeadHoneypotField id="chro-company-fax" value={honeypot} onChange={setHoneypot} />
              <div>
                <p className="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  1. What should your CHRO help with?
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {TOPICS.map((topic, idx) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSelectedTopic(topic)}
                      aria-pressed={selectedTopic === topic}
                      className={`flex items-center justify-between rounded-xl border p-2.5 text-left text-xs font-semibold transition-all ${
                        idx === TOPICS.length - 1 ? 'sm:col-span-2' : ''
                      } ${
                        selectedTopic === topic
                          ? 'border-sky-500 bg-sky-50 text-sky-900 shadow-sm'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <span>{topic}</span>
                      {selectedTopic === topic && <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-600" />}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  2. Current team size
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {TEAM_SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setTeamSize(size)}
                      aria-pressed={teamSize === size}
                      className={`rounded-xl border px-2.5 py-2 text-center text-xs font-semibold transition-all ${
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

              <div className="space-y-3 border-t border-slate-200 pt-4">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-700">
                  3. Your details
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="chro-name">
                      Your Name *
                    </label>
                    <input
                      id="chro-name"
                      type="text"
                      required
                      maxLength={120}
                      autoComplete="name"
                      placeholder="Your name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="chro-email">
                      Email *
                    </label>
                    <input
                      id="chro-email"
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      placeholder="you@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="chro-phone">
                      Phone / WhatsApp <span className="text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="chro-phone"
                      type="tel"
                      maxLength={40}
                      autoComplete="tel"
                      placeholder="+91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="chro-notes">
                      Context / goal <span className="text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="chro-notes"
                      type="text"
                      maxLength={2000}
                      placeholder="What would make the conversation useful?"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-col items-center justify-between gap-2.5 border-t border-slate-200 pt-4 sm:flex-row">
                <div className="text-xs text-slate-500">Intro conversation · No commitment</div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-white shadow-md transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" /> : <Send className="h-3.5 w-3.5 text-sky-400" />}
                  <span>{submitting ? 'Sending…' : 'Request a CHRO conversation'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
