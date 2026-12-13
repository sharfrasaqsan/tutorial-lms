# Production-Readiness Audit Prompts

A reusable prompt set for auditing, fixing and signing off ANY web project before launch.

## Files

| File | Purpose |
|---|---|
| 00-parent.md | Paste/reference FIRST, once per session. Fill in the context block. |
| 01-discovery.md | Discovery & Baseline |
| 02-data.md | DB-only data, integrity, sync, business logic |
| 03-database.md | Database optimization & backup |
| 04-errors.md | Error handling & resilience |
| 05-auth-mfa.md | Authentication, MFA & sessions |
| 06-security.md | Authorization & security |
| 07-caching.md | Caching |
| 08-features.md | Feature & flow verification |
| 09-tests.md | Unit & integration tests |
| 10-e2e-browsers.md | E2E & cross-browser |
| 11-responsive-a11y.md | Responsive design & accessibility |
| 12-seo-aeo-geo.md | SEO, AEO & GEO |
| 13-performance.md | Performance & load testing |
| 14-operations.md | Observability, deployment & operations |
| 15-legal-launch.md | Legal, localization, docs, UAT & launch |
| 16-cleanup-final-gate.md | Production cleanup + final zero-error gate (run LAST) |

## How to use

1. Fill in the PROJECT CONTEXT block in `00-parent.md` (or let the agent auto-detect).
2. Start a session and say: `Read audit-prompts/00-parent.md and follow it.`
3. Then, one at a time and in order: `Run audit-prompts/01-discovery.md` ... up to 16.
4. New session? Say: `Read audit-prompts/00-parent.md, read /audit/STATUS.md, then run the next module: audit-prompts/XX-name.md`
5. Say "explain that again" if any report is too technical.

## Tool tips

- Claude Code: copy files into `.claude/commands/` to run them as slash commands (e.g. /audit-01). Do NOT put the parent prompt in CLAUDE.md (it loads every session).
- Cursor: attach with `@file`. Copilot Chat: attach with `#file`.
- Active security and load tests: STAGING or LOCAL only, never production.
- Keep this folder out of client repos (add to .gitignore) unless you want clients to see it.
- Review diffs before merging, especially deletions in Module 16 and anything touching the database.
- Things only you can do: real-device checks, DNS, account security settings, legal review. The reports list them.
