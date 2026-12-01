// Emailed Weekly SD report (an email schedule of kind 'weekly', src/email.js):
// last week's report as the same Excel workbook as "Download Excel", with the
// ticket lists read as the app. Built on the server, so the zip is deflated
// to keep the attachment small.
import { deflateRawSync } from 'node:zlib';
import { lastWeek, weekLabel } from './weekly.js';
import { ticketRows } from './weeklyRows.js';
import { weeklyFileName, weeklyWorkbook } from './weeklyExcel.js';
import { XLSX_TYPE } from './xlsx.js';
import { loadWeekly } from './storage.js';

const MAX_PAGES = 200;
// Graph sendMail takes up to 4 MB per request; base64 adds a third.
export const MAX_ATTACHMENT_BYTES = 2800000;

/** Thrown while last week isn't built yet: the scheduler tries again next hour. */
export class WeekNotReady extends Error {
  constructor(message) { super(message); this.notReady = true; }
}

/** Every row of one list ('open' or 'created'), a page at a time. */
export async function readList(config, week, list, { overviewFieldId = null, rowsFn = ticketRows } = {}) {
  const rows = [];
  let columns = [];
  let nextPageToken = '';
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await rowsFn(config, week, list, { nextPageToken, overviewFieldId });
    columns = result.columns;
    rows.push(...result.rows);
    nextPageToken = result.nextPageToken;
    if (!nextPageToken) break;
  }
  return { columns, rows };
}

/** The attachment and wording for a weekly schedule, or throws (WeekNotReady while it's being built). */
export async function weeklyAttachment(schedule, settings, now = new Date(), { load = loadWeekly, rowsFn = ticketRows } = {}) {
  const config = (settings.weekly?.reports || []).find((r) => r.id === schedule.weeklyId);
  if (!config) throw new Error('The weekly report for this schedule was removed in Settings → Weekly report.');
  const week = lastWeek(now.getTime());
  const record = await load(config.id, week.from);
  if (!record?.builtAt) throw new WeekNotReady(`The week ${weekLabel(week)} isn’t built yet; it’s sent once it is.`);
  const overviewFieldId = settings.ticketSummary?.fieldId || null;
  const lists = record.excel
    ? { open: await readList(config, week, 'open', { overviewFieldId, rowsFn }), created: await readList(config, week, 'created', { overviewFieldId, rowsFn }) }
    : null;
  const bytes = weeklyWorkbook(record, lists, { compress: (data) => deflateRawSync(data, { level: 9 }) });
  if (bytes.length > MAX_ATTACHMENT_BYTES) throw new Error(`The Excel file is ${Math.round(bytes.length / 1000)} KB, too big to email (limit ${MAX_ATTACHMENT_BYTES / 1000000} MB). Download it from the Weekly report page instead.`);
  return {
    title: record.name || config.name,
    weekText: weekLabel(record.week),
    from: record.week.from,
    to: record.week.to,
    fileName: weeklyFileName(record),
    contentType: XLSX_TYPE,
    base64: Buffer.from(bytes).toString('base64'),
    tickets: lists ? lists.open.rows.length + lists.created.rows.length : 0,
  };
}
