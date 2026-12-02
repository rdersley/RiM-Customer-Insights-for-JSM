# Changelog

## 1.44.1 (2026-12-02)

- Weekly SD report, Excel trend analysis: the AI issue trends (Top 10 vPOS / Hardware issues) are read when the model sends its lists as text, which left both tables showing "No trends found." An answer with no usable trends now shows as an error with a rebuild hint, and is logged.

## 1.44.0 (2026-12-02)

- Weekly SD report: rebuilding a week whose notes were already saved now fills any text box left empty (Insights, Completed, In progress, Next steps) with the new AI text. Text agents typed and the action register are left as they are.

## 1.43.0 (2026-12-02)

- Weekly SD report, internal escalations: also lists escalations raised after the week ended (up to when the week is built or rebuilt), as they are now and marked *Raised after the week*. Escalations raised earlier and still open at the end of the week, and those resolved in it, are listed as before.

## 1.42.0 (2026-12-01)

- **Internal escalations on the Weekly SD report.** Issues the service team spots and escalates itself now get their own section on the weekly report page, the portal, the PDF and the Excel workbook (a new *Internal escalations* sheet). Give the Jira ticket (usually a Problem) the label `internal-escalation` and one of the report's organisations. Each week then lists the ones still open at the end of the week and those resolved during it, with the date raised, status, owner, the number of linked tickets, and the latest comment shared with the customer as the update (or the resolution once closed). Jira stays the record, so there's nothing to retype. Read when the week is built, so rebuild a week to refresh it.
- Settings → Weekly report: *Internal escalations label* per report (default `internal-escalation`; leave it empty to hide the section).

## 1.41.0 (2026-12-01)

- **Email the Weekly SD report automatically.** Settings → Customers → Email reports: a schedule's *Report* can now be *Weekly SD report (Excel)*. Choose one of the weekly reports, the day and time (or Send now only) and the recipients; each email attaches last week's workbook, the same as Download Excel (ticket lists included), with whatever insights and actions agents have added by then. If the week isn't built yet at the scheduled time, the schedule shows *Waiting* and sends as soon as it is (checked hourly).
- Excel files built on the server are compressed (a typical Ryanair week is about 0.5 MB instead of 5 MB), so they fit in an email.

## 1.40.0 (2026-11-25)

- **Week-by-week comparison table** ("Backlog and ticket activity": the last three weeks side by side: open, created (in all, per organisation, per focus category), resolved, % resolved, average open ticket age, created and resolved week on week) on the Weekly report page, the portal and the PDF, after Key metrics. Week-on-week changes are green when better (fewer created, more resolved) and red when worse. For weeks built from 1.39.0.
- Excel: the Backlog and Ticket Activity sheet is a boxed table like the Ryanair workbook: shaded labels, borders, green/red week-on-week figures.

## 1.39.0 (2026-11-25)

- **Weekly SD report Excel in the Ryanair weekly workbook layout.** Weeks built from now on download with:
  - *Backlog and Ticket Activity*: the last three weeks side by side: open at the end of each week (counted ticket by ticket), created (in all, per organisation and per focus category), resolved, % resolved, average open ticket age, created and resolved week on week.
  - *Tickets by Category Breakdown*: open tickets at the end of the week and tickets created in it, by category, and by category with its subcategories against last week (LW) and the week-on-week change.
  - *Trend Analysis by Overview*: top 10 issue trends for each of two focus categories (e.g. vPOS and Hardware): trend, number of tickets, devices affected and an example ticket. Grouped by AI once when the week is built, from each ticket's AI summary (or its title); the counts are made from the tickets the AI put in each trend. Follows the report's AI setting.
  - Ticket sheets: *Open Tickets* (open at the end of the week), the week's created tickets, and one per focus category, with the workbook's columns (Key … Ticket overview; named fields the site lacks are left out), dates in Irish time, the header row kept in view and filters on. Read from Jira page by page when someone downloads (agents, and portal customers for published weeks); not stored.
  - Then Workload, Action register and Insights and progress, as before. Weeks built before keep the earlier layout until rebuilt.
- Settings → Weekly report: **Focus categories for Excel** (up to two, each with a short sheet name). Empty: the two biggest categories each week.
- The weekly build also reads every open ticket (for the backlog per week) and three weeks back instead of two.

## 1.38.0 (2026-11-23)

- **AI ticket summaries: open tickets refreshed at most every 4 hours.** Since 1.36.1 all remaining AI cost was ticket summaries on Haiku (about $0.85 a day), mostly busy email threads summarised again after every reply. Now a new ticket is still summarised after 20 quiet minutes and a resolved one straight away, but an open ticket summarised less than 4 hours ago is deferred; a catch-up window 4 hours later summarises it once with everything that changed. Deferred tickets are skipped before their comments are read. Setting: Settings → Customers → AI ticket summaries → "Update open tickets' summaries at most every (hours)", 0–24, default 4 (also for settings saved before; 0 = every change). Run logs count "deferred".

## 1.37.0 (2026-11-06)

- **Weekly SD report as PDF:** Download PDF next to Download Excel in the Weekly report tab and on the portal's Weekly SD report. A4, in the report PDF's style: key metric boxes and the table per organisation, top issues by category (and subcategory), workload to resolve tickets, insights, the action register and progress (completed, in progress, next steps), with page numbers. The company logo is added (and the customer's when the report covers one organisation, or on the portal the viewer's organisation). Built in the browser like the Excel file; the agent page uses the notes as currently edited.

## 1.36.1 (2026-11-04)

- **Lower AI cost for ticket summaries** (Forge LLM charges were forecast at about $86 for November, almost all from ticket summaries on Sonnet):
  - Summaries use Claude Haiku 4.5, a third of Sonnet's price per token, with Sonnet as the fallback. Report and weekly AI are unchanged.
  - Quoted earlier emails ("On … wrote:", Original/Forwarded Message, From: blocks, > lines), mobile footers and disclaimers are left out of comments, so a reply no longer re-sends the whole thread. A description keeps a forwarded email whole unless real text stands above it.
  - Tighter bounds: description 3,000 characters (was 6,000), the last 12 public comments (was 20) of up to 800 characters (was 1,500).
  - A ticket is summarised after 20 quiet minutes (was 10), so an email back-and-forth gives one summary instead of several. The job's window now follows that setting (it was fixed at 10 minutes).
  - The run log shows "chars": what was sent to the AI, to keep an eye on cost.

## 1.36.0 (2026-11-03)

- **Weekly SD report: AI drafts the progress notes too.** Completed this week, In progress and Next steps (up to 5 lines each) are written with the insights and actions when a week is built. Completed uses last week's actions now marked Done and results the figures show (backlog down, % resolved up), never work that isn't in the data; In progress uses actions still open and last week's next steps not yet done; Next steps comes from the open and suggested actions. Like the insights, they fill the boxes until agents save their own notes; after that, Use AI suggestions loads them. Agents review before publishing. Same setting (Settings → Weekly report), now "Write insights, suggest actions and draft the progress notes with AI".

## 1.35.1 (2026-11-01)

- **Fix: 1.35.0 couldn't be deployed.** Forge allows only one five-minute scheduled trigger per app, and live surge detection already had it. Ticket summaries now run from the same trigger (src/fiveMinuteJobs.js): surge detection first, then summaries with the time left in the run. A failure in one doesn't stop the other.

## 1.35.0 (2026-11-01)

- **AI ticket summaries (Settings → Customers).** For chosen organisations, the app writes 2-4 plain sentences on what a ticket is about, what has been done and where it stands into a text field the admin picks, so Excel Report Manager and other exports can show it (Ryanair: email subject lines make poor ticket titles). A five-minute job summarises tickets that changed and have been quiet for 10 minutes; "Summarise existing tickets" works through the last N days in the background with progress shown. Only the title, request type, status, description and comments shared with the customer are sent (the service desk comments API with public=true&internal=false), never internal comments. A marker on each ticket (issue property retailinmotion.ticketSummary) skips tickets whose customer-visible text hasn't changed, so the app's own edit and internal comments cost no AI calls. The field is edited without notifications. No new permissions.

## 1.34.0 (2026-10-29)

- **Weekly SD report: insights and actions fill themselves in.** When a week is built, Atlassian-hosted Claude writes 3–6 insights and up to 5 suggested actions from the week's figures (backlog, % resolved, categories and subcategories, workload) and a few ticket summaries per top category. Last week's actions that aren't Done carry over with their owner, due date and status. In the editor, actions are labelled "Suggested by AI" or "Carried over from last week". Agents review, edit and save before publishing.
- Until agents save their own notes, a rebuild rewrites the suggestions. After that their notes are kept, and **Use AI suggestions** loads the latest ones into the editor. If the AI step fails, the build still finishes, keeps the carried actions and shows why.
- Settings → Weekly report: "Write insights and suggest actions with AI" (on by default, per report). No new scopes: the app already uses Forge LLMs.

## 1.33.0 (2026-10-28)

- **Weekly SD report** (requested by Ryanair): a report for last week, Monday to Sunday in Irish time, built by a background job early every Monday and kept for 12 weeks. A Jira admin sets it up in Settings → Weekly report: a name, up to 10 organisations (e.g. Ryanair and Ryanair Crew), optional projects, a category field and an optional subcategory field (a cascading category gives its second level). Sections follow the customer's layout:
  - **Key metrics:** open tickets (at the end of the week), created and resolved last week, % resolved last week and week on week, for all organisations together and for each. % resolved = resolved in the week ÷ (open at the start of the week + created in it). Open counts are Jira's count of unresolved tickets now, wound back with the tickets created and resolved since.
  - **Top issues:** tickets created last week by category, with the week before, and the biggest category by subcategory.
  - **Workload to resolve tickets** (the KPI Ryanair asked for): for tickets resolved last week, by category, handling time (time in handling statuses from each ticket's history, using the AHT handling statuses), time per ticket, share of the work, status changes and reassignments per ticket, and logged work.
  - **Insights, action register (action, owner, due, status) and progress** (completed this week, in progress, next steps), written by agents per week. They survive a rebuild.
- New **Weekly report** tab on the Customer Insights page: pick a report and week, Rebuild / Build now, edit and save the notes, **Download Excel**, and (Jira admins and project admins) **Publish to portal** / Remove.
- New portal menu item **Weekly SD report**: customers in any of the report's organisations see each published week and can download it as **Excel**. Switched on per report, separately from service reports.
- Excel files (Key metrics, Top issues, Workload, Action register, Insights and progress) are built in the browser by a small built-in writer (src/xlsx.js); nothing leaves Atlassian. No new scopes.

## 1.31.1 (2026-10-20)

- **Settings → Internal:** the default view lists every set of project settings with its projects and whether Escalation levels and Hardware dispatch are on, with an Open button, and says that both are set per project. They were easy to miss behind the Editing dropdown.

## 1.31.0 (2026-10-20)

- **Devices: everyone has a device, not everyone reports.** Every Ryanair crew member has their own device (8 crew use an aircraft over a day, 4 in the morning and 4 in the afternoon), so devices in use a day are all crew flying again ("% of them with a device", default 100%). What 1.28/1.29 modelled as fewer devices in use is really fewer tickets: a new "% of affected crew who raise a ticket" (default 100%; "One per crew team" from the roster, 25.3%) scales reported devices up to an estimate of devices affected. P1/P2 compare that estimate with devices in use, e.g. 240 reported ≈ 950 affected of 4,734 (20%) → P1. Cards, alerts and incident tickets show both: "240 reported (≈950 affected) of 4,734 vPOS (20.1%)".

## 1.30.1 (2026-10-20)

- **Fix:** an Internal report for projects without escalation levels or hardware dispatch switched on (e.g. HW) failed: the resolvers return nothing, which reaches the page as an empty object, and the Escalation levels and Hardware dispatch cards (and the PDF) read it as data. They now treat it as switched off. Team performance is guarded the same way.

## 1.30.0 (2026-10-20)

- **Reports are open to every agent:** per-agent rows in Team performance and refreshing the customer health list no longer need a Jira admin. The settings page (Jira settings → Apps → Customer Insights), email reports, logos, backup and the settings page's spike check stay Jira admin only. Publishing to the customer portal is unchanged (Jira admins and project admins).

## 1.29.1 (2026-10-20)

- **No more blank page when part of a report fails:** each report card (team performance, hardware dispatch, escalation levels, devices, SLAs and the rest) now shows its own error in place of the card, and the rest of the report still shows. If the page itself fails, it says what went wrong with a Try again button instead of an empty frame. The message names the error, so the cause can be fixed.

## 1.29.0 (2026-10-20)

- **One device user per crew team:** a crew of four works several sectors on one aircraft (a morning crew, then an afternoon crew), so counting flights over-counted devices in use. The roster upload now counts crew teams a day (crew working the same flights) and the button is "One per crew team": 25.3% of crew flying from the 20–21 Oct roster (1,198 teams a day), so about 1,198 devices of each type in use a day and P1 at about 240 affected. Replaces "One per flight"; the percentage stays adjustable.

## 1.28.0 (2026-10-20)

- **Devices in use a day, adjustable:** next to "Typical % of crew flying per day", each crew list has "% of them using a device" (default 100%). Ryanair say only one crew member per flight reports a device issue, so the roster upload now also counts flights a day and offers a "One per flight" button (75.1% from the 20–21 Oct roster: 3,553 flights for 4,734 crew). Devices in use a day = crew × % flying × % using a device; the card shows the result and the device counts that would suggest P1 and P2. Both percentages can be changed at any time.

## 1.27.0 (2026-10-20)

- **Hardware dispatch** (Internal tab, switched on in a project's settings, e.g. HW): the share of devices sent within the target (48 hours by default; calendar hours from the request to the first move to a sent status such as Dispatched to Customer or Waiting Device Return), typical and 90th-percentile time to send, the queue waiting now with its age (over target, up to 7 days, 7–30, 30–90, over 90), devices sent but not yet returned, and requests against devices sent per week for 12 weeks with whether the queue is growing or when it clears. Every figure is split by device type (the Device Type field). In the PDF too, and it can be hidden under Report sections. Narrow by client to see one customer.

## 1.26.0 (2026-10-20)

- **SLAs for customer reports:** the Customers tab of settings has its own SLAs card, so customer reports can use different SLA fields from internal reports, or none. It starts with the SLAs chosen before (shared with internal reports until now).
- **Report sections** is now the first card on the Customers tab.

## 1.25.0 (2026-10-20)

- **P1/P2 against crew flying that day (Ryanair contract):** each crew list in Settings → Customers → Crew numbers has a "Typical % of crew flying per day". Upload a roster once (one row per crew member per flight, e.g. PreDailyRoster: FlightDate, CrewCode…) and it works the share out: distinct crew per day, averaged over the file's days, against the crew list (about 29% from the 20–21 Oct roster). It is read in the browser and only the share is saved; it can also be typed in. Devices in use a day = crew × that share × devices per crew member.
- Live surges judge devices affected against the devices in use that day. Reports judge each issue on its worst single day against the same daily figure (P1 at 20%+, P2 at 5%+ by default, per device type). Without a share, the whole fleet is used as before.

## 1.24.0 (2026-10-20)

- **Present to a client:** a button in the page header. Choose the customer and, until you press Stop presenting, the page shows only them: the organisation picker is locked to them, alerts are only theirs, and the customer health list, the report's health card (and its PDF section) and the Internal tab are hidden. Any report already on screen is cleared when you start. Kept in this browser only; other agents see the normal page and no settings change.

## 1.23.0 (2026-10-20)

- **Report sections:** Settings → Customers and Settings → Internal each have a Report sections card to show or hide any section of the report: AI summary, ticket activity, what stands out, customer health, flow and workload, team performance, escalation levels, breakdowns, tickets per 100 crew, when tickets arrive, data quality, where the effort goes, devices affected, SLAs, knowledge gaps and the customer portal card. Hidden sections are left out of the page, downloaded PDFs and emailed PDFs, and their data isn't fetched. Headline numbers and issue patterns always show. Customer portal reports are unchanged.

## 1.22.0 (2026-10-16)

- **Customer health score:** a 0–100 score (Healthy 75+, Watch 50–74, At risk under 50) from five signals, each scored 0–100 and weighted: ticket volume against the previous period (20%), share of tickets in rising or new issues (20%), SLAs met (25%), open tickets over 30 days old (20%) and customer satisfaction (15%). Signals without enough data are left out and the rest weighted up. Internal only: never on the portal or sent to customers.
- **On every customer report:** a Customer health card with the score, each signal's detail and score, and the weakest signal. "Include in PDF" (on by default) adds it to the Export PDF.
- **All-customers list:** Settings → Customers → Customer health. Choose up to 50 organisations; each is scored once a day (from 05:00 UTC) over the last 30 days, as the app. The Customer Insights page lists them worst first with the 7-day change, a 30-day trend line, the weakest signal and Analyse. Agents only see organisations they can see. Admins can Refresh now.
- **Email reports:** schedules with no customer recipients (internal only), and test sends, include the health score in the PDF.
- Reports now read the satisfaction (CSAT) rating with the tickets, for the score.

## 1.21.1 (2026-10-15)

- **Retail inMotion logo:** shown as the app's icon in the Jira sidebar and in place of the letter tile in the header of the Customer Insights page and its settings. (The customer portal keeps its own branding.)

## 1.21.0 (2026-10-15)

Adds the app's first outside connection (Microsoft 365, for email only), so it is a major Forge version: a Jira admin approves the upgrade in Manage apps.

- **Email reports:** Settings → Customers → Email reports. Connect a Microsoft 365 mailbox (tenant ID, app client ID, client secret, sender) and add schedules: organisation(s), report period, weekly (day and hour) or monthly (day and hour) in a time zone, or send-only; internal and customer recipients; subject and message; optional AI summary. Each send runs the analysis for the period as the app, builds the same PDF as Export PDF (with crew rates, devices, channel heatmaps and logos) and emails it as an attachment. **Send now**, **Send test** to one address, and a log of recent sends.
- The client secret is stored encrypted as a Forge secret, never shown again, and left out of backups.

## 1.20.1 (2026-10-15)

- **PDF: a heatmap per contact channel.** Under the overall "When tickets arrive" chart and the channel table, the agent and portal PDFs now draw a heatmap for each channel (e.g. Phone, then Email; up to 4, not "Not set"), with the same hour columns and each channel's share, busiest day and hours, so they can be compared on paper. Each chart is shaded against its own busiest hour.

## 1.20.0 (2026-10-15)

- **When tickets arrive, by contact channel:** choose the channel field in settings (Customers → Contact channel, e.g. Issue Received by). The heatmap then has All / Phone / Email… buttons with each channel's share, busiest hours and busiest day, and a line comparing where each channel peaks. Shown on agent reports, the PDF (a table per channel), the customer portal's Service report (from its next live refresh) and the portal PDF. Read from each analysed ticket; no extra Jira calls.

## 1.19.0 (2026-10-13)

- **Escalation levels** (Internal tab, per project settings, e.g. SD only): for tickets created in the period, the highest support level each reached (stayed at 1st level, went to 2nd, went to 3rd) with counts and percentages, and the time from creation to reaching 2nd and 3rd level (typical, average and 90th percentile). Worked out from status history. Switch it on in Settings → Internal → (project settings) → Escalation levels and list each level's statuses, or leave them empty to recognise "1st/2nd/3rd" in status names. The card shows which statuses counted as which level.

## 1.18.0 (2026-10-13)

- **Devices affected:** choose the ticket field that holds the device ID or serial, and the device type field, in settings (Customers → Devices). Reports get a Devices affected card: distinct devices per recurring issue, by device type, against the fleet. **Live surges** show devices affected too (also in the incident ticket's description).
- **Fleet from crew numbers:** each device type has a number per crew member (defaults: 1 vPOS and 1 card reader), so the fleet is worked out from the crew list until Assets is fully populated.
- **Suggested priority:** P1 at 20%+ of a fleet affected and P2 at 5%+ by default (admin thresholds). Suggestions only; agents decide.

## 1.17.3 (2026-10-12)

- AHT is shown in minutes ("4 min", "1 h 20 min", "under 1 min") instead of tenths of an hour, so short handling times no longer show as 0 h. Sorting by AHT uses minutes too.

## 1.17.2 (2026-10-12)

- **AHT fix:** ticket history times are read whether Jira sends them as dates or epoch numbers, and repeated history entries are counted once. Time in progress with nobody assigned goes to whoever moved the ticket there.
- **AHT check:** when few tickets have handling time, Team performance lists the statuses those tickets actually passed through, so the handling statuses in settings can be matched exactly.
- Security: forces the patched prosemirror-view (npm audit).

## 1.17.1 (2026-10-12)

- Team performance (agent figures and AHT) is only on the Internal tab. Customer reports no longer show it, and the server refuses it for customer analyses.

## 1.17.0 (2026-10-12)

- **AHT (average handling time)** on Team performance: how long tickets were in progress while assigned to each agent, per ticket they worked on, plus total handling hours, for each agent (Jira admins) and the team. Worked out from each resolved ticket's status and assignee history; a ticket passed between agents splits its time. By default every "in progress" status counts except waiting ones (Waiting for customer, Pending, On hold…); settings (Internal → Handling time) can list the exact statuses instead.

## 1.16.0 (2026-10-12)

- **Team performance:** reports (both tabs) get a Team performance card for tickets resolved in the period and open now: resolved, typical time to resolve, SLA met (the SLA fields that apply), customer satisfaction (average rating and how many rated), time logged, open tickets and the oldest, and the work mix (top issue types and the share that was urgent). **Per-agent figures are shown to Jira admins only**; everyone else sees team totals. Nothing is stored: figures are worked out when the report runs. Large periods are sampled evenly.

## 1.15.0 (2026-10-11)

- **Settings per project:** on the Internal tab of settings, add project settings (for example IT Help, or Service Desk for SD and HW) with their own client fields, breakdown fields, SLAs, patterns, words that mean the same and placeholders. A new set starts as a copy of the default. An internal analysis uses a project's settings when every chosen project shares them; anything else uses the default internal settings, and the report says which were used.
- Clients are matched in every client field across all settings, so "SD Client" and "Client" both work whichever settings apply.

## 1.14.0 (2026-10-11)

- **SLAs:** choose the service project SLA fields that matter in settings (Internal → SLAs; for example Time to resolution, Time to first response). Reports on both tabs show the share met and breached in the period, the recurring issues that breach most, and the breakdown values (such as teams) with the highest breach rate. Works with full analysis too.
- **Knowledge gaps:** a "Check knowledge base" button on reports searches the knowledge base for each of the top 15 recurring issues and flags the ones with no matching article, with links to any matches. Searches run as the agent, so they only find articles the agent can see.

## 1.13.0 (2026-10-11)

- **Internal pattern settings:** the Internal tab of settings has its own minimum tickets per pattern, words that mean the same and placeholder values, used by internal reports (and their AI merge and full analysis). Internal word lists start with IT defaults: laptop/notebook/pc, login/sign in, password, MFA/2FA/authenticator, VPN/remote access, access/permissions. Customer settings are unchanged.
- The General tab is now Backup.

## 1.12.0 (2026-10-11)

- **Settings in tabs:** Customers (breakdown fields, crew numbers, spike alerts, surge detection, portal, PDF logos), Internal (client fields and breakdown fields) and General (patterns, data quality, backup & restore).
- **Internal breakdown fields:** internal reports have their own breakdown fields (for example team, component or category), separate from customer reports. Project and Client are still added automatically. Until some are chosen, internal reports show only Project and Client.

## 1.11.1 (2026-10-11)

- The Internal tab reads the client fields each time it opens, so a change in settings shows without reloading the page.
- Settings: the client field list has a search box, with ticked fields at the top.
- Logs record the flow counts and how many client fields are set.

## 1.11.0 (2026-10-10)

- **Internal analysis:** a new Internal tab analyses your own projects instead of customer organisations: pick projects and, optionally, clients. The client is read from the client fields a Jira admin chooses in settings (for example SD Client in SD and Client elsewhere). Leave projects empty to follow a client across every project. Recurring issues, AI summary and categories, trends, time of day and full analysis all work the same. Internal reports break down by Project (several projects) and Client (several or no clients chosen), with drill-down.
- **Where the effort goes:** recurring issues ranked by time logged on their tickets, or by tickets × typical time to resolve when little time is logged.
- **Flow and workload** (Customers and Internal): tickets created against resolved over the period, backlog change, open tickets now and their age, and a forecast of tickets per week for the next 4 weeks from the last 12 (with a normal range), plus the busiest hours of the week ahead for staffing.

## 1.10.0 (2026-10-10)

- **PDF logos:** a Jira admin uploads your logo and a logo per customer organisation in settings (PDF logos). PDFs show yours top left and the customer's top right, on the agent page and the portal's Download PDF. Images are shrunk in the browser before saving (PNG, JPEG or SVG in; at most 800 × 300 pixels kept).
- **Crew lists for several organisations:** one crew list can now cover several organisations (for example Ryanair Crew, Hardware, Bond and Head Office). Reports for any of them, on their own or together, show tickets per 100 crew. Lists saved earlier carry over. When some analysed organisations aren't in the list, the report says which.
- The settings log now records how many crew lists and whether surge detection is on.

## 1.9.0 (2026-10-09)

- **Live surge detection:** every 5 minutes, the latest tickets from watched organisations are grouped like a report. When enough tickets about the same issue arrive within the window (admin thresholds: tickets, minutes, times the normal rate for the last 7 days, and optionally a number of bases), agents see a **Live surges** alert at the top of the page. Off until a Jira admin turns it on in settings.
- **Incident ticket for System Alert Manager (optional):** one "Possible incident" ticket per surge in the chosen project (SD, P2 by default, so "Send System Alert" is available), with the matching tickets linked and chosen fields (such as the client) copied from them. Later tickets on the same surge are linked with a comment instead of raising another ticket. The Organizations field is never copied, so customers don't see it.

## 1.8.0 (2026-10-09)

- **Tickets per 100 crew:** a Jira admin uploads a customer's crew list in settings (Crew numbers). Only the number of crew per base is kept; the file is read in the browser, so names and contact details never leave the admin's computer. Reports then show tickets per 100 crew overall and for each base, ranked by rate and compared with the average, so a small base with lots of issues stands out next to STN or DUB. Small bases are marked, bases with tickets but no crew number are listed, and the table is in the PDF and CSV.
- **Portal (optional):** tick "Show on portal" for an organisation and its live portal report shows requests per 100 crew from the next refresh, in the page and the PDF.

## 1.7.0 (2026-10-09)

- **AI categories:** "Summarise with AI" now also sorts the issues into a few broad categories (for example vPOS, payment devices, stock and products) with totals and change, and each category opens to its patterns. Switch between By category and All patterns. Categories are in the PDF and CSV, and the AI overview leads with them.

## 1.6.0 (2026-10-09)

- **Create problem:** turn a recurring issue into a Jira problem (created as the agent), with the facts and optionally links to up to 20 example tickets. Uses the existing permission to create issues: no new scopes.
- **Portal: when requests arrive:** busiest hours, busiest day and a heatmap on portal reports, in the publishing agent's time zone. Reports published earlier show UTC until they're replaced.
- **Portal: Download PDF:** customers can download their service report as a PDF, with the same layout as the agent page's Export PDF and only what the portal page shows.

## 1.5.0 (2026-10-07)

- **Export PDF:** a printable report next to Export CSV, built in the browser: headline numbers, the AI summary and follow-ups (when generated), ticket activity, the top 25 recurring issues with where they happen, time to resolve and peak hours, example tickets for the top 10, breakdowns, when tickets arrive, and data quality. It uses the AI names when the AI summary has been run, and notes sampling and drill-down filters.

## 1.4.0 (2026-10-07)

- **Words that mean the same:** tickets that call the same thing by different names now group together, for example "Bluepad connection" and "Pinpad connection", or "sync" and "synchronisation". Admins edit the lists in settings (Patterns); the first word of each list names the pattern. Defaults cover payment devices (pinpad, bluepad, pin pad, card reader…), sync and log in. The AI merge and live report refreshes are given the same lists.

## 1.3.0 (2026-10-02)

- **Several organisations at once:** analyse up to 10 organisations together. A By Organisation breakdown is added automatically, with drill-down and Open in Jira, and each issue shows its split by organisation. Portal reports stay one organisation each.

## 1.2.0 (2026-10-02)

- **When tickets arrive:** a day-of-week × hour heatmap in the agent's time zone, with the busiest hours, busiest day and the share created out of hours. Each issue says when it mostly happens, and the AI summary can mention it.
- **Licensing:** sites on the evaluation list are allowed even when Forge reports an inactive licence (sharing-link installs).

Marketplace readiness:

- **Customer portal is off by default** and switched on per site in settings. The `PORTAL_REPORTS` Forge variable is gone: variables apply to every site installed from an environment.
- **No account ids are stored.** Reports no longer keep who published them and alerts no longer keep who dismissed them; ids stored by older versions are removed by the hourly job.
- **One production build:** `main` with licensing on; internal and evaluation sites are allowed through `EVALUATION_CLOUD_IDS`.
- README rewritten to match the app, with a data and permissions table.

## 1.1.0 (2026-10-01)

Needs permission to create Jira issues (`write:jira-work`), so a Jira admin approves the upgrade. Tickets are only created when an admin switches it on.

- **Resolution time:** median time to resolve and share still open, for the period, each pattern and each breakdown value.
- **Drill-down:** click a breakdown value to analyse just those tickets; **Open in Jira** for patterns and values.
- **Data quality:** share of tickets with no value or a placeholder (Unknown, Please update…) per breakdown field, with examples. Placeholder values are an admin setting.
- **Trends:** a trend line and New / Rising / Steady / Fading for each pattern.
- **Spike alerts:** a daily check of watched organisations; patterns that jump show as alerts in the app, and optionally as Jira tickets in a chosen project.
- **Customer portal:** customers see the same report as agents for their own organisation, built by the app from their organisation's tickets: trends, time to resolve, example requests linking to the portal, and breakdowns an admin marks **Show on portal**.
- **Fixes:** links to tickets and searches now open the Jira site, not api.atlassian.com.

## 1.0.0 (2026-10-01)

First feature-complete version, running on the RiM work site and sandbox.

- **Analysis:** recurring patterns per customer organisation, with exact totals and trends against the previous period. Large customers are sampled evenly; **Analyse every ticket** removes the sample. Period presets (this or last week, month and quarter, and more).
- **Patterns:** grouping that ignores ticket codes, templates and word forms. AI merges patterns that are the same issue and names them. The **minimum tickets per pattern** is configurable (default 3).
- **AI summary:** Atlassian-hosted Claude (Forge LLMs). Gives an overview, suggested follow-ups, and names and descriptions for each pattern.
- **Breakdowns:** up to **5** admin-chosen fields (for example base or device type), with "where it happens" on each pattern.
- **Settings page:** Jira settings → Apps → Customer Insights.
- **Customer portal:** reviewed reports, optionally kept up to date daily or weekly, with a customer Refresh button limited to once an hour.
- **Reliability:** Jira rate limits (429) and brief outages (503) are retried with back-off.
- **Licensing:** Marketplace licensing that fails closed in production, with an allow-list for evaluation sites.
