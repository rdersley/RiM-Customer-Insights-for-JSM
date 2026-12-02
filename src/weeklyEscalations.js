// Internal escalations on the Weekly SD report: issues the service team spotted
// itself and raised as a Jira ticket (usually a Problem) with a label, by
// default "internal-escalation", for the report's organisations. Each weekly
// build lists the ones still open and those resolved in the week, with the
// owner, status and the latest comment shared with the customer as the update.
// Jira stays the record: nothing here is typed in by agents.

export const DEFAULT_ESCALATION_LABEL = 'internal-escalation';
export const MAX_ESCALATIONS = 20;
export const UPDATE_LIMIT = 500;

const clip = (value, length) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length);
const day = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null);

/** Settings: a Jira label (no spaces or commas), '' to leave the section out. */
export function escalationLabelOf(value) {
  if (value === undefined || value === null) return DEFAULT_ESCALATION_LABEL;
  const label = String(value).trim().slice(0, 60);
  return /^[^\s,"]+$/.test(label) ? label : '';
}

/** JQL for the label within the report's scope: open now, or resolved since `since` (YYYY-MM-DD). */
export function escalationJql(scope, label, since) {
  return `${scope} AND labels = "${label}" AND (resolution = Unresolved OR resolved >= "${since}")`;
}

/**
 * Escalations for the week: raised before the week ended and still open, or
 * resolved during it, plus those raised since the week ended (up to the
 * build), shown as they are now and marked `afterWeek`. `updates` maps a key to its latest public comment
 * ({ created, text }). Open ones first, then newest.
 */
export function escalationRows(issues, updates, week) {
  return (issues || []).map((issue) => {
    const f = issue.fields || {};
    const created = Date.parse(f.created);
    const resolved = Date.parse(f.resolutiondate);
    return { issue, f, created, resolved: Number.isFinite(resolved) ? resolved : null };
  })
    .filter(({ created, resolved }) => Number.isFinite(created) && (resolved === null || resolved >= week.start))
    .map(({ issue, f, created, resolved }) => {
      const update = updates?.get?.(issue.key) || null;
      const afterWeek = created >= week.end;
      // Raised in time but resolved after the week ended: shown as open, as it was on Sunday.
      const closed = resolved !== null && (afterWeek || resolved < week.end);
      return {
        key: issue.key,
        summary: clip(f.summary, 200),
        raised: day(created),
        status: closed ? clip(f.status?.name || 'Resolved', 60) : (resolved !== null ? 'Open at week end' : clip(f.status?.name, 60)),
        open: !closed,
        afterWeek,
        owner: clip(f.assignee?.displayName, 80) || null,
        priority: clip(f.priority?.name, 30) || null,
        linked: Array.isArray(f.issuelinks) ? f.issuelinks.length : 0,
        update: update?.text ? { date: update.created || null, text: clip(update.text, UPDATE_LIMIT) } : null,
        resolution: closed ? clip(f.resolution?.name, 60) || 'Resolved' : null,
        resolved: closed ? day(resolved) : null,
      };
    })
    .sort((a, b) => (a.open === b.open ? String(b.raised).localeCompare(String(a.raised)) : a.open ? -1 : 1))
    .slice(0, MAX_ESCALATIONS);
}

/** The latest of a request's public comments as { created, text }, or null. `toText` turns a body into plain text. */
export function latestUpdate(comments, toText) {
  const dated = (comments || []).map((c) => ({ at: Date.parse(c?.created?.iso8601 || c?.created), body: c?.body }))
    .filter((c) => Number.isFinite(c.at)).sort((a, b) => b.at - a.at);
  for (const c of dated) {
    const text = clip(toText(c.body), UPDATE_LIMIT);
    if (text) return { created: day(c.at), text };
  }
  return null;
}

/** Text lines shared by the PDF and Excel: status with owner, and the update or result. */
export function escalationStatusText(row) {
  return (row.afterWeek ? 'Raised after the week · ' : '') + (row.open ? `${row.status || 'Open'}${row.owner ? ` · ${row.owner}` : ' · no owner yet'}` : `${row.resolution || 'Resolved'} ${row.resolved || ''}`.trim());
}

export function escalationUpdateText(row) {
  return row.update ? `${row.update.date ? `${row.update.date}: ` : ''}${row.update.text}` : 'No update shared yet.';
}
