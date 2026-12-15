# ArevChat background scheduling pilot

**Staged, not a released feature.** Android 1.1.3 still uses its existing on-device timer.

A pilot sender prepares the **final encrypted and signed 1.1.3 wire message** while online. PostgreSQL stores the opaque envelope and selected time. A private worker inserts that exact envelope into the existing relay and marks the schedule delivered in the same transaction. The sender does not need to be online at delivery time. A receiver must be able to read the relay; the pilot does not add a push alert for a closed recipient app.

## Files

- `001_queue.sql`: private queue, opt-in table, bounded authenticated RPCs, and transaction-safe worker. No accounts are enrolled by default.
- `002_enable_cron.manual.sql`: recurs once per minute. **Do not run during app setup.** Install only on rollout after review and approved pilot enrollment. The project did not already have Cron at the time of review.
- `client-pilot.js`: opt-in client adapter, not included in 1.1.3. Never present a server-scheduled message as confirmed until enqueue returns `waiting`. Preserve the same opaque ticket across retries, including when a response is lost. For cancellation, only say it succeeded when the server returns `cancelled`; `delivered` means too late. Do not retry on the legacy local timer once the server could have accepted a job.
- `test.cjs` and `wire-fixture.cjs`: local PGlite and exact 1.1.3 encryption/signature fixtures. Run from the repository with Node 24 and `@electric-sql/pglite@0.3.15` installed. Optional `AREV_HTML` points to the exact 1.1.3 HTML when testing outside the branch; `AREV_PGLITE_MODULE` overrides module lookup.

## Verified locally

Due time applies with the sender context gone. A separate 1.1.3 receiver decrypts and verifies both ordinary and additionally protected text. Repeated workers do not publish duplicates; rollback undoes both the relay insertion and state change. Cancelling before the worker takes the row prevents delivery; cancelling after commit returns `delivered`. No sending when the username changes account or the sender's login session is revoked. Neither anonymous clients nor ordinary authenticated clients can run the worker or inspect the private table.

## Before production

- Confirm intended pilot accounts and a rollout with the existing Supabase project. Use two test accounts for the first real device test. The pilot supports text and the default relay only. Server status is authoritative; integrate the upcoming UI without rewriting queued IDs or timestamps. Do not schedule legacy local drafts automatically, and keep protected chat key rotation behavior visible before scheduling.
- Add a separately authorized internal notification path after committed publication if closed-recipient alerts are required. The current mobile push endpoint requires fresh signatures; do not make those signatures reusable later. Add encrypted attachment staging in authorized storage and cleanup in a separate verified step.
- Add a bounded job-retention policy and monitoring before public use. Confirm size/rate limits under pilot load. Keep the existing relay, notifications, calls, and automatic admin exports unchanged. Disabling Cron pauses the worker without deleting pending items.
