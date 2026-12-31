import React from 'react';

/**
 * Honeypot field for lead forms, checked server-side in /api/leads
 * (see checkLeadSpamSignals in http-guards.ts). Humans never see it:
 * off-screen positioning, aria-hidden, tabindex=-1 and autocomplete=off,
 * with a dull name autofill will not touch. Scripts that fill every
 * input fill this too and are silently dropped. Pair it with a
 * formStartedAt timestamp (when the form became usable) in the payload
 * for the server's minimum fill-time trap.
 */
export const LeadHoneypotField: React.FC<{
  id: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ id, value, onChange }) => (
  <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
    <label htmlFor={id}>
      Leave this empty
      <input
        id={id}
        name="company_fax"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  </div>
);
