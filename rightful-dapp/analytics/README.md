# Rightful Analytics

Project Redbird — Rightful (RTFL) dApp

Updated: 13-Dec-2026

## Website links

| Location | URL |
| --- | --- |
| Bookmark for testing updates | https://rightful.cc/?admin |
| CMC profile and posts | https://rtfl.cc |
| X, Telegram, GitHub and normal visitors | https://rightful.cc/ |

## Admin mode

Use the testing bookmark when reviewing website updates. Events are still recorded, but are marked `is_admin=true` and excluded from normal dashboard reports and CSV exports by default.

Admin mode persists in session storage for the browser tab, including page refreshes. Use https://rightful.cc/?admin=off to resume normal tracking. Switching modes creates a new analytics session ID and clears stored source and campaign tags. Use the testing bookmark again in a new tab to ensure admin mode is active.

The `admin` URL parameter is an analytics classification, not a login or access credential. It does not grant access to the dashboard or change wallet or minting permissions.

## Traffic attribution

Cloudflare redirects rtfl.cc and www.rtfl.cc (302) to https://rightful.cc/?source=cmc. The browser records the CMC source for the tab session, and reports label these visits CMC. Other traffic uses the browser-reported referring hostname or `direct/unknown`. Reserve rtfl.cc for CMC: any visitor using it will be attributed to CMC. The source tag is attribution, not proof of origin. Historical source/campaign columns remain in the database and CSV.

## Dashboard

Open https://rightful-analytics.onrender.com/ and sign in with username `admin` and the configured `ADMIN_PASSWORD`.

- Select the From and Through dates (inclusive, UTC). The initial range is the last seven UTC calendar days, including today.
- Alternatively select **Last N minutes** and enter 1–600 minutes. The window ends at the time of each request.
- Click **Refresh** to update the report.
- Leave **Exclude admin activity** checked for public adoption statistics. Uncheck it to include both public and admin activity.
- Separate admin event and session totals remain visible regardless of the filter.
- Event counts show total occurrences, distinct session IDs, and event sessions as a percentage of page-visit sessions.
- Traffic sources show page visits and distinct sessions grouped by source.
- **Export events CSV** uses the selected time range and admin filter, with a maximum of 100,000 rows per export.

Session counts are not unique people or wallet counts. Repeated visits, different tabs or devices, and missing page-visit events can affect the results. Percentages are not necessarily a sequential conversion funnel.

## Files

| File | Purpose |
| --- | --- |
| `server.js` | Event ingestion, dashboard authentication, reports and CSV export |
| `schema.sql` | PostgreSQL table, date index and admin classification migration |
| `dashboard.html` | Date selection, admin filter, event and traffic reports |
| `package.json` | Node.js dependencies and start command |
| `../html/analytics.js` | Browser event tracking and session/source classification |

The browser sends events to `https://rightful-analytics.onrender.com/event`. The server accepts recognized events from configured frontend origins. Tracked events include page visits, Rights lookups, wallet connections, mint attempts and outcomes, explorer clicks, whitepaper clicks (including the mint-message link), Telegram, GitHub and FAQ clicks.

The event database stores UTC timestamps, random session IDs, event names, referrer hostnames, source/campaign tags, device category and admin flags. The event schema does not store wallet addresses, signatures, private keys or IP addresses. Hosting infrastructure may maintain separate request logs. 

## Render deployment

Analytics service: `rightful-analytics`

- Root directory: `rightful-dapp/analytics`
- Build command: `npm install`
- Start command: `npm start`
- `DATABASE_URL`: PostgreSQL connection URL (keep private).
- `ADMIN_PASSWORD`: dashboard password, at least 16 characters (keep private).
- `FRONTEND_ORIGINS`: comma-separated allowed origins, e.g. `https://rightful.cc,https://www.rightful.cc`.
- `PORT`: supplied by Render, with a code default of 10000.

Commit and push changes, then deploy the analytics service before the frontend service (`project-redbird`). The server runs `schema.sql` on startup and adds `is_admin` if missing. Existing rows are retained and default to non-admin. Check `/health` for database connectivity and confirm the dashboard loads. Back up the database before migrations and keep database retention/expiry under review.

## Verification after deployment

1. Open the testing bookmark and perform a Rights lookup.
2. Refresh the dashboard and verify admin totals increase while normal counts exclude the test events.
3. Uncheck **Exclude admin activity** and verify those events appear in the report and CSV.
4. In a fresh non-admin tab, open a link from Telegram or X and check the reported referring hostname. This test counts as public traffic.
5. In a fresh non-admin tab, visit https://rtfl.cc and verify CMC appears in the dashboard. This counts as public traffic.
6. Return to the testing bookmark for subsequent reviews.

Historical testing events cannot be reliably reclassified without identifying their session IDs. The admin filter applies to newly classified events; it does not automatically clean up earlier statistics.

This README documents the admin/time-range and CMC attribution updates. Live deployment and migration results should be verified separately.


### Last event activity

The Event counts table includes a **Last** column (hours:minutes elapsed since the latest matching event, calculated at report generation). It respects the selected time range and admin exclusion. Refresh to update the elapsed times.
