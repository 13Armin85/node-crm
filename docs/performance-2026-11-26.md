# Mobile and server performance — 26 November 2026

This release targets initial JavaScript, redundant requests, background work, dashboard data transfer and mobile interaction costs. Existing record permissions, financial calculations, form definitions and exports remain covered by regression checks.

## Changes

- Load authentication, administrator/user layouts, estate pages, settings, dynamic modules and record workspaces on demand. The sign-in page no longer imports the entire CRM route catalog.
- Remove the unused theme-editor provider from the application root. Keep the existing theme controls.
- Load ExcelJS only when an XLSX import/export is requested; CSV handling does not load it. Spreadsheet validation and formula escaping are retained.
- Share identical GET requests only while they are in flight. Keys include the session, person filter and mutation generation. Return independent copies to consumers, remove failed/completed requests immediately, and separate reads after successful mutations. No private response cache or permission cache is introduced.
- Request grouped task/lead counts for the dashboard. MongoDB returns counts instead of complete documents. Keep the legacy status endpoint response available. Add an additive task status index, reuse the freshly authenticated actor within task requests, and use lean legacy status reads.
- Compress large API responses with Express compression at level 3 and a 1 KiB threshold. Preserve `private, no-store`, authorization variance and fresh session checks; leave sign-in responses uncompressed.
- Stop visibility/notes refresh work in hidden or offline tabs and refresh when the page becomes visible or connectivity returns. Existing foreground polling intervals are retained.
- Replace increment-by-one counter intervals with a bounded animation; show final values immediately on touch devices and for reduced-motion preferences. Reuse task date formatters and memoize task rows.
- Load the task editor only when opened. Move font discovery into the HTML head, preconnect to font origins, and load the font stylesheet without blocking the initial render.
- Avoid mobile backdrop blur and hover transforms, restrict record-button transitions to color changes, provide 44 px record touch targets, and respect portrait/landscape safe areas.
- Warm the release's public JS/CSS files in IIS. The optional publication switch enables first-request static compression only when IIS hosts exactly the CRM build site. Shared IIS servers keep their global compression policy unchanged.
- Update Mongoose within version 7 to the compatible patched release selected by the lockfile. The final production dependency audit reports zero known vulnerabilities.

## Measurements

The original main JavaScript bundle was 4,163,496 bytes, or 1,137,433 bytes with gzip. The optimized bundle is 954,444 bytes, or 279,881 bytes with gzip: **75.39% less compressed main JavaScript**. Route chunks remain available when their features are used.

Live browser measurements use separate cold browser contexts at 390 × 844, 4× CPU slowdown, 375,000 bytes/second download throughput and 80 ms latency. These are repeatable simulated mobile conditions on this server, rather than a guarantee for every phone or network. The API checks read records without printing them. Verification sessions expire quickly and are deleted after the run.

Raw reports are stored in `layout-artifacts/performance-before.json` and `layout-artifacts/performance-after.json`. Deployment verification records whether the public files match the staged release.

The measured live LCP (largest contentful paint) changed as follows:

| Page | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Sign-in | 14.380 s | 2.444 s | 83.0% |
| Dashboard | 14.824 s | 5.036 s | 66.0% |
| Tasks | 15.240 s | 5.096 s | 66.6% |
| Properties | 6.352 s | 3.084 s | 51.4% |

The live grouped status response is 105 decoded bytes versus 25,052 bytes for the equivalent legacy response (99.58% smaller). Large definition, status and notification responses now return gzip; small responses remain uncompressed. Initial JavaScript transfer in these cold-browser runs fell by 89.4% for sign-in, 85.6% for the dashboard, 90.9% for tasks and 53.8% for properties. Network/server cache state and machine load influence timings; the release also warms the server's static-file cache.

## Validation and release

- 241 server tests, including enabled MongoDB integration suites, passed with zero skips.
- 38 relevant client tests passed, covering concurrent reads, session handling, imports/exports, counters, notifications, task interactions and financial presentation.
- Actual browser downloads passed for contacts, properties, residences, opportunities and invoices; estate exports included all 205 fixture records.
- Task forms, filters and priority presentation passed in Persian, English and Turkish at desktop/phone widths and in dark mode.
- 77 mobile route checks cover 20 main routes across four screen/language/role configurations, excluding administrator-only pages for the ordinary-user case. Additional checks cover sorting, selection, action menus, column preferences, desktop tables, phone cutouts, installation, keyboard-height forms, worker updates and public-only offline recovery. The compiled final release passed these interaction/PWA checks without injected styles.
- Live HTTPS verification passed for the published HTML, manifest, worker, release assets and authenticated APIs. The live dashboard passed English desktop, Persian phone and Turkish dark-mode phone checks, including all three financial totals, exchange-rate conversion and period/currency filters.

Builds are staged under `layout-artifacts/releases/performance-final-2026-11-26`. The publisher restarts and checks the backend before publishing the client, copies hashed assets before replacing the HTML shell, retains older hashed assets for open tabs, warms static compression, then verifies the public HTTPS release.

The release is published at `https://37.148.206.74`. `NodeCRMBackend` was restarted and verified, the client was published, and 153 public JS/CSS assets were warmed (136 returned gzip during warmup). A second Windows Administrator elevation was cancelled, so the optional global IIS hit-frequency setting was left unchanged. Publication and public verification completed using the existing site policy and the current account's client-directory write access. API compression is active. The final deployment result is in `layout-artifacts/performance-publish-result.json`; the initial warning-related publishing attempt is retained separately. The publisher now handles native dependency warnings without treating them as failed verifier exits.

The pre-change source snapshot is `layout-artifacts/performance-baseline/source.tar`; the original live HTML/manifest/worker/config files are in `layout-artifacts/performance-baseline/live-shell`. Database indexes are additive. A rollback should preserve `.env`, uploads and patched dependencies, restore the relevant prior source/shell files, and restart the CRM service. If the dedicated IIS compression policy was changed, its previous value is recorded in `layout-artifacts/performance-baseline/iis-compression.json`.

Implementation references: [Express compression options](https://expressjs.com/en/resources/middleware/compression/), [IIS static compression and hit-frequency policy](https://learn.microsoft.com/en-us/iis/configuration/system.webserver/httpcompression/), [Mongoose patch advisory](https://github.com/advisories/GHSA-8332-j7wj-wjw4).
