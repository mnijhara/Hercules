import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Download, Eye, LogIn, LogOut, MessageSquare, MousePointerClick, RefreshCw, Search, Users, UserRound } from 'lucide-react';
import { emptyOverview, filterLeads, formatLeadDate, leadMailto, leadTel, leadsToCsv, normalizeOverview, type Overview } from '../admin-leads';
import { parseRetryAfterSeconds, withRetryWait } from './retryAfter';

export default function AdminDashboard() {
  const [password, setPassword] = useState('');
  const [loggedIn, setLoggedIn] = useState(false);
  const [data, setData] = useState<Overview>(emptyOverview);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [leadQuery, setLeadQuery] = useState('');
  const wasLoggedInRef = useRef(false);

  const load = async (): Promise<boolean> => {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/overview', { cache: 'no-store' });
      if (response.status === 401) {
        setLoggedIn(false);
        // Only explain a 401 when a session actually expired (or a fresh
        // login was immediately rejected) — the first visit is just the
        // normal signed-out state.
        if (wasLoggedInRef.current) setError('Your admin session expired. Sign in again to continue.');
        wasLoggedInRef.current = false;
        return false;
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error || 'Unable to load dashboard');
      setData(normalizeOverview(body));
      setLoggedIn(true);
      wasLoggedInRef.current = true;
      setError('');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = body?.error || 'Incorrect admin password';
        // A locked-out admin (5 failures / 15 min) gets the exact
        // wait from Retry-After, like the visitor forms — guessing
        // and retrying early only reads as a broken sign-in.
        throw new Error(response.status === 429
          ? withRetryWait(message, parseRetryAfterSeconds(response.headers.get('Retry-After'), body?.retryAfterSeconds))
          : message);
      }
      setPassword('');
      wasLoggedInRef.current = true;
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
      setLoading(false);
    }
  };

  const logout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
    wasLoggedInRef.current = false;
    setLoggedIn(false);
    setData(emptyOverview);
    setPassword('');
    setError('');
    setLeadQuery('');
  };

  const visibleLeads = useMemo(() => filterLeads(data.leads, leadQuery), [data.leads, leadQuery]);

  const exportLeads = () => {
    const blob = new Blob([leadsToCsv(visibleLeads)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hercules-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const maxPage = useMemo(() => Math.max(...data.topPages.map((item) => item.visits), 1), [data.topPages]);

  if (!loggedIn) {
    return (
      <div className="min-h-screen bg-slate-950 px-5 py-10 text-white">
        <div className="mx-auto flex min-h-[80vh] max-w-md items-center">
          <div className="w-full rounded-3xl border border-white/10 bg-white/[0.06] p-7 shadow-2xl backdrop-blur">
            <div className="mb-8 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500 font-black text-slate-950">H</div>
              <div>
                <p className="text-lg font-black">Hercules Admin</p>
                <p className="text-xs text-slate-400">Private growth &amp; lead dashboard</p>
              </div>
            </div>
            <h1 className="text-3xl font-black tracking-tight">See what your website is doing.</h1>
            <p className="mt-2 text-sm leading-6 text-slate-400">Visits, interest, AI interactions and incoming requests in one place.</p>
            <form onSubmit={login} className="mt-7 space-y-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400" htmlFor="admin-password">Admin password</label>
              <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-white outline-none focus:border-sky-400" placeholder="Enter your admin password" />
              {error && <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-200">{error}</p>}
              <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-3.5 font-extrabold text-slate-950 disabled:opacity-50">
                <LogIn className="h-4 w-4" />{loading ? 'Checking…' : 'Open dashboard'}
              </button>
            </form>
            <p className="mt-5 text-[11px] leading-5 text-slate-500">Admin access is protected server-side. No analytics or lead data is exposed without authentication.</p>
          </div>
        </div>
      </div>
    );
  }

  const metrics: [string, number, typeof Eye][] = [
    ['Visits', data.metrics.visits, Eye],
    ['Unique visitors', data.metrics.uniqueVisitors, Users],
    ['CTA clicks', data.metrics.ctaClicks, MousePointerClick],
    ['AI requests', data.metrics.aiRequests, MessageSquare],
    ['Calculator', data.metrics.calculatorInteractions, BarChart3],
    ['Demo actions', data.metrics.demoInteractions, Eye],
    ['Leads', data.metrics.leads, UserRound],
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 font-black text-sky-400">H</div>
            <div>
              <p className="font-black">Hercules Admin</p>
              <p className="text-xs text-slate-500">Growth, interest &amp; lead intelligence</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void load()} disabled={loading} className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-50">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh
            </button>
            <button type="button" onClick={() => void logout()} className="flex items-center gap-2 rounded-full bg-slate-950 px-3 py-2 text-xs font-bold text-white">
              <LogOut className="h-3.5 w-3.5" />Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-7 sm:px-7">
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700">Last 30 days</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">How Hercules is performing.</h1>
          </div>
          <p className="text-xs text-slate-500">Data is collected from this website only.</p>
        </div>
        {error && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {metrics.map(([label, value, Icon]) => (
            <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <Icon className="h-5 w-5 text-sky-600" />
              <p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">{label}</p>
              <p className="mt-1 text-3xl font-black">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-sky-600" /><h2 className="font-black">Pages getting attention</h2></div>
            <div className="mt-5 space-y-4">
              {data.topPages.length ? data.topPages.map((item) => (
                <div key={item.path}>
                  <div className="mb-1 flex justify-between gap-4 text-xs">
                    <span className="truncate font-semibold">{item.path}</span>
                    <span className="font-mono text-slate-500">{item.visits}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.max(4, (item.visits / maxPage) * 100)}%` }} />
                  </div>
                </div>
              )) : <p className="text-sm text-slate-500">No visits recorded yet.</p>}
            </div>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2"><MousePointerClick className="h-5 w-5 text-sky-600" /><h2 className="font-black">What visitors click</h2></div>
            <div className="mt-5 space-y-3">
              {data.topActions.length ? data.topActions.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-3 py-2.5">
                  <span className="truncate text-sm font-semibold">{item.label}</span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-1 font-mono text-xs font-bold">{item.clicks}</span>
                </div>
              )) : <p className="text-sm text-slate-500">No CTA clicks recorded yet.</p>}
            </div>
          </section>
        </div>
        <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-black">Incoming requests</h2>
              <p className="mt-1 text-xs text-slate-500">
                Leads captured by Hercules, latest first. Showing {visibleLeads.length} of {data.leads.length} loaded (last 30 days, up to 100).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative">
                <span className="sr-only">Search leads</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input type="search" value={leadQuery} onChange={(e) => setLeadQuery(e.target.value)} placeholder="Search name, company, topic…" className="w-56 rounded-full border border-slate-200 py-2 pl-8 pr-3 text-xs outline-none focus:border-sky-400" />
              </label>
              <button type="button" onClick={exportLeads} disabled={!visibleLeads.length} className="flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-50">
                <Download className="h-3.5 w-3.5" />Export CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            {visibleLeads.length ? (
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-5 py-3">Received</th>
                    <th scope="col" className="px-5 py-3">Person</th>
                    <th scope="col" className="px-5 py-3">Company / Size</th>
                    <th scope="col" className="px-5 py-3">Topic &amp; Context</th>
                    <th scope="col" className="px-5 py-3">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLeads.map((lead) => {
                    const mailto = leadMailto(lead.email);
                    const tel = leadTel(lead.phone);
                    return (
                      <tr key={lead.id} className="border-t border-slate-100 align-top">
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">{formatLeadDate(lead.receivedAt)}</td>
                        <td className="px-5 py-3">
                          <div className="font-bold">{lead.name}</div>
                          {lead.email && (mailto
                            ? <a href={mailto} className="text-xs font-semibold text-sky-700 underline-offset-2 hover:underline">{lead.email}</a>
                            : <div className="text-xs text-slate-500">{lead.email}</div>)}
                          {lead.phone && (tel
                            ? <div><a href={tel} className="text-xs font-semibold text-sky-700 underline-offset-2 hover:underline">{lead.phone}</a></div>
                            : <div className="text-xs text-slate-500">{lead.phone}</div>)}
                        </td>
                        <td className="px-5 py-3 text-slate-700">
                          <div>{lead.company || '—'}</div>
                          {lead.teamSize && <div className="text-xs text-slate-500">{lead.teamSize}</div>}
                        </td>
                        <td className="px-5 py-3 text-slate-700">
                          <div className="font-medium">{lead.topic || '—'}</div>
                          {lead.notes && <div className="mt-0.5 max-w-xs text-xs text-slate-500">{lead.notes}</div>}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">{lead.source || 'website'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="p-8 text-center text-sm text-slate-500">
                {data.leads.length ? `No leads match “${leadQuery.trim()}”.` : 'No requests yet. Your next form submission will appear here.'}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
