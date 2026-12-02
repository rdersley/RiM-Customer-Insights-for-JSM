import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESCALATION_LABEL, escalationJql, escalationStatusText, escalationLabelOf, escalationRows, latestUpdate } from '../src/weeklyEscalations.js';
import { sanitizeNotes, sanitizeWeekly, weekOf, weeklyReport } from '../src/weekly.js';
import { weeklyEscalations } from '../src/weeklyJobs.js';
import { weeklyPdfContent } from '../src/weeklyPdf.js';
import { weeklySheets } from '../src/weeklyExcel.js';

const week = weekOf('2026-11-23'); // Mon 23 – Sun 29 Nov, Irish time
const issue = (key, fields) => ({ key, fields: { summary: `${key} summary`, status: { name: 'Waiting for Support' }, issuelinks: [], ...fields } });

test('label setting: default for older reports, empty turns it off, no spaces or commas', () => {
  assert.equal(escalationLabelOf(undefined), DEFAULT_ESCALATION_LABEL);
  assert.equal(escalationLabelOf(''), '');
  assert.equal(escalationLabelOf(' proactive '), 'proactive');
  assert.equal(escalationLabelOf('two words'), '');
  const orgs = [{ id: '1', name: 'Ryanair' }];
  const [old] = sanitizeWeekly({ reports: [{ id: 'w-abc', name: 'RYR', organizations: [{ id: '1' }] }] }, orgs).reports;
  assert.equal(old.escalationLabel, 'internal-escalation');
  const [off] = sanitizeWeekly({ reports: [{ id: 'w-abc', name: 'RYR', organizations: [{ id: '1' }], escalationLabel: '' }] }, orgs).reports;
  assert.equal(off.escalationLabel, '');
});

test('JQL: the report scope, the label, open or resolved since', () => {
  assert.equal(escalationJql('organizations = "Ryanair"', 'internal-escalation', '2026-11-22'),
    'organizations = "Ryanair" AND labels = "internal-escalation" AND (resolution = Unresolved OR resolved >= "2026-11-22")');
});

test('rows: open at week end or resolved in it, open first, with owner, links and update', () => {
  const issues = [
    issue('SD-1', { created: '2026-11-19T08:28:05.989+0000', issuelinks: [{}, {}, {}] }),
    issue('SD-2', { created: '2026-11-10T08:00:00.000+0000', resolutiondate: '2026-11-26T10:00:00.000+0000', resolution: { name: 'Done' }, status: { name: 'Resolved' }, assignee: { displayName: 'Gareth Ortega' } }),
    issue('SD-3', { created: '2026-11-01T08:00:00.000+0000', resolutiondate: '2026-11-20T10:00:00.000+0000', resolution: { name: 'Done' } }), // resolved the week before
    issue('SD-4', { created: '2026-11-30T08:00:00.000+0000' }), // raised after the week
    issue('SD-5', { created: '2026-11-12T08:00:00.000+0000', resolutiondate: '2026-11-30T09:00:00.000+0000', resolution: { name: 'Done' }, status: { name: 'Resolved' } }), // resolved after the week
  ];
  issues.push(issue('SD-6', { created: '2026-12-01T19:31:00.000+0000', resolutiondate: '2026-12-02T09:00:00.000+0000', resolution: { name: 'Done' }, status: { name: 'Resolved' } })); // raised and resolved after the week
  const all = escalationRows(issues, new Map([['SD-1', { created: '2026-11-28', text: 'Logs collected from 11 devices.' }]]), week);
  // Raised after the week: open first (newest first), shown as now.
  assert.deepEqual(all.map((r) => r.key), ['SD-4', 'SD-1', 'SD-5', 'SD-6', 'SD-2']);
  assert.deepEqual([all[0].afterWeek, all[0].open, all[0].status, all[0].raised], [true, true, 'Waiting for Support', '2026-11-30']);
  assert.deepEqual([all[3].afterWeek, all[3].open, all[3].resolution, all[3].resolved], [true, false, 'Done', '2026-12-02']);
  assert.equal(escalationStatusText(all[0]), 'Raised after the week · Waiting for Support · no owner yet');
  assert.equal(escalationStatusText(all[4]), 'Done 2026-11-26');
  issues.splice(3, 1);
  issues.pop();
  const rowsIn = escalationRows(issues, new Map([['SD-1', { created: '2026-11-28', text: 'Logs collected from 11 devices.' }]]), week);
  assert.deepEqual(rowsIn.map((r) => r.key), ['SD-1', 'SD-5', 'SD-2']);
  assert.deepEqual(rowsIn[0], { key: 'SD-1', summary: 'SD-1 summary', raised: '2026-11-19', status: 'Waiting for Support', open: true, afterWeek: false, owner: null, priority: null, linked: 3, update: { date: '2026-11-28', text: 'Logs collected from 11 devices.' }, resolution: null, resolved: null });
  assert.equal(rowsIn[1].status, 'Open at week end');
  assert.equal(rowsIn[1].open, true);
  assert.equal(rowsIn[2].open, false);
  assert.equal(rowsIn[2].resolution, 'Done');
  assert.equal(rowsIn[2].resolved, '2026-11-26');
  assert.equal(rowsIn[2].owner, 'Gareth Ortega');
});

test('latest update: newest public comment with text', () => {
  const comments = [
    { created: { iso8601: '2026-11-20T09:00:00+0000' }, body: 'First look done.' },
    { created: { iso8601: '2026-11-27T09:00:00+0000' }, body: '   ' },
    { created: { iso8601: '2026-11-25T09:00:00+0000' }, body: 'Escalated to Engineering.' },
  ];
  assert.deepEqual(latestUpdate(comments, (b) => b), { created: '2026-11-25', text: 'Escalated to Engineering.' });
  assert.equal(latestUpdate([], (b) => b), null);
});

test('build step: searches with the label, reads updates, and a failure leaves an error', async () => {
  const config = { id: 'w-ryr', escalationLabel: 'internal-escalation' };
  let jql = '';
  const ok = await weeklyEscalations(config, 'organizations = "Ryanair"', week, Date.now() + 60000, {
    search: async (q) => { jql = q; return [issue('SD-1', { created: '2026-11-19T08:00:00.000+0000' })]; },
    comments: async () => [{ created: '2026-11-24T10:00:00.000+0000', body: 'Assigned to CSA.' }],
  });
  assert.match(jql, /labels = "internal-escalation"/);
  assert.equal(ok.rows[0].update.text, 'Assigned to CSA.');
  assert.equal(ok.error, null);
  const failed = await weeklyEscalations(config, 'x', week, Date.now() + 60000, { search: async () => { throw new Error('Jira said no'); } });
  assert.deepEqual(failed, { label: 'internal-escalation', rows: [], error: 'Jira said no' });
  assert.equal(await weeklyEscalations({ escalationLabel: '' }, 'x', week, 0), null);
});

test('PDF and Excel show the section only when the week has it', () => {
  const config = { id: 'w-ryr', name: 'Ryanair weekly', organizations: [{ id: '1', name: 'Ryanair' }], categoryField: null, subcategoryField: null };
  const base = { ...weeklyReport({ config, week, tickets: [], openNow: { all: 0, byOrg: {} } }), notes: sanitizeNotes({}) };
  const rows = escalationRows([issue('SD-1', { created: '2026-11-19T08:00:00.000+0000', issuelinks: [{}] })], new Map(), week);
  const record = { ...base, escalations: { label: 'internal-escalation', rows, error: null } };
  const pdf = weeklyPdfContent(record).sections;
  const section = pdf.find((s) => s.title === 'Internal escalations');
  assert.deepEqual(section.tables[0].rows[0], ['SD-1 SD-1 summary (1 linked)', '2026-11-19', 'Waiting for Support · no owner yet', 'No update shared yet.']);
  assert.ok(!weeklyPdfContent(base).sections.some((s) => s.title === 'Internal escalations'));
  const sheets = weeklySheets(record);
  assert.ok(sheets.some((s) => s.name === 'Internal escalations'));
  assert.ok(!weeklySheets(base).some((s) => s.name === 'Internal escalations'));
  const empty = weeklySheets({ ...base, escalations: { label: 'x', rows: [], error: null } }).find((s) => s.name === 'Internal escalations');
  assert.deepEqual(empty.rows.at(-1), ['No internal escalations this week.']);
});
