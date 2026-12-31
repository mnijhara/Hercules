// Pure helpers for the /admin dashboard: defensive overview parsing, lead
// search, contact links and CSV export. Kept dependency-free (like
// http-guards.ts) so they can be unit-tested with node:test.
//
// The overview payload comes from our own server, but the dashboard used to
// trust it blindly: a malformed/partial body (proxy error page parsed as
// JSON, an older cached bundle against a newer API, a hand-edited JSONL row)
// crashed rendering on `data.metrics.visits`, showed "Invalid Date", and
// produced duplicate React keys for leads without ids. Normalizing here
// means the UI always renders something sane.

export interface Lead {
  id: string;
  receivedAt: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  topic?: string;
  teamSize?: string;
  notes?: string;
  source?: string;
}

export interface Overview {
  configured: boolean;
  metrics: {
    visits: number;
    uniqueVisitors: number;
    ctaClicks: number;
    aiRequests: number;
    calculatorInteractions: number;
    demoInteractions: number;
    leads: number;
  };
  topPages: { path: string; visits: number }[];
  topActions: { label: string; clicks: number }[];
  leads: Lead[];
}

export const emptyOverview: Overview = {
  configured: false,
  metrics: { visits: 0, uniqueVisitors: 0, ctaClicks: 0, aiRequests: 0, calculatorInteractions: 0, demoInteractions: 0, leads: 0 },
  topPages: [],
  topActions: [],
  leads: [],
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function asText(value: unknown, maxLength = 2000): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

function asOptionalText(value: unknown, maxLength = 2000): string | undefined {
  const text = asText(value, maxLength).trim();
  return text || undefined;
}

export function normalizeOverview(body: unknown): Overview {
  const root = asRecord(body);
  const metrics = asRecord(root.metrics);
  const leadsRaw = Array.isArray(root.leads) ? root.leads : [];
  const seenIds = new Set<string>();
  const leads: Lead[] = leadsRaw.map((entry, index) => {
    const lead = asRecord(entry);
    // Guarantee a unique, stable-enough React key even when stored rows are
    // missing ids or (from a retried append) share one.
    let id = asText(lead.id, 200).trim() || `lead-${index}`;
    if (seenIds.has(id)) id = `${id}-${index}`;
    seenIds.add(id);
    return {
      id,
      receivedAt: asText(lead.receivedAt, 100),
      name: asText(lead.name, 300) || '—',
      email: asText(lead.email, 320),
      phone: asOptionalText(lead.phone, 60),
      company: asOptionalText(lead.company, 300),
      topic: asOptionalText(lead.topic, 500),
      teamSize: asOptionalText(lead.teamSize, 100),
      notes: asOptionalText(lead.notes, 4000),
      source: asOptionalText(lead.source, 200),
    };
  });
  const topPages = (Array.isArray(root.topPages) ? root.topPages : [])
    .map((entry) => { const item = asRecord(entry); return { path: asText(item.path, 500), visits: asCount(item.visits) }; })
    .filter((item) => item.path);
  const topActions = (Array.isArray(root.topActions) ? root.topActions : [])
    .map((entry) => { const item = asRecord(entry); return { label: asText(item.label, 500), clicks: asCount(item.clicks) }; })
    .filter((item) => item.label);
  return {
    configured: root.configured === true,
    metrics: {
      visits: asCount(metrics.visits),
      uniqueVisitors: asCount(metrics.uniqueVisitors),
      ctaClicks: asCount(metrics.ctaClicks),
      aiRequests: asCount(metrics.aiRequests),
      calculatorInteractions: asCount(metrics.calculatorInteractions),
      demoInteractions: asCount(metrics.demoInteractions),
      leads: asCount(metrics.leads),
    },
    topPages,
    topActions,
    leads,
  };
}

export function formatLeadDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** mailto: href only for a plausible single address; anything else is inert text. */
export function leadMailto(email: string): string | null {
  const trimmed = email.trim();
  if (!/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(trimmed)) return null;
  return `mailto:${trimmed}`;
}

/** tel: href with dialable characters only (keeps a leading +). */
export function leadTel(phone: string | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}

export function filterLeads(leads: Lead[], query: string): Lead[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return leads;
  return leads.filter((lead) =>
    [lead.name, lead.email, lead.phone, lead.company, lead.topic, lead.teamSize, lead.notes, lead.source]
      .some((field) => field?.toLowerCase().includes(needle)),
  );
}

const CSV_COLUMNS: (keyof Lead)[] = ['receivedAt', 'name', 'email', 'phone', 'company', 'teamSize', 'topic', 'notes', 'source'];

function csvCell(value: string | undefined): string {
  let text = value ?? '';
  // Spreadsheet formula injection: a lead named "=HYPERLINK(...)" must open
  // as text, not execute, when the export is opened in Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function leadsToCsv(leads: Lead[]): string {
  const rows = [CSV_COLUMNS.join(','), ...leads.map((lead) => CSV_COLUMNS.map((column) => csvCell(lead[column])).join(','))];
  // BOM so Excel reads UTF-8 names correctly; CRLF per RFC 4180.
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
