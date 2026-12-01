Business records can share names, including normal forms, inline owner creation, editing, conversion and batch imports. Name-only lead rows can repeat within one batch. Phone numbers, email addresses, tax numbers, invoice numbers, file content, authentication usernames and internal workflow/idempotency keys retain their existing duplicate checks. This scope follows the owner's explicit clarification: remove name restrictions only.

Startup removes only the allowlisted historical name indexes for properties, residences and districts in `server/services/businessRecordIndexes.js`. Person indexes remain in place to protect phone/email uniqueness. New duplicate keys omit names; old name tokens cannot collide with any new keys. No records are rewritten or deleted. The original database was backed up and restored into an isolated database before applying this migration. The legacy `_duplicateKeys` field remains private.

The staff directory is shared by user-management, user options, relation options and task assignment. Deleted accounts are excluded; older accounts without a `deleted` flag are included. Relation selectors no longer truncate users at 25. Directory responses contain only public account labels, IDs and roles. Existing route permissions remain enforced.

List filters live in module-specific Redux state, which is cleared at sign-out. Client-side lists derive matches from fresh records rather than saving a snapshot of rows. Server-side lists retain their query, filters and sorting after mutations and navigation. Phone fields expose native `tel:` and `sms:` links, normalize Persian/Arabic digits and provide 44px mobile controls.

Database backups use the official MongoDB Database Tools 100.20.1 Windows archive from [MongoDB downloads](https://fastdl.mongodb.org/tools/db/mongodb-database-tools-windows-x86_64-100.20.1.zip), verified against SHA-256 `5a1a8aa2c87ca0685ffdcad403601b110d495d44afe579473b8f75ec46621c80` from the [official release manifest](https://downloads.mongodb.org/tools/db/release.json).

Run from the repository root:

```powershell
node server/scripts/backup-database.js --tools-bin server/.cache/mongodb-tools/mongodb-database-tools-windows-x86_64-100.20.1/bin --enable-weekly
```

Subsequent manual backups: `npm --prefix server run backup:database`.

The backend runs weekly backups on Sunday at 03:00 in the server's local timezone (currently Pacific Standard Time). Configuration and last/next-run state are in `server/.cache/database-backup.json` and `database-backup-state.json`. A missed run is caught after backend startup. Failures retry hourly without replacing the last successful backup. The backend must be running; a service restart activates newly enabled scheduling.

Deployment on 2026-11-26: verified backups contain 31 collections and 917 documents. The latest archive before deployment is `layout-artifacts/database-backups/2026-11-26T23-29-58-899Z-8bc3c3cf/database.archive.gz`, SHA-256 `a3379834aae39bc226215577de4762af2a74aebc0a755da315529a18816bf8da`. After the owner restarted `NodeCRMBackend`, the scheduler started at `2026-11-26T23:56:42.874Z`. The next scheduled run is `2026-11-29T11:00:00.000Z` (Sunday 03:00 Pacific Standard Time). The backend deployment verifier confirmed matching user directories, migrated name indexes, preserved phone/email indexes and backup checksum.

The client release in `layout-artifacts/releases/records-backups-2026-11-26` was published with the PWA worker version `12f195ac514f6660`. Public HTTPS verification confirmed all release assets and exact hashes for the HTML shell, manifest and service worker, together with the backend and backup checks. IIS static caches were warmed for 153 assets, with 136 gzip responses.

Validation: 246 backend tests passed with no skips; 44 focused client tests passed, followed by 27 passing regression tests covering the final text/custom-field filters, remount behavior, lead phone fallback and saved task filters. The mobile fixture audit passed 77 route cases across Persian, English and Turkish; six focused contact/lead/partner scenarios passed at 320px and 390px. A browser relaunch for the final rebuild timed out inside the restricted environment before opening a page. The final rebuild's source maps were checked to contain the last fixes, and public release verification passed. Reports are in `layout-artifacts/records-backups-*.log`.

Backups are kept outside IIS's public files in `layout-artifacts/database-backups`, with Windows ACLs allowing the project owner, LocalSystem and administrators. Each verified directory contains a gzip MongoDB archive and a manifest with SHA-256, counts, per-collection content digests, options and indexes. Credentials are passed to tools in a temporary private configuration file and removed after each job. No credentials or document contents are written to application logs. Concurrent backup jobs are excluded by a PID lock.

Every backup is restored into a prechecked, randomly named `crm_backup_verify_<24 hex digits>` database. All document digests, BSON types, collection options and indexes must match before the archive loses its `.partial` suffix and receives a verified manifest. Only that temporary database is removed afterward. Production data is untouched. The source inventory must be unchanged across the dump; a changing database fails verification and retries. This is a verified logical backup of the configured CRM database, not an oplog snapshot, server-wide account backup or upload-directory backup. Existing successful backups are retained.

Before a production restore, compare the archive SHA-256 with its manifest and restore into a separate database first. The implementation follows [mongodump archive options](https://www.mongodb.com/docs/database-tools/mongodump/) and [mongorestore namespace remapping](https://www.mongodb.com/docs/database-tools/mongorestore/). Never target the live database for a verification restore.
