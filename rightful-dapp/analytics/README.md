# Rightful Analytics

Project Redbird — Rightful (RTFL) dApp

Updated: 17-Dec-2026

## Website links

| Location | URL |
| --- | --- |
| Bookmark for testing updates | https://rightful.cc/?admin |
| CMC profile and posts | https://rightful-rtfl.onrender.com |
| X, Telegram, GitHub and normal visitors | https://rightful.cc/ |

## Admin mode

Use the testing bookmark when reviewing website updates. Events are still recorded, but are marked `is_admin=true` and excluded from normal dashboard reports and CSV exports by default.

Admin mode persists in session storage for the browser tab, including page refreshes. Use https://rightful.cc/?admin=off to resume normal tracking. Switching modes creates a new analytics session ID and clears stored source and campaign tags. Use the testing bookmark again in a new tab to ensure admin mode is active.

The `admin` URL parameter is an analytics classification, not a login or access credential. It does not grant access to the dashboard or change wallet or minting permissions.

## Traffic attribution

Requests from the allowed CMC frontend origins (https://rightful-rtfl.onrender.com, https://rightful-rtfl.cc, https://www.rightful-rtfl.cc) are classified as CMC by the server. Add only active/approved frontend origins to FRONTEND_ORIGINS. Other traffic uses the browser-reported referring hostname or `direct/unknown`. Origin classification is attribution, not proof of origin. Historical source/campaign columns remain in the database and CSV.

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

`rights_found` means a successful, internally consistent lookup whose total primary historical Rights is greater than zero. `zero_rights_found` means that same successful lookup returned exactly zero primary historical Rights; failed or inconsistent lookups are not counted as zero. A wallet with positive historical Rights that have already been fully minted still counts as `rights_found`. No amounts or wallet addresses are sent with these events. The dashboard shows both outcome rows even when a row has no logged events. Zero-rights tracking starts at deployment; earlier visits cannot be backfilled from existing analytics.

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

Commit and push changes, then deploy the analytics service before the frontend services (`project-redbird` and `rightful-rtfl`). The server runs `schema.sql` on startup and adds `is_admin` if missing. Existing rows are retained and default to non-admin. Check `/health` for database connectivity and confirm the dashboard loads. Back up the database before migrations and keep database retention/expiry under review.

## Verification after deployment

1. Open the testing bookmark and perform a Rights lookup.
2. Refresh the dashboard and verify admin totals increase while normal counts exclude the test events.
3. Uncheck **Exclude admin activity** and verify those events appear in the report and CSV.
4. In a fresh non-admin tab, open a link from Telegram or X and check the reported referring hostname. This test counts as public traffic.
5. In a fresh non-admin tab, visit https://rightful-rtfl.onrender.com and verify CMC appears in the dashboard. This counts as public traffic.
6. Return to the testing bookmark for subsequent reviews.

Historical testing events cannot be reliably reclassified without identifying their session IDs. The admin filter applies to newly classified events; it does not automatically clean up earlier statistics.

This README documents the admin/time-range and CMC attribution updates. Live deployment and migration results should be verified separately.


### Last event activity

The Event counts table includes a **Last** column (hours:minutes elapsed since the latest matching event, calculated at report generation). It respects the selected time range and admin exclusion. Refresh to update the elapsed times.


## Mint diagnostics (17-Dec-2026)

The mint handler is the only source of mint-click and success events.
The following new counts are not directly comparable to historical mint_click or mint_unconfirmed totals.

- `mint_attempt`: button handler accepted a connected wallet, matching lookup, positive remaining Rights and valid amount. Disabled, duplicate or invalid local clicks are not counted.
- `mint_click`: live registry and minter checks confirmed positive remaining Rights and a valid selected amount. A stale lookup with zero live remaining does not count.
- `mint_signature_requested`, `mint_signature_received`: sponsored typed-data signature stages.
- `mint_sponsor_requested`: sponsored request sent; `mint_sponsor_error`: sponsor request/response failed.
- `mint_wallet_tx_requested`: self-paid wallet transaction requested.
- `mint_tx_submitted`: a valid transaction hash was returned; it does not prove confirmation.
- `mint_success`: the existing receipt confirmation check succeeded, recorded before refreshing the UI.
- `mint_rejected`: explicit signature or wallet transaction rejection.
- `mint_ineligible`: live Rights are zero or below the selected amount.
- `mint_signature_error`, `mint_preflight_error`: errors before submission.
- `mint_confirmation_error`: receipt check failed; `mint_failed`: reverted receipt observed.
- `mint_unconfirmed`: submission was attempted but the outcome is uncertain. Never automatically retry.

The diagnostic table groups terminal outcomes by stage, fixed error category, gas mode and connection method. Sponsor and confirmation error events are also visible in the main event table; do not add them to terminal counts. A random attempt ID in the CSV correlates events from one accepted click; IDs are not wallet addresses. The CSV appends attempt_id, mint_mode, wallet_method, mint_stage and error_code to the existing columns. Old rows have blank diagnostics. No raw errors, transaction hashes, wallet addresses or signatures are included in these new analytics fields. The server allowlists all categories. Events are best-effort; missing events, abandoned sessions and a delayed receipt may leave attempts unresolved.

Deploy analytics first: schema.sql adds five columns without deleting rows or changing existing columns. No new environment variable is required. Then deploy both frontend services with the matching app.js and analytics.js. Refresh the testing tab using ?admin, uncheck Exclude admin activity in analytics, and verify results without submitting a transaction for a wallet that has no remaining Rights. For an eligible wallet, you may cancel a signature prompt to verify mint_rejected without minting. Only run a successful-mint test with an eligible wallet and intended amount.

## Shared Community mint-recipient count

The analytics service now maintains the verified distinct RTFL mint-recipient
checkpoint in the `rtfl_mint_checkpoint` PostgreSQL table (one row). The
bundled `rtfl_mint_seed.json` is the verified public blockchain seed; it
is included here because Render uses the analytics directory as its service root.

- The worker starts with the newest persisted checkpoint, then scans only the
  outstanding ranges every 60 seconds (or as soon as the preceding scan finishes
  and the next scheduled interval occurs).
- Community aggregator is attempted first, Phantom RPC second. Chain ID,
  Community fork hash, checkpoint hashes, 60-block confirmation depth, event
  integrity and matching totalSupply are verified before committing a range.
- A PostgreSQL advisory lock prevents overlapping workers during deployments.
- `GET /mint-wallet-count` returns only the shared count, block number and
  last successful check time. It never makes a blockchain query or accepts
  a count update from a visitor.
- The dApp reads this aggregate every 60 seconds. After a confirmed mint, it
  immediately displays +1 locally. A repeat mint can temporarily overcount;
  the next successful scheduled fetch reconciles the number with the shared
  verified unique-wallet count. The provisional addition is never persisted
  or reported to the count service. Existing anonymous mint analytics remain
  unchanged.
- If the analytics service sleeps, the worker also sleeps. An always-on
  instance is recommended for predictable refreshes and fast first reads.

Deploy analytics first; verify
`https://rightful-analytics.onrender.com/mint-wallet-count` returns a JSON
aggregate, then deploy both static frontend services. No new environment
variables, new service, or signer change are required. The schema migration
creates a new table only; keep existing analytics events and configuration.

Run the mock RPC/DB and browser behavior tests from the repository root:

```sh
node --test rightful-dapp/analytics/test/mint-wallet-stats.test.js
```
