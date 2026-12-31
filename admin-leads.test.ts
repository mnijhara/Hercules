import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterLeads, formatLeadDate, leadMailto, leadTel, leadsToCsv, normalizeOverview } from './admin-leads.ts';

test('malformed overview bodies normalize instead of crashing the dashboard', () => {
  for (const body of [undefined, null, {}, [], 'oops', { metrics: 'x', leads: 'y' }]) {
    const data = normalizeOverview(body);
    assert.equal(data.metrics.visits, 0);
    assert.deepEqual(data.leads, []);
    assert.deepEqual(data.topPages, []);
  }
  const data = normalizeOverview({
    configured: true,
    metrics: { visits: 12.9, uniqueVisitors: '7', leads: -3 },
    topPages: [{ path: '/', visits: 5 }, { visits: 1 }, null],
    topActions: [{ label: 'Get started', clicks: 2 }, { label: '' }],
    leads: [{ name: 'Asha', email: 'asha@example.com' }, { id: 'dup' }, { id: 'dup' }],
  });
  assert.equal(data.configured, true);
  assert.equal(data.metrics.visits, 12);
  assert.equal(data.metrics.uniqueVisitors, 7);
  assert.equal(data.metrics.leads, 0);
  assert.deepEqual(data.topPages, [{ path: '/', visits: 5 }]);
  assert.deepEqual(data.topActions, [{ label: 'Get started', clicks: 2 }]);
  assert.equal(new Set(data.leads.map((lead) => lead.id)).size, 3);
  assert.equal(data.leads[0].name, 'Asha');
});

test('invalid lead dates render as a dash, valid ones format', () => {
  assert.equal(formatLeadDate('not-a-date'), '—');
  assert.equal(formatLeadDate(''), '—');
  assert.notEqual(formatLeadDate('2026-12-31T04:40:00Z'), '—');
});

test('contact links are only built for plausible email/phone values', () => {
  assert.equal(leadMailto(' asha@example.com '), 'mailto:asha@example.com');
  assert.equal(leadMailto('not-an-email'), null);
  assert.equal(leadMailto('a@b.com?subject=x&body=y'), null);
  assert.equal(leadTel('+91 98765-43210'), 'tel:+919876543210');
  assert.equal(leadTel('(415) 555-0132'), 'tel:4155550132');
  assert.equal(leadTel('123'), null);
  assert.equal(leadTel(undefined), null);
});

test('lead search matches across contact and context fields', () => {
  const { leads } = normalizeOverview({
    leads: [
      { id: '1', name: 'Asha Rao', email: 'asha@example.com', company: 'Acme', topic: 'Pricing' },
      { id: '2', name: 'Ben', email: 'ben@example.org', notes: 'Wants a callback' },
    ],
  });
  assert.equal(filterLeads(leads, '').length, 2);
  assert.deepEqual(filterLeads(leads, 'ACME').map((l) => l.id), ['1']);
  assert.deepEqual(filterLeads(leads, 'callback').map((l) => l.id), ['2']);
  assert.deepEqual(filterLeads(leads, 'nobody'), []);
});

test('CSV export quotes fields and neutralizes spreadsheet formulas', () => {
  const { leads } = normalizeOverview({
    leads: [
      { id: '1', receivedAt: '2026-12-31T04:40:00Z', name: '=HYPERLINK("https://evil.example")', email: 'a@example.com', notes: 'line1\nline2, "quoted"' },
      { id: '2', name: '+91 lead', email: 'b@example.com' },
    ],
  });
  const csv = leadsToCsv(leads);
  assert.ok(csv.startsWith('\uFEFFreceivedAt,name,email'));
  assert.ok(csv.includes(`"'=HYPERLINK(""https://evil.example"")"`));
  assert.ok(csv.includes(`"line1\nline2, ""quoted"""`));
  assert.ok(csv.includes(`'+91 lead`));
  assert.ok(csv.endsWith('\r\n'));
});
