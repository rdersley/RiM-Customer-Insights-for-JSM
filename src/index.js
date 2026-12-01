import ResolverModule from '@forge/resolver';
import { asUser, route } from '@forge/api';
import { textOf } from './analysis.js';
import { countIssues, dateSlices, deviceFieldIds, fetchHistories, filterFor, organisationsOf, parseQuery, pool, readJson, requestWithRetry, runAnalysis, satisfactionField, searchPage } from './engine.js';
import { agentRows, handlingTimes, satisfactionFieldId, teamTotals } from './agents.js';
import { chartBuckets } from './analysis.js';
import { AGE_BANDS, backlogAges, flowSummary, forecast, pastWeeks } from './flow.js';
import { licenseAllows, UNLICENSED_MESSAGE } from './license.js';
import { exportBackupPage, importBackupBatch } from './backup.js';
import { suggestCategories, suggestMerges, summarise } from './ai.js';
import { snapshotFrom } from './publish.js';
import { deleteLive, deleteReport, listAlerts, listHealth, listOrgLogos, loadAlert, loadLiveConfig, loadLiveState, loadLogo, loadReport, loadSettings, saveAlert, saveLiveConfig, saveLogo, saveReport, saveSettings } from './storage.js';
import { MAX_ORG_LOGOS, sanitizeLogo } from './logos.js';
import { headcountFor, orgsOf } from './headcount.js';
import { isLive, liveConfigFrom } from './live.js';
import { queueAlertCheck, queueEmail, queueHealth, queueRefresh } from './liveJobs.js';
import { changeOver } from './health.js';
import { hiddenFor } from './sections.js';
import { deviceOf as deviceOfDispatch, DISPATCH_WEEKS, dispatchSummary, hoursToSent } from './dispatch.js';
import { allClientFields, analysisConfig, autoInternalBreakdowns, organisationBreakdown, sanitizeSettings, selectableFields } from './settings.js';
import { problemFields, problemRequest, relatesLinkType } from './problem.js';
import { slaFieldChoices, slaState } from './sla.js';
import { deviceIdChoices, deviceOf } from './devices.js';
import { escalationOf, escalationSummary, levelOf } from './escalation.js';
import { channelOf } from './channels.js';
import { emailList, MAX_SCHEDULES, sanitizeEmailConfig, sanitizeSchedule } from './email.js';
import { loadEmailConfig, loadEmailLog, loadEmailSecret, loadSchedules, loadScheduleState, saveEmailConfig, saveEmailSecret, saveSchedules } from './storage.js';
import { searchWords } from './surge.js';
import { summaryFieldChoices } from './ticketSummary.js';
import { loadTicketSummaryState, saveTicketSummaryState } from './storage.js';
import { isMonday, lastWeek, sanitizeNotes, weekOf, WEEKS_KEPT } from './weekly.js';
import { queueWeekly } from './weeklyJobs.js';
import { ticketRows } from './weeklyRows.js';
import { listWeekly, loadWeekly, saveWeekly } from './storage.js';

// This package is "type": "module"; Forge's bundler then hands CommonJS packages
// over as their exports object, so the class sits on `.default`.
const Resolver = ResolverModule.default ?? ResolverModule;
const resolver = new Resolver();

// Agent-only. Portal customers use src/portal.js; this also refuses them here
// in case a module is ever pointed at the wrong function.
function define(name, fn) {
  resolver.define(name, (request) => {
    const type = request?.context?.accountType;
    if (type && type !== 'licensed') throw new Error('Customer Insights is only available to agents.');
    return fn(request);
  });
}
const FETCH_BUDGET_MS = 15000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Organisations the signed-in user can see (up to 500). */
async function listOrganizations() {
  const organizations = [];
  let start = 0;
  for (let page = 0; page < 10; page += 1) {
    const response = await asUser().requestJira(route`/rest/servicedeskapi/organization?start=${start}&limit=50`, { headers: { Accept: 'application/json' } });
    const data = await readJson(response, 'Organization lookup');
    organizations.push(...(data.values || []).map(({ id, name }) => ({ id: String(id), name })));
    if (!data.isLastPage && data.values?.length) start += data.values.length;
    else break;
  }
  return organizations;
}

// Unlicensed installs get the flag and nothing else, so the page can explain why.
define('getOrganizations', async ({ context }) => {
  if (!licenseAllows(context)) return { licensed: false, organizations: [] };
  return { licensed: true, organizations: await listOrganizations() };
});

// ---- Spike alerts (src/alerts.js) --------------------------------------------
// Alerts are found by a background job reading as the app, so each agent only
// gets alerts for organisations their own Jira access shows them.

const ALERTS_SHOWN = 20;

define('getAlerts', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const { alerts: config, surge } = await loadSettings();
  if (!config?.enabled && !surge?.enabled) return { enabled: false, alerts: [] };
  const [visible, alerts] = await Promise.all([listOrganizations(), listAlerts()]);
  const ids = new Set(visible.map((o) => o.id));
  return { enabled: true, alerts: alerts.filter((a) => !a.dismissedAt && ids.has(a.organization.id)).slice(0, ALERTS_SHOWN) };
});

// Customer health list (healthJobs.js): the latest score for each listed
// organisation the agent can see, worst first, with the change over 7 days.
define('getHealthBoard', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const { health } = await loadSettings();
  if (!health?.enabled) return { enabled: false, rows: [] };
  const [visible, records] = await Promise.all([listOrganizations(), listHealth()]);
  const ids = new Set(visible.map((o) => o.id));
  const byOrg = new Map(records.map((r) => [String(r.organization?.id), r]));
  const rows = health.organizations.filter((o) => ids.has(o.id)).map((organization) => {
    const r = byOrg.get(organization.id) || {};
    return {
      organization,
      score: r.score ?? null, band: r.band || null, kind: r.kind || null, weakest: r.weakest || null,
      signals: r.signals || [], tickets: r.tickets ?? null, previousTickets: r.previousTickets ?? null,
      period: r.period || null, updatedAt: r.updatedAt || null, queuedAt: r.queuedAt || null, lastError: r.lastError || null,
      change: changeOver(r.history, 7),
      history: (r.history || []).slice(-30),
    };
  });
  return { enabled: true, rows, canRefresh: true, hidden: health.organizations.length - rows.length };
});

// Health list: work out every listed organisation's score now. Any agent.
define('refreshHealth', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const { health } = await loadSettings();
  if (!health?.enabled || !health.organizations.length) throw new Error('Turn on customer health and save at least one organisation first.');
  for (const organization of health.organizations) await queueHealth(organization.id);
  console.log(`refreshHealth: queued ${health.organizations.length}`);
  return { queued: health.organizations.length };
});

// Settings page: run the check for every watched organisation now. Jira admins only.
define('checkAlertsNow', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can run the spike check.');
  const { alerts: config } = await loadSettings();
  if (!config?.enabled || !config.organizations.length) throw new Error('Turn on spike alerts and save at least one organisation first.');
  for (const organization of config.organizations) await queueAlertCheck(organization.id);
  console.log(`checkAlertsNow: queued ${config.organizations.length}`);
  return { queued: config.organizations.length };
});

define('dismissAlert', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const alert = await loadAlert(payload?.id);
  if (!alert) return { dismissed: true };
  const visible = await listOrganizations();
  if (!visible.some((o) => o.id === alert.organization.id)) throw new Error('You can’t change alerts for that organisation.');
  // Who dismissed it isn't kept: the app stores no account ids.
  await saveAlert({ ...alert, dismissedAt: new Date().toISOString() });
  return { dismissed: true };
});

// Full analysis: the page pages through every ticket in date slices and groups
// them itself (see static/app/src/fullAnalysis.js). Each call reads Jira as the
// user, stays well inside the 25s limit, and returns only what grouping needs.
const FULL_PAGES_PER_CALL = 5;
const FULL_CALL_BUDGET_MS = 12000;
const DESCRIPTION_CHARS = 600;

/**
 * The admin's breakdown fields, plus "Organisation" when an analysis covers
 * several organisations (limited to those selected), or Project and Client
 * for an internal analysis.
 */
async function breakdownsFor(payload, settings = null) {
  const s = settings || await loadSettings();
  const { breakdowns } = s;
  if (payload?.scope === 'internal') {
    const config = analysisConfig(s, payload);
    return [...autoInternalBreakdowns(payload, config.clientFields), ...config.breakdowns];
  }
  const organisations = organisationsOf(payload);
  if (organisations.length < 2) return breakdowns;
  const response = await asUser().requestJira(route`/rest/api/3/field`, { headers: { Accept: 'application/json' } });
  const byOrganisation = organisationBreakdown(await readJson(response, 'Field list'), organisations.map((o) => o.name));
  return byOrganisation ? [byOrganisation, ...breakdowns] : breakdowns;
}

define('fetchTickets', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const settings = await loadSettings();
  const breakdowns = await breakdownsFor(payload, settings);
  const { slaFields } = analysisConfig(settings, payload);
  // Clients are matched in every client field, whichever settings apply.
  const query = parseQuery(payload, filterFor(payload?.filter, breakdowns), { clientFields: allClientFields(settings) });
  const { from, toExclusive } = payload;
  if (!ISO_DATE.test(from || '') || !ISO_DATE.test(toExclusive || '') || from < query.previousStart || toExclusive > query.endExclusive || from >= toExclusive) {
    throw new Error('Invalid ticket range.');
  }
  const deadline = Date.now() + FULL_CALL_BUDGET_MS;
  const tickets = [];
  let token = typeof payload.nextPageToken === 'string' ? payload.nextPageToken : undefined;
  for (let page = 0; page < FULL_PAGES_PER_CALL; page += 1) {
    const result = await searchPage(query.between(from, toExclusive), 100, token, [...breakdowns, ...slaFields.map((f) => ({ id: f.id, kind: null })), ...deviceFieldIds(settings.devices).map((id) => ({ id, kind: null })), ...(settings.channelField ? [{ id: settings.channelField.id, kind: null }] : [])]);
    for (const issue of result.issues) {
      tickets.push({
        key: issue.key,
        self: issue.self,
        dims: issue.dims,
        fields: {
          summary: issue.fields?.summary || '',
          description: textOf(issue.fields?.description).join(' ').slice(0, DESCRIPTION_CHARS),
          created: issue.fields?.created,
          resolutiondate: issue.fields?.resolutiondate || null,
          timespent: issue.fields?.timespent ?? null,
          status: { name: issue.fields?.status?.name || 'Unknown' },
          // SLAs reduced to 'met' / 'breached' (or null) to keep the payload small.
          ...Object.fromEntries(slaFields.map((f) => [f.id, slaState(issue.fields?.[f.id])])),
          // The device (IDs and type) reduced the same way.
          ...(settings.devices?.idFieldId ? { __device: deviceOf(issue, settings.devices) } : {}),
          // The contact channel, reduced to its value.
          ...(settings.channelField ? { __channel: channelOf(issue, settings.channelField) } : {}),
        },
      });
    }
    token = result.nextPageToken;
    if (!token || Date.now() > deadline) break;
  }
  return { tickets, nextPageToken: token || null };
});

define('analyze', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const settings = await loadSettings();
  // Customer settings, or the internal settings for these projects.
  const config = analysisConfig(settings, payload);
  const { minPatternSize, placeholders, synonyms } = config.patterns;
  const breakdowns = await breakdownsFor(payload, settings);
  const query = parseQuery(payload, filterFor(payload?.filter, breakdowns), { clientFields: allClientFields(settings) });
  // Resolvers are killed at 25s; runAnalysis stops starting new fetches after the budget.
  const satisfactionId = await satisfactionField('user');
  const report = await runAnalysis(query, { breakdowns, minPatternSize, placeholders, synonyms, slaFields: config.slaFields, devices: settings.devices, channelField: settings.channelField || null, satisfactionId, mode: 'user', budgetMs: FETCH_BUDGET_MS });
  // Sections an admin hid for this kind of report (settings → Report sections).
  return { ...report, hiddenSections: hiddenFor(settings.hiddenSections, payload), settingsUsed: payload?.scope === 'internal' ? { profile: config.profile, mixed: Boolean(config.mixed) } : null };
});

// Flow and workload planning (src/flow.js), separate from analyze so it gets its
// own time limit: created against resolved per chart bucket, the open backlog
// by age, and 12 weeks of history for the forecast. Counts only.
const FLOW_BUDGET_MS = 20000;
define('analyzeFlow', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const settings = await loadSettings();
  const breakdowns = await breakdownsFor(payload, settings);
  const query = parseQuery(payload, filterFor(payload?.filter, breakdowns), { clientFields: allClientFields(settings) });
  const deadline = Date.now() + FLOW_BUDGET_MS;
  const count = (jql) => (Date.now() > deadline ? Promise.resolve(null) : countIssues(jql, 'user'));
  const scope = query.scopeJql;
  const buckets = chartBuckets(query.startDate, query.endDate);
  const weeks = pastWeeks();
  const [created, resolved, weekly, open, ...within] = await Promise.all([
    pool(buckets.map((b) => () => count(query.between(b.from, b.toExclusive))), 6),
    pool(buckets.map((b) => () => count(`${scope} AND resolved >= "${b.from}" AND resolved < "${b.toExclusive}"`)), 6),
    pool(weeks.map((w) => () => count(`${scope} AND created >= "${w.from}" AND created < "${w.toExclusive}"`)), 6),
    count(`${scope} AND statusCategory != Done`),
    ...AGE_BANDS.map((days) => count(`${scope} AND statusCategory != Done AND created >= "-${days}d"`)),
  ]);
  const complete = ![...created, ...resolved, ...weekly, open, ...within].includes(null);
  console.log(`analyzeFlow: ${query.internal ? 'internal' : 'customer'}, ${buckets.length} buckets, open ${open ?? '?'}${complete ? '' : ', incomplete (time limit)'}`);
  const nextMonday = new Date(Date.parse(`${weeks[weeks.length - 1].toExclusive}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10);
  return {
    complete,
    flow: flowSummary(buckets.map((b, i) => ({ date: b.date, count: created[i] ?? 0 })), resolved.map((r) => r ?? 0)),
    backlog: open === null ? null : { open, ages: backlogAges(open, within.map((w) => w ?? 0)) },
    weekly: weeks.map((w, i) => ({ from: w.from, count: weekly[i] ?? 0 })),
    // Forecast from the week after this one (this week is still under way).
    forecast: complete ? forecast(weekly, undefined, nextMonday) : null,
  };
});

// Knowledge gaps: for the top recurring issues, search the JSM knowledge base
// (as the agent) and return any matching articles. An issue with none is a gap.
const MAX_GAP_TOPICS = 15;
define('knowledgeGaps', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const topics = (Array.isArray(payload?.topics) ? payload.topics : []).slice(0, MAX_GAP_TOPICS)
    .map((t) => ({ key: String(t?.key ?? '').slice(0, 200), title: String(t?.title ?? '').slice(0, 120) }))
    .filter((t) => t.key && t.title);
  let site = '';
  try { site = String((await readJson(await asUser().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } }), 'Server info')).baseUrl || '').replace(/\/$/, ''); } catch { /* links left out */ }
  let failure = null;
  const results = await pool(topics.map((t) => async () => {
    const words = searchWords(t.title);
    if (!words || failure) return { key: t.key, query: words, articles: [] };
    const response = await asUser().requestJira(route`/rest/servicedeskapi/knowledgebase/article?query=${words}&highlight=false&limit=3`, {
      headers: { Accept: 'application/json', 'X-ExperimentalApi': 'opt-in' },
    });
    if (!response.ok) {
      if ([401, 403, 404].includes(response.status)) failure = `The knowledge base couldn’t be searched (${response.status}). Check the service project has a linked knowledge base and you can view it.`;
      return { key: t.key, query: words, articles: [], error: true };
    }
    const data = await response.json();
    return {
      key: t.key,
      query: words,
      articles: (data.values || []).slice(0, 3).map((a) => ({
        title: String(a.title || '').slice(0, 200),
        url: a.source?.pageId && a.source?.spaceKey && site ? `${site}/wiki/spaces/${encodeURIComponent(a.source.spaceKey)}/pages/${encodeURIComponent(a.source.pageId)}` : '',
      })).filter((a) => a.title),
    };
  }), 4);
  console.log(`knowledgeGaps: ${topics.length} issues, ${results.filter((r) => !r.articles.length && !r.error).length} without an article${failure ? ', search failed' : ''}`);
  if (failure && results.every((r) => r.error || !r.articles.length)) throw new Error(failure);
  return { results };
});

// Team performance (src/agents.js): tickets resolved in the period and open
// now, per assignee, with team totals. Open to every agent. Nothing is
// stored. Large periods are sampled evenly and
// resolved counts scaled.
const AGENT_SAMPLE = 2000;
const AGENT_OPEN = 1000;
const AGENT_BUDGET_MS = 15000; // reading tickets; histories (AHT) get until 22s
define('agentPerformance', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  // Agent figures belong to internal analyses, never customer reports.
  if (payload?.scope !== 'internal') throw new Error('Team performance is only available on the Internal tab.');
  const settings = await loadSettings();
  const config = analysisConfig(settings, payload);
  const breakdowns = await breakdownsFor(payload, settings);
  const query = parseQuery(payload, filterFor(payload?.filter, breakdowns), { clientFields: allClientFields(settings) });
  const deadline = Date.now() + AGENT_BUDGET_MS;
  const [fieldList] = await Promise.all([
    asUser().requestJira(route`/rest/api/3/field`, { headers: { Accept: 'application/json' } }).then((r) => readJson(r, 'Field list')),
  ]);
  const satisfactionId = satisfactionFieldId(fieldList);
  const fields = ['assignee', 'issuetype', 'priority', ...config.slaFields.map((f) => f.id), ...(satisfactionId ? [satisfactionId] : [])].map((id) => ({ id, kind: null }));
  const resolvedJql = (from, toExclusive) => `${query.scopeJql} AND resolved >= "${from}" AND resolved < "${toExclusive}"`;
  const openJql = `${query.scopeJql} AND statusCategory != Done`;
  const [total, openTotal] = await Promise.all([countIssues(resolvedJql(query.startDate, query.endExclusive), 'user'), countIssues(openJql, 'user')]);
  // Fetch every resolved ticket, or an even sample across the period.
  const slices = dateSlices(query.startDate, query.endExclusive, 10);
  const perSlice = total <= AGENT_SAMPLE ? Infinity : Math.ceil(AGENT_SAMPLE / slices.length);
  let cutShort = false;
  const fetchAll = async (jql, max) => {
    const issues = [];
    let token;
    do {
      if (Date.now() > deadline) { cutShort = true; break; }
      const page = await searchPage(jql, 100, token, fields, 'user');
      issues.push(...page.issues);
      token = page.nextPageToken;
    } while (token && issues.length < max);
    return issues.slice(0, max);
  };
  const [resolvedSlices, open] = await Promise.all([
    pool(slices.map(([a, b]) => () => fetchAll(resolvedJql(a, b), perSlice)), 4),
    fetchAll(openJql, AGENT_OPEN),
  ]);
  const resolved = resolvedSlices.flat();
  const scale = resolved.length && total > resolved.length ? total / resolved.length : 1;
  const { handling, names, handlingComplete, stats } = await handlingFor(resolved, settings.handlingStatuses || [], deadline + 7000);
  // Which statuses these tickets passed through (most common first), so an admin can check the handling statuses.
  const statusesSeen = stats ? Object.entries(stats.seen).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, tickets]) => ({ name, tickets })) : [];
  const options = { slaFields: config.slaFields, satisfactionId, handling, names };
  const scaleRow = (row) => (scale > 1 ? { ...row, resolved: Math.round(row.resolved * scale), loggedHours: Math.round(row.loggedHours * scale * 10) / 10, handlingHours: Math.round(row.handlingHours * scale * 10) / 10 } : row);
  console.log(`agentPerformance: ${total} resolved (${resolved.length} read), ${openTotal} open (${open.length} read), handling ${handling ? `${handlingComplete ? 'complete' : 'partial'} (${stats.handled}/${Object.keys(handling).length} tickets with handling time, ${stats.unassigned} partly unassigned; statuses: ${statusesSeen.slice(0, 8).map((s) => `${s.name} ${s.tickets}`).join(', ')})` : 'skipped'}${cutShort ? ', cut short' : ''}`);
  return {
    resolvedTotal: total,
    openTotal,
    estimated: scale > 1 || open.length < openTotal,
    cutShort,
    // AHT from ticket histories; partial when they couldn't all be read in time.
    handling: handling ? { complete: handlingComplete, statuses: settings.handlingStatuses?.length ? settings.handlingStatuses : null, tickets: Object.keys(handling).length, handled: stats.handled, unassigned: stats.unassigned, statusesSeen } : null,
    slaFields: config.slaFields.map(({ id, name }) => ({ id, name })),
    satisfaction: Boolean(satisfactionId),
    team: { ...scaleRow(teamTotals(resolved, open, options)), resolved: total, open: openTotal },
    agents: agentRows(resolved, open, options).map(scaleRow),
  };
});

/**
 * Handling time per resolved ticket and assignee, from status and assignee
 * history (POST /rest/api/3/changelog/bulkfetch, up to 1,000 tickets a call)
 * and the site's statuses. Stops at `deadline`; `handlingComplete` says
 * whether every ticket's history was read.
 */
async function handlingFor(resolved, handlingStatuses, deadline) {
  if (!resolved.length || Date.now() > deadline - 4000) return { handling: null, names: {}, handlingComplete: false };
  const statuses = await readJson(await asUser().requestJira(route`/rest/api/3/status`, { headers: { Accept: 'application/json' } }), 'Statuses');
  const statusById = new Map((Array.isArray(statuses) ? statuses : []).map((s) => [String(s.id), { name: s.name, category: s.statusCategory?.key }]));
  const histories = new Map();
  const names = {};
  const stats = { seen: {}, handled: 0, unassigned: 0 };
  let complete = true;
  for (let i = 0; i < resolved.length; i += 1000) {
    const ids = resolved.slice(i, i + 1000).map((issue) => String(issue.id)).filter(Boolean);
    let token;
    do {
      if (Date.now() > deadline) { complete = false; break; }
      const response = await requestWithRetry(() => asUser().requestJira(route`/rest/api/3/changelog/bulkfetch`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ issueIdsOrKeys: ids, fieldIds: ['status', 'assignee'], maxResults: 1000, ...(token ? { nextPageToken: token } : {}) }),
      }));
      const page = await readJson(response, 'Ticket history');
      // The response's shape, once, for checking AHT (types and counts only).
      if (!histories.size) { const h = page.issueChangeLogs?.[0]?.changeHistories?.[0]; console.log(`agentPerformance: history shape: ${page.issueChangeLogs?.length ?? 0} tickets, created ${typeof h?.created} ${String(h?.created ?? '').slice(0, 25)}, item keys ${Object.keys(h?.items?.[0] || {}).join('/')}`); }
      for (const log of page.issueChangeLogs || []) {
        const list = histories.get(String(log.issueId)) || [];
        list.push(...(log.changeHistories || []));
        histories.set(String(log.issueId), list);
        for (const h of log.changeHistories || []) {
          for (const item of h.items || []) {
            if ((item.fieldId || item.field) !== 'assignee') continue;
            if (item.from && item.fromString) names[item.from] = item.fromString;
            if (h.author?.accountId && h.author.displayName) names[h.author.accountId] = h.author.displayName;
            if (item.to && item.toString) names[item.to] = item.toString;
          }
        }
      }
      token = page.nextPageToken;
    } while (token);
    if (!complete) break;
  }
  const handling = {};
  for (const issue of resolved) {
    if (!histories.has(String(issue.id)) && !complete) continue;
    handling[issue.id] = handlingTimes(issue, histories.get(String(issue.id)) || [], statusById, handlingStatuses, Date.now(), stats);
  }
  return { handling, names, handlingComplete: complete, stats };
}

// Escalation levels (src/escalation.js): for tickets created in the period, the
// highest support level reached and the time to reach 2nd and 3rd level, from
// status history. Internal analyses whose project settings switch it on only.
const ESCALATION_SAMPLE = 2000;
define('escalation', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (payload?.scope !== 'internal') throw new Error('Escalation levels are only available on the Internal tab.');
  const settings = await loadSettings();
  const config = analysisConfig(settings, payload);
  if (!config.escalation) return null;
  const breakdowns = await breakdownsFor(payload, settings);
  const query = parseQuery(payload, filterFor(payload?.filter, breakdowns), { clientFields: allClientFields(settings) });
  const deadline = Date.now() + 22000;
  const createdJql = (from, toExclusive) => query.between(from, toExclusive);
  const total = await countIssues(createdJql(query.startDate, query.endExclusive), 'user');
  const slices = dateSlices(query.startDate, query.endExclusive, 10);
  const perSlice = total <= ESCALATION_SAMPLE ? Infinity : Math.ceil(ESCALATION_SAMPLE / slices.length);
  const sliceTickets = await pool(slices.map(([a, b]) => async () => {
    const out = [];
    let token;
    do {
      if (Date.now() > deadline - 8000) break;
      const page = await searchPage(createdJql(a, b), 100, token, [], 'user');
      out.push(...page.issues);
      token = page.nextPageToken;
    } while (token && out.length < perSlice);
    return out.slice(0, perSlice);
  }), 4);
  const tickets = sliceTickets.flat();
  const [statuses, { histories, complete }] = await Promise.all([
    readJson(await asUser().requestJira(route`/rest/api/3/status`, { headers: { Accept: 'application/json' } }), 'Statuses'),
    fetchHistories(tickets, ['status'], deadline),
  ]);
  const statusById = new Map((Array.isArray(statuses) ? statuses : []).map((s) => [String(s.id), { name: s.name }]));
  const results = tickets.filter((t) => complete || histories.has(String(t.id)))
    .map((t) => escalationOf(t, histories.get(String(t.id)) || [], statusById, config.escalation.levels));
  // Which statuses count as which level (for the card), from the statuses these tickets used.
  const used = new Set();
  for (const list of histories.values()) for (const h of list) for (const item of h.items || []) if ((item.fieldId || item.field) === 'status') { used.add(String(item.from)); used.add(String(item.to)); }
  const mapping = [1, 2, 3].map((level) => ({ level, statuses: [...used].map((id) => statusById.get(id)?.name).filter((name) => name && levelOf(name, config.escalation.levels) === level).sort() }));
  const summary = escalationSummary(results);
  console.log(`escalation: ${total} created (${tickets.length} read, ${results.length} with history), levels ${summary.byLevel.map((l) => `${l.level}:${l.tickets}`).join(' ')}${complete ? '' : ', partial'}`);
  return { total, sampled: tickets.length < total, complete, ...summary, mapping, profile: config.profile };
});

// Hardware dispatch (src/dispatch.js): for internal analyses whose project
// settings switch it on (e.g. HW). The queue waiting to be sent now, devices
// sent in the period with their time to dispatch, devices not yet returned,
// and created against sent for the last 12 weeks. Reads as the agent.
const DISPATCH_MAX = 4000;
define('hardwareDispatch', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (payload?.scope !== 'internal') throw new Error('Hardware dispatch is only available on the Internal tab.');
  const settings = await loadSettings();
  const config = analysisConfig(settings, payload).dispatch;
  if (!config) return null;
  const query = parseQuery(payload, null, { clientFields: allClientFields(settings) });
  const deadline = Date.now() + 22000;
  const scope = query.scopeJql;
  const list = (names) => names.map((n) => `"${n.replace(/"/g, '\\"')}"`).join(', ');
  const fields = config.deviceFieldId ? [{ id: config.deviceFieldId, kind: null }] : [];
  const fetchAll = async (jql) => {
    const out = [];
    let token;
    do {
      if (Date.now() > deadline - 6000) return { issues: out, complete: false };
      const page = await searchPage(jql, 100, token, fields, 'user');
      out.push(...page.issues);
      token = page.nextPageToken;
    } while (token && out.length < DISPATCH_MAX);
    return { issues: out, complete: !token };
  };
  const sentJql = `${scope} AND status changed to (${list(config.sentStatuses)}) during ("${query.startDate}", "${query.endExclusive}")`;
  const weeks = pastWeeks(Date.now(), DISPATCH_WEEKS);
  const [queue, sent, returns, created, sentWeekly] = await Promise.all([
    fetchAll(`${scope} AND status in (${list(config.queueStatuses)})`),
    fetchAll(sentJql),
    config.returnStatuses.length ? fetchAll(`${scope} AND status in (${list(config.returnStatuses)})`) : Promise.resolve({ issues: [], complete: true }),
    pool(weeks.map((w) => () => countIssues(`${scope} AND created >= "${w.from}" AND created < "${w.toExclusive}"`, 'user')), 6),
    pool(weeks.map((w) => () => countIssues(`${scope} AND status changed to (${list(config.sentStatuses)}) during ("${w.from}", "${w.toExclusive}")`, 'user')), 6),
  ]);
  const { histories, complete: historiesComplete } = await fetchHistories(sent.issues, ['status'], deadline);
  const from = Date.parse(`${query.startDate}T00:00:00Z`);
  const sentTimes = sent.issues
    .map((issue) => ({ device: deviceOfDispatch(issue, config.deviceFieldId), hours: hoursToSent(issue, histories.get(String(issue.id)), config.sentStatuses, from) }))
    .filter((s) => s.hours !== null);
  const summary = dispatchSummary({
    queue: queue.issues, sent: sentTimes, returns: returns.issues, config,
    weekly: weeks.map((w, i) => ({ from: w.from, created: created[i] ?? 0, sent: sentWeekly[i] ?? 0 })),
  });
  const complete = queue.complete && sent.complete && returns.complete && historiesComplete;
  console.log(`hardwareDispatch: queue ${queue.issues.length}, sent ${sentTimes.length}/${sent.issues.length}, returns ${returns.issues.length}, ${summary.byDevice.length} device types${complete ? '' : ', partial (time limit)'}`);
  return { ...summary, complete, profile: analysisConfig(settings, payload).profile };
});

// ---- Email reports (src/email.js, emailJobs.js): Jira admins only -----------------

async function requireEmailAdmin(context) {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can manage email reports.');
}

define('getEmailSettings', async ({ context }) => {
  await requireEmailAdmin(context);
  const [config, secret, schedules, log, settings] = await Promise.all([loadEmailConfig(), loadEmailSecret(), loadSchedules(), loadEmailLog(), loadSettings()]);
  const states = await Promise.all(schedules.map((s) => loadScheduleState(s.id)));
  // Saved weekly reports, for schedules that email one as Excel.
  const weeklyReports = (settings.weekly?.reports || []).map((r) => ({ id: r.id, name: r.name, organizations: r.organizations }));
  // The secret itself never leaves the server: only whether one is set.
  return { config, secretSet: Boolean(secret), schedules: schedules.map((s, i) => ({ ...s, state: states[i] })), log, weeklyReports };
});

// payload: { config: { tenantId, clientId, sender }, secret?: new client secret }
define('saveEmailConfig', async ({ payload, context }) => {
  await requireEmailAdmin(context);
  const config = sanitizeEmailConfig(payload?.config);
  await saveEmailConfig(config);
  const secret = String(payload?.secret ?? '').trim();
  if (secret) await saveEmailSecret(secret.slice(0, 500));
  console.log(`saveEmailConfig: tenant ${config.tenantId ? 'set' : 'missing'}, client ${config.clientId ? 'set' : 'missing'}, sender ${config.sender ? 'set' : 'missing'}${secret ? ', secret replaced' : ''}`);
  return { config, secretSet: Boolean(secret) || Boolean(await loadEmailSecret()) };
});

define('saveSchedule', async ({ payload, context }) => {
  await requireEmailAdmin(context);
  const schedule = sanitizeSchedule(payload?.schedule, await listOrganizations(), { weeklyReports: (await loadSettings()).weekly?.reports || [] });
  const schedules = await loadSchedules();
  const rest = schedules.filter((s) => s.id !== schedule.id);
  if (rest.length >= MAX_SCHEDULES) throw new Error(`Up to ${MAX_SCHEDULES} schedules.`);
  await saveSchedules([...rest, schedule].sort((a, b) => a.name.localeCompare(b.name)));
  console.log(`saveSchedule: ${schedule.kind}, ${schedule.frequency}, ${schedule.organizations.length} orgs, ${schedule.internal.length + schedule.customers.length} recipients`);
  return { schedule };
});

define('deleteSchedule', async ({ payload, context }) => {
  await requireEmailAdmin(context);
  await saveSchedules((await loadSchedules()).filter((s) => s.id !== String(payload?.id ?? '')));
  return { deleted: true };
});

// "Send now" to the schedule's recipients, or a test to one address only.
define('sendScheduleNow', async ({ payload, context }) => {
  await requireEmailAdmin(context);
  const id = String(payload?.id ?? '');
  if (!(await loadSchedules()).some((s) => s.id === id)) throw new Error('That schedule wasn’t found. Save it first.');
  const [to] = payload?.testTo ? emailList(payload.testTo) : [];
  if (payload?.testTo && !to) throw new Error('Enter a valid email address for the test.');
  await queueEmail(id, { reason: to ? 'test' : 'manual', overrideTo: to || null });
  return { queued: true };
});

// Internal analysis pickers: projects this user can see, and client values.
define('getProjects', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const projects = [];
  for (let start = 0; start < 500; start += 100) {
    const page = await readJson(await asUser().requestJira(route`/rest/api/3/project/search?startAt=${start}&maxResults=100&orderBy=name`, { headers: { Accept: 'application/json' } }), 'Projects');
    projects.push(...(page.values || []).map((p) => ({ key: String(p.key), name: String(p.name) })));
    if (page.isLast || !page.values?.length) break;
  }
  return { projects, clientFields: allClientFields(await loadSettings()).map((f) => ({ id: f.id, name: f.name })) };
});

// Values for the client picker, from Jira's JQL autocomplete for each client field.
define('suggestClients', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const text = String(payload?.text ?? '').slice(0, 60);
  const clientFields = allClientFields(await loadSettings());
  const lists = await pool(clientFields.map((f) => async () => {
    const n = /^customfield_(\d+)$/.exec(f.id)?.[1];
    if (!n) return [];
    const response = await asUser().requestJira(route`/rest/api/3/jql/autocompletedata/suggestions?fieldName=${`cf[${n}]`}&fieldValue=${text}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) return [];
    return ((await response.json()).results || []).map((r) => String(r.value ?? '').replace(/^"|"$/g, '')).filter(Boolean);
  }), 3);
  return [...new Set(lists.flat())].sort((a, b) => a.localeCompare(b)).slice(0, 30);
});

// Opt-in, separate from analyze so it gets its own time limit. The report comes
// from this user's own analysis in the page; aiInput() bounds what is sent.
// Step 1 of the AI summary: which rule-based groups are the same issue. Only
// indexes and titles come back; counts are added up by applyMerges().
define('aiMerge', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const startedAt = Date.now();
  const result = await suggestMerges(payload?.report || {});
  console.log(`aiMerge: ${result.model}, ${result.merges.length} merged issues in ${Date.now() - startedAt}ms`);
  return result;
});

// Step 2: broad categories over the merged patterns. Indexes and titles only.
define('aiCategorise', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const startedAt = Date.now();
  const result = await suggestCategories(payload?.report || {});
  console.log(`aiCategorise: ${result.model}, ${result.categories.length} categories in ${Date.now() - startedAt}ms`);
  return result;
});

define('aiSummary', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const startedAt = Date.now();
  const result = await summarise(payload?.report || {});
  console.log(`aiSummary: ${result.model}, ${result.patterns.length} patterns in ${Date.now() - startedAt}ms`);
  return result;
});

// Publishing to the customer portal. Jira admins and project admins only.
async function canPublish() {
  const response = await asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER,ADMINISTER_PROJECTS`, { headers: { Accept: 'application/json' } });
  const data = await readJson(response, 'Permission check');
  return Boolean(data.permissions?.ADMINISTER?.havePermission || data.permissions?.ADMINISTER_PROJECTS?.havePermission);
}

/** The organisation as this agent can see it; refuses ids they can't. */
async function visibleOrganisation(orgId) {
  if (!/^\d{1,18}$/.test(String(orgId))) throw new Error('Invalid organisation.');
  const response = await asUser().requestJira(route`/rest/servicedeskapi/organization/${String(orgId)}`, { headers: { Accept: 'application/json' } });
  const data = await readJson(response, 'Organization lookup');
  return { id: String(data.id), name: data.name };
}

// Crew numbers for an analysis (settings → Crew numbers), so the page can show
// tickets per 100 crew: the crew list covering every analysed organisation,
// or null. `covered` lists those of them that are in some crew list, so the
// page can say what to analyse instead. Only organisations this agent can see.
define('getHeadcount', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const requested = (Array.isArray(payload?.orgIds) ? payload.orgIds : [payload?.orgId]).map(String).slice(0, 10);
  const ids = (await pool(requested.map((id) => () => visibleOrganisation(id)), 4)).map((o) => o.id);
  const { headcounts } = await loadSettings();
  const covered = ids.filter((id) => (headcounts || []).some((h) => orgsOf(h).some((o) => String(o.id) === id)));
  return { headcount: headcountFor(headcounts, ids), covered };
});

// PDF logos: the company's, and the organisation's when the report covers one
// this agent can see.
define('getPdfLogos', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const company = await loadLogo('company');
  if (!payload?.orgId) return { company, customer: null };
  const organization = await visibleOrganisation(payload.orgId);
  return { company, customer: await loadLogo(organization.id) };
});

// Portal publishing follows each site's admin setting. (Not a Forge variable:
// those apply to every site installed from an environment.)
async function portalEnabled() {
  return (await loadSettings()).portalEnabled === true;
}

define('getPublication', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await portalEnabled())) return { portalEnabled: false, canPublish: false, published: null };
  const organization = await visibleOrganisation(payload?.orgId);
  const [allowed, published, liveState] = await Promise.all([canPublish(), loadReport(organization.id), loadLiveState(organization.id)]);
  return { portalEnabled: true, canPublish: allowed, published, liveState };
});

// payload: { snapshot, live: { preset, schedule }, projects }. The agent's
// approved issues, summary and next steps are kept; what customers see (ticket
// examples, trends, breakdowns) is then built by the app from that
// organisation's own tickets, straight away and, with a schedule, on it. The
// page's snapshot (themes and counts only) shows until the build finishes.
define('publishReport', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await portalEnabled())) throw new Error('Portal reports are switched off on this site.');
  if (!(await canPublish())) throw new Error('Only Jira admins and project admins can publish to the portal.');
  const organization = await visibleOrganisation(payload?.snapshot?.organization?.id);
  const snapshot = snapshotFrom({ ...payload.snapshot, organization });
  const config = liveConfigFrom({
    ...payload?.live,
    timeZone: payload?.timeZone,
    period: snapshot.period,
    approved: snapshot.patterns.filter((p) => p.title !== 'Other requests'),
    overview: snapshot.overview,
    actions: snapshot.actions,
  }, { organization, projects: payload?.projects });
  snapshot.live = isLive(config) ? { preset: config.preset, schedule: config.schedule } : null;
  config.publishedAt = snapshot.publishedAt;
  config.summaryWrittenAt = snapshot.summaryWrittenAt;
  await saveReport(snapshot);
  await saveLiveConfig(config);
  await queueRefresh(organization.id, 'published');
  console.log(`publishReport: org ${organization.id}, ${snapshot.patterns.length} patterns, ${isLive(config) ? `live ${config.preset}/${config.schedule}` : `one-off ${config.period.from}..${config.period.to}`}`);
  return snapshot;
});

define('refreshLiveReport', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await canPublish())) throw new Error('Only Jira admins and project admins can refresh portal reports.');
  const organization = await visibleOrganisation(payload?.orgId);
  if (!isLive(await loadLiveConfig(organization.id))) throw new Error('This portal report isn’t set to keep up to date.');
  await queueRefresh(organization.id, 'agent');
  return loadLiveState(organization.id);
});

define('unpublishReport', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await canPublish())) throw new Error('Only Jira admins and project admins can remove portal reports.');
  const organization = await visibleOrganisation(payload?.orgId);
  await Promise.all([deleteReport(organization.id), deleteLive(organization.id)]);
  return { removed: true };
});

// ---- Weekly SD report (src/weekly.js, weeklyJobs.js) ----------------------------
// Any agent who can see one of a report's organisations can read it, rebuild a
// week and write its notes; publishing to the portal is for Jira admins and
// project admins, as for service reports.

/** The weekly report with this id, if the agent can see any of its organisations. */
async function visibleWeekly(id) {
  const { weekly } = await loadSettings();
  const config = (weekly?.reports || []).find((r) => r.id === String(id ?? ''));
  if (!config) throw new Error('That weekly report no longer exists. Check Customer Insights settings → Weekly report.');
  const visible = new Set((await listOrganizations()).map((o) => o.id));
  if (!config.organizations.some((o) => visible.has(o.id))) throw new Error('This weekly report isn’t available to you.');
  return config;
}

/** A week (Monday) within the last 12 whole weeks. */
function weekFrom(from) {
  const latest = lastWeek();
  const week = isMonday(from) ? weekOf(from) : latest;
  const oldest = new Date(Date.parse(`${latest.from}T00:00:00Z`) - (WEEKS_KEPT - 1) * 7 * 86400000).toISOString().slice(0, 10);
  if (week.from > latest.from || week.from < oldest) throw new Error('Choose one of the last 12 whole weeks.');
  return week;
}

const weekSummary = (r) => ({ from: r.week.from, to: r.week.to, builtAt: r.builtAt || null, queuedAt: r.queuedAt || null, lastError: r.lastError || null, publishedAt: r.publishedAt || null });

define('getWeeklyReports', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const { weekly } = await loadSettings();
  const reports = weekly?.reports || [];
  if (!reports.length) return { reports: [], canPublish: false, latest: lastWeek().from };
  const visible = new Set((await listOrganizations()).map((o) => o.id));
  const mine = reports.filter((r) => r.organizations.some((o) => visible.has(o.id)));
  const [weeks, allowed] = await Promise.all([Promise.all(mine.map((r) => listWeekly(r.id))), canPublish()]);
  return {
    canPublish: allowed,
    latest: lastWeek().from,
    reports: mine.map((r, i) => ({ id: r.id, name: r.name, organizations: r.organizations, portal: r.portal, weeks: weeks[i].map(weekSummary) })),
  };
});

define('getWeeklyReport', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const config = await visibleWeekly(payload?.id);
  return loadWeekly(config.id, weekFrom(payload?.from).from);
});

define('rebuildWeekly', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const config = await visibleWeekly(payload?.id);
  const week = weekFrom(payload?.from);
  await queueWeekly(config, week);
  return weekSummary(await loadWeekly(config.id, week.from));
});

define('saveWeeklyNotes', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const config = await visibleWeekly(payload?.id);
  const week = weekFrom(payload?.from);
  const record = await loadWeekly(config.id, week.from);
  if (!record?.builtAt) throw new Error('This week hasn’t been built yet.');
  const notes = sanitizeNotes(payload?.notes);
  await saveWeekly({ ...record, notes, notesSavedAt: new Date().toISOString() });
  return notes;
});

define('publishWeekly', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await canPublish())) throw new Error('Only Jira admins and project admins can publish to the portal.');
  const config = await visibleWeekly(payload?.id);
  if (payload?.publish && !config.portal) throw new Error('This weekly report isn’t set to show on the portal. A Jira admin can turn it on in Customer Insights settings → Weekly report.');
  const week = weekFrom(payload?.from);
  const record = await loadWeekly(config.id, week.from);
  if (!record?.builtAt) throw new Error('This week hasn’t been built yet.');
  const saved = await saveWeekly({ ...record, publishedAt: payload?.publish ? new Date().toISOString() : null });
  console.log(`publishWeekly: ${config.id} ${week.from} ${saved.publishedAt ? 'published' : 'removed'}`);
  return weekSummary(saved);
});

// One page of a week's ticket list for the Excel download (src/weeklyRows.js):
// 'open' at the end of the week or 'created' in it.
define('weeklyTicketRows', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const config = await visibleWeekly(payload?.id);
  const week = weekFrom(payload?.from);
  const { ticketSummary } = await loadSettings();
  return ticketRows(config, week, payload?.list, { nextPageToken: String(payload?.nextPageToken || ''), overviewFieldId: ticketSummary?.fieldId || null });
});

// ---- Settings page (jira:adminPage): Jira admins only ------------------------

async function isJiraAdmin() {
  const response = await asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, { headers: { Accept: 'application/json' } });
  const data = await readJson(response, 'Permission check');
  return Boolean(data.permissions?.ADMINISTER?.havePermission);
}

async function siteFields() {
  return (await siteFieldLists()).selectable;
}

/** Fields an admin can break down by, and the site's JSM SLA fields. */
async function siteFieldLists() {
  const response = await asUser().requestJira(route`/rest/api/3/field`, { headers: { Accept: 'application/json' } });
  const all = await readJson(response, 'Field list');
  return { selectable: selectableFields(all), slaChoices: slaFieldChoices(all), idChoices: deviceIdChoices(all), summaryChoices: summaryFieldChoices(all) };
}

/** The id of the alert ticket's issue type, checked against the project. */
async function alertIssueType({ projectKey, issueTypeName }) {
  if (!projectKey) throw new Error('Enter the key of the Jira project that alert tickets go to, such as SD.');
  return issueTypeIn(projectKey, issueTypeName);
}

/** The id of a (non-subtask) issue type in a project, checked as the signed-in user. */
async function issueTypeIn(projectKey, issueTypeName) {
  const response = await asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes?maxResults=100`, { headers: { Accept: 'application/json' } });
  if (response.status === 404) throw new Error(`Project ${projectKey} wasn’t found, or you can’t create tickets in it.`);
  const data = await readJson(response, 'Issue types');
  const types = (data.issueTypes || data.values || []).filter((t) => !t.subtask);
  const match = types.find((t) => String(t.name).toLowerCase() === issueTypeName.toLowerCase());
  if (!match) throw new Error(`Project ${projectKey} has no “${issueTypeName}” issue type. Available: ${types.map((t) => t.name).join(', ')}.`);
  return String(match.id);
}

// ---- Create problem from a recurring issue ------------------------------------
// Created as the signed-in agent (their Jira permissions, shown as reporter).
// Only structured details come from the page; the description is built here.

define('createProblem', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  const request = problemRequest(payload);
  const [issueTypeId, siteUrl] = await Promise.all([
    issueTypeIn(request.projectKey, request.issueTypeName),
    asUser().requestJira(route`/rest/api/3/serverInfo`, { headers: { Accept: 'application/json' } })
      .then((r) => readJson(r, 'Server info')).then((i) => String(i.baseUrl || '').replace(/\/$/, '')).catch(() => ''),
  ]);
  const response = await asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: problemFields(request, issueTypeId, siteUrl) }),
  });
  const created = await readJson(response, 'Create problem');
  let linked = 0;
  let linkError = '';
  if (request.link && request.keys.length) {
    try {
      const type = relatesLinkType(await readJson(await asUser().requestJira(route`/rest/api/3/issueLinkType`, { headers: { Accept: 'application/json' } }), 'Link types'));
      if (!type) throw new Error('This site has no issue link types.');
      const results = await pool(request.keys.map((key) => async () => {
        const r = await asUser().requestJira(route`/rest/api/3/issueLink`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: { name: type.name }, inwardIssue: { key: key }, outwardIssue: { key: created.key } }),
        });
        return r.ok;
      }), 4);
      linked = results.filter(Boolean).length;
      if (linked < request.keys.length) linkError = `${request.keys.length - linked} of ${request.keys.length} tickets couldn’t be linked (permissions or links switched off).`;
    } catch (error) {
      linkError = String(error.message || error).slice(0, 200);
    }
  }
  console.log(`createProblem: ${created.key} in ${request.projectKey}, linked ${linked}/${request.link ? request.keys.length : 0}`);
  return { key: created.key, url: siteUrl ? `${siteUrl}/browse/${created.key}` : '', linked, linkError };
});

define('getSettings', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) return { isAdmin: false };
  const [settings, { selectable: fields, slaChoices, idChoices, summaryChoices }, organizations] = await Promise.all([loadSettings(), siteFieldLists(), listOrganizations()]);
  return {
    isAdmin: true,
    settings,
    fields,
    slaChoices,
    idChoices,
    summaryChoices,
    organizations,
  };
});

define('saveSettings', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can change Customer Insights settings.');
  const [{ selectable: fields, slaChoices, idChoices, summaryChoices }, organizations] = await Promise.all([siteFieldLists(), listOrganizations()]);
  const settings = sanitizeSettings(payload?.settings, fields, organizations, { slaChoices, idChoices, summaryChoices });
  if (settings.alerts.createIssue) settings.alerts.issueTypeId = await alertIssueType(settings.alerts);
  if (settings.surge.enabled && settings.surge.createIssue) settings.surge.issueTypeId = await alertIssueType(settings.surge);
  await saveSettings(settings);
  const { alerts } = settings;
  console.log(`saveSettings: ${settings.breakdowns.length} breakdowns, ${settings.internalBreakdowns.length} internal breakdowns, ${settings.projectProfiles.length} project settings, ${settings.slaFields.length} SLAs, ${settings.clientFields.length} client fields, ${settings.headcounts.length} crew lists, surge ${settings.surge.enabled ? `on (${settings.surge.organizations.length} orgs, tickets ${settings.surge.createIssue ? settings.surge.projectKey : 'off'})` : 'off'}, health ${settings.health.enabled ? `on (${settings.health.organizations.length} orgs)` : "off"}, ticket summaries ${settings.ticketSummary.enabled ? `on (${settings.ticketSummary.organizations.length} orgs, field ${settings.ticketSummary.fieldId || 'none'})` : 'off'}, portal ${settings.portalEnabled ? 'on' : 'off'}, alerts ${alerts.enabled ? `on (${alerts.organizations.length} orgs, tickets ${alerts.createIssue ? alerts.projectKey : 'off'})` : 'off'}`);
  return settings;
});

// ---- AI ticket summaries (settings page): Jira admins only ----------------------

const summaryStatus = (state) => ({ last: state.last || null, backfill: state.backfill || null, totalSummarised: state.totalSummarised || 0 });

define('ticketSummaryStatus', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can see ticket summary progress.');
  return summaryStatus(await loadTicketSummaryState());
});

// Summarise existing tickets: the scheduled job works through them a page at a time.
define('startTicketSummaryBackfill', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can start ticket summaries.');
  const { ticketSummary: config } = await loadSettings();
  if (!config?.enabled || !config.organizations?.length || !config.fieldId) throw new Error('Turn on ticket summaries, pick organisations and a field, and save first.');
  const state = await loadTicketSummaryState();
  const backfill = { running: true, days: config.backfillDays, nextPageToken: '', checked: 0, summarised: 0, failed: 0, startedAt: new Date().toISOString(), finishedAt: null };
  await saveTicketSummaryState({ ...state, backfill });
  console.log(`ticketSummary: backfill started, ${config.backfillDays} days, ${config.organizations.length} orgs`);
  return summaryStatus({ ...state, backfill });
});

define('stopTicketSummaryBackfill', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can stop ticket summaries.');
  const state = await loadTicketSummaryState();
  const backfill = state.backfill ? { ...state.backfill, running: false, finishedAt: new Date().toISOString() } : null;
  await saveTicketSummaryState({ ...state, backfill });
  return summaryStatus({ ...state, backfill });
});

// ---- PDF logos (settings page): Jira admins only -------------------------------

define('getLogos', async ({ context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can change logos.');
  const [company, orgs] = await Promise.all([loadLogo('company'), listOrgLogos()]);
  return { company, orgs };
});

// payload: { target: 'company' | orgId, logo } — a null logo removes it.
define('saveLogo', async ({ payload, context }) => {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can change logos.');
  const target = payload?.target === 'company' ? 'company' : String(payload?.target ?? '');
  const logo = payload?.logo ? sanitizeLogo(payload.logo) : null;
  if (payload?.logo && !logo) throw new Error('That image couldn’t be used. Use a PNG or JPEG under about 150 KB.');
  if (target !== 'company') {
    if (!(await listOrganizations()).some((o) => o.id === target)) throw new Error('That organisation wasn’t found.');
    if (logo && !(await loadLogo(target)) && Object.keys(await listOrgLogos()).length >= MAX_ORG_LOGOS) throw new Error(`Up to ${MAX_ORG_LOGOS} organisation logos.`);
  }
  await saveLogo(target, logo);
  console.log(`saveLogo: ${target === 'company' ? 'company' : 'organisation'} ${logo ? `saved (${logo.dataUrl.length} chars)` : 'removed'}`);
  return { target, logo };
});

// ---- Backup & restore (settings page): Jira admins only ---------------------

async function requireBackupAdmin(context) {
  if (!licenseAllows(context)) throw new Error(UNLICENSED_MESSAGE);
  if (!(await isJiraAdmin())) throw new Error('Only Jira admins can back up or restore Customer Insights.');
}

define('exportBackupPage', async ({ payload, context }) => {
  await requireBackupAdmin(context);
  return exportBackupPage(payload?.cursor || null);
});

define('importBackupBatch', async ({ payload, context }) => {
  await requireBackupAdmin(context);
  return importBackupBatch(payload?.items);
});

export const handler = resolver.getDefinitions();
