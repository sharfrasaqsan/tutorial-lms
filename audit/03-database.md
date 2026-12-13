# MODULE 3: DATABASE OPTIMIZATION & BACKUP

Follow the PARENT PROMPT rules (including the plain-language report at the end).

- Run EXPLAIN (ANALYZE) on every significant query. Fix sequential scans on large tables, N+1 queries, SELECT *, unbounded queries and repeated queries per request.
- Add the right indexes (foreign keys, filters, sorts, composite, partial). Remove unused or duplicate indexes. Show before/after timings for each change.
- Pagination on every list (keyset/cursor for large tables) with server-enforced limits.
- Connection pooling configured and serverless-safe; query and statement timeouts set.
- Row-level security policy performance: index columns used in policies, avoid per-row function calls.
- Multi-step writes use transactions with rollback; retried operations are idempotent; concurrent edits use locking or optimistic concurrency.
- Migrations are versioned and reproducible. Test a migration from an empty DB to latest, and an upgrade from the previous version with data.
- Backups enabled with point-in-time recovery. PERFORM and document a restore drill into a scratch DB. Define RTO (how long we can be down) and RPO (how much data we can afford to lose) and confirm the backups meet them. Keep an off-platform export.
- Data growth test: load realistic volume (100k+ rows in the largest tables, in the test DB) and record query timings and page load times.
- In the plain report, explain speed results as "this page took X seconds before and Y seconds after", and explain backups as "if the database were lost today, we could recover everything up to X minutes ago".
