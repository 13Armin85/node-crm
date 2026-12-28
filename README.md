# Real Estate CRM

A MERN CRM for multilingual real-estate operations. The application supports English, Persian (RTL), and Turkish, dynamic admin-managed forms, partner customers, residences, properties, leads, activities, documents, quotes, and invoices.

## Requirements

- Node.js 18 or newer
- npm
- MongoDB 6 or newer

## Setup

Install the two applications:

```powershell
cd server
npm install
Copy-Item .env.example .env

cd ..\client
npm install
```

Edit `server/.env` before first startup. `JWT_SECRET` is required in production. Set `CORS_ORIGINS` to a comma-separated list of allowed client origins. If the database has no administrator, set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`; these values are only used to create the first administrator.

The access hierarchy is `developer > admin > user`. Developers inherit every administrator permission. Only developers can register accounts or assign the `developer` role. Administrators can manage ordinary users and administrator roles, but cannot edit, demote, or delete developer accounts. Accounts cannot change their own role or delete themselves.

To provision the programmer's account, set `INITIAL_DEVELOPER_EMAIL` and `INITIAL_DEVELOPER_PASSWORD` (at least 8 characters) in `server/.env`. Startup provisions this account only if no active developer exists. For an existing installation, run this command from `server`:

```powershell
npm run provision:developer
```

This server-only command creates the configured account, or promotes the account with the same email and resets its password to the configured value. Existing administrators are not promoted automatically. Remove the initial developer credentials from `.env` after provisioning. Sign in with this developer account to register further users through the Users page.

Start the API and client in separate terminals:

```powershell
cd server
npm start
```

```powershell
cd client
npm start
```

The API listens on `http://localhost:5001` unless `PORT` is changed. Create React App serves the client on its usual development port.

## In-app notifications

The header bell is available to every signed-in user. Task assignment/reassignment, changes, status updates and deletion notify the relevant assignee and creator. CRM record creation, editing, assignment, status changes and deletion, document uploads/links, email template changes, property sales, account creation and profile/role updates also generate personal notifications. Notifications are scoped to the recipient, include a link to the relevant record, and remain available after signing out.

The inbox refreshes every five seconds while the tab is visible, on focus and after a successful local operation. Users can load older notifications, mark individual items as read or mark all current items as read. Delivery failures are logged without undoing a saved operation. In-app notifications use MongoDB and work without SMTP configuration.

## Email notifications

The server sends an account-created email when a user is registered, and a task-assignment email when a task is assigned or reassigned. Configure SMTP in `server/.env` with `EMAIL_SENDER`, `EMAIL_SENDER_PASSWORD`, `EMAIL_HOST`, `EMAIL_PORT`, and `EMAIL_SECURE`; optionally set `EMAIL_FROM` to customize the displayed sender. The message is sent to the recipient user's email address (`username`). Notifications are logged and do not undo a successful account or task save if SMTP delivery fails.

For a local development database, create/reset the two local login accounts with:

```powershell
cd server
npm run seed:local-users
```

This command is disabled when `NODE_ENV=production`. Its defaults are `admin@gmail.com` / `admin123` and `user@gmail.com` / `user123`; override them with `LOCAL_ADMIN_EMAIL`, `LOCAL_ADMIN_PASSWORD`, `LOCAL_USER_EMAIL`, and `LOCAL_USER_PASSWORD` environment variables.

To populate the CRM modules with demo records, first make sure an active administrator already exists, then run:

```powershell
cd server
npm run seed:demo
```

This development-only command creates 30 demo records per supported data module and does not create or modify users. It upserts records with stable demo IDs, so rerunning it refreshes those demo records.

## Publishing a complete release

Build and validate the client in a staging directory under `layout-artifacts/releases`, then run this command from an elevated PowerShell at the repository root:

```powershell
./scripts/publish-crm.ps1 -ReleaseDirectory 'C:\sites\node-crm\layout-artifacts\releases\YOUR_RELEASE'
node scripts/check-published-dashboard.cjs
```

The publisher validates the staged assets, restarts `NodeCRMBackend`, verifies the new API routes before publishing the client, retains existing hashed assets for open tabs, and verifies the public HTTPS response and every release asset. The browser check reads the deployed dashboard in English, Persian and Turkish at desktop and mobile widths with the live exchange rate. Both verification scripts use an existing administrator for read-only checks without changing CRM records or printing credentials.

For backend-only updates, run `./scripts/restart-crm-backend.ps1` in an administrator PowerShell. It restarts only `NodeCRMBackend` and compares the financial API served directly and through IIS against the current source, preventing an old process from silently reporting zero sales. Run `node scripts/check-dashboard-sales.cjs` to perform the same verification without restarting the service.

The financial dashboard refreshes its authorized API data every thirty minutes while visible and online, immediately after successful CRM writes, across browser tabs, and on returning to the page. Background refreshes retain the last successful figures with a warning if the connection fails. Currency displays share a rate refresh every five minutes.

Once this release has been activated, the financial routes detect source changes to `server/services/dashboardFinance.js` and `server/services/commissionSummary.js` and load those reports without restarting the backend. Invalid or incomplete edits retain the last working pair and log a warning. Only these two report modules reload; changes to routes, models, permissions or other application code follow the normal release process. An older process still needs a one-time administrator restart to install this loader; frontend polling cannot replace code already loaded by that process. Verify report-only updates with `node scripts/check-dashboard-sales.cjs`.

The last verified TCMB exchange rate is retained in `server/.cache/exchange-rate.json` across service restarts. Keep this cache with the deployment; during an upstream outage the API serves that verified rate with its source date and `stale: true` while retrying in the background.

## Estate data migration

Documents use one file across linked opportunities, leads, contacts, properties, activities and billing records. Existing form attachments can be registered in the document center without copying their bytes. Run `npm run migrate:documents` from `server` once when upgrading; the command is idempotent. Subsequent attachment uploads and changes synchronize automatically.

The estate migration is additive and idempotent. It copies legacy Accounts into Partner Customers, maps recognizable legacy property values, creates form definitions, and updates role permissions. It never drops the legacy Accounts or Payments collections.

Always preview first:

```powershell
cd server
npm run migrate:estate
```

Review every reported unknown property type. Correct those source records or extend the explicit mapping in `server/scripts/migrate-estate.js`, run preview again, then apply:

```powershell
npm run migrate:estate -- --apply
```

Running `--apply` again is safe: migrated customers use `legacyAccountId`, definitions are upserted, and populated property fields are not overwritten.

## Dynamic forms

Contact, lead and opportunity notes share the history of their explicitly linked customer, including converted lead sources. New notes remain live across these views; old contact-to-opportunity note copies are deduplicated before pagination. Customer request type (`listedFor`) propagates across the same links. Archived leads show this history read-only. Properties support a **Suitable For** search filter; an existing suitability field from Form Builder is reused with its stored option codes.

Lead transfer supports contacts only, opportunities only, or both. Each destination retains a complete source snapshot and field metadata, including custom choices and file attachments; activity and document links follow the selected destinations. The source is archived only after transfer verification. Property bedroom values accept free text with optional suggestions. Layouts such as `0+1`, `1+0`, `1+2`, and `2+1` retain their entered order through saving and filtering.

To preview an operational data reset, run `npm run reset:data` from `server`. To apply it, stop the backend service, then run `npm run reset:data -- --apply --database Prolink` (replace `Prolink` with the configured database name), and restart the service. The script first writes and verifies a BSON-safe database backup and copies uploads to `layout-artifacts/data-backups`. It preserves accounts, access settings, form definitions, validation rules, dropdown catalogs, branding and profile avatars, while clearing operational collections and uploads. It also installs the shared request type field and completes the existing property suitability choices. Each backup includes the inventory, checksums and reset report. Backups contain private application data and must remain outside the public web root.

Administrators and developers can use **Form Builder** to manage fields and translated metadata for each main module. Changes, including deleting fields and options, are persisted only by clicking **Save**. Switching modules does not save; unsaved drafts remain available while the builder page stays open. Removing a form field preserves existing CRM records and their stored values. Supported field types include text, textarea, number, currency, select, multiselect, checkbox, radio, date, datetime, email, phone, file, and URL.

Property category, subtype, transaction type, currency, residence, and buyer relations use stable stored codes. Labels and option text are translated independently in English, Persian, and Turkish.

## Validation

```powershell
cd server
npm run check
npm run check:dependencies
npm test
# All MongoDB integration suites, using isolated temporary test databases:
npm run test:integration

cd ..\client
npm run lint
npm run build
```

Only administrators and developers can assign or reassign tasks to other users. Ordinary users create tasks for themselves and can update their assigned tasks without changing the assignee. Both task and generic form mutation routes enforce this rule using the account role stored in MongoDB.

The notification lifecycle test uses a dedicated temporary local MongoDB database, verifies recipient isolation through HTTP, and cleans up only that database:

```powershell
cd server
$env:NOTIFICATION_INTEGRATION='1'
node --test tests/notifications.integration.test.js
Remove-Item Env:NOTIFICATION_INTEGRATION
```

Mongo-backed estate integration tests use a uniquely named temporary database and are opt-in:

```powershell
cd server
$env:ESTATE_INTEGRATION='1'
npm test
Remove-Item Env:ESTATE_INTEGRATION
```

## Security and storage

Backend hardening, operational limits, performance measurements and deployment checks are documented in [Backend security and performance](docs/backend-hardening.md).

All estate endpoints require JWT authentication and enforce module/action permissions. Ordinary users can view all shared CRM records, documents, reports and account profiles. Tasks remain private to their assigned user, including across dashboard, calendar and generic form reads. Administrative mutations and task delegation remain restricted; existing record mutation ownership checks are preserved. Upload metadata is stored in MongoDB while files are written below `server/uploads`, which is excluded from version control. Use persistent protected storage for that directory in production.

## License

MIT
