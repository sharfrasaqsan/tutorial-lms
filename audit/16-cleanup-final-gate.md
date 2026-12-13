# MODULE 16: FINAL CLEANUP & ZERO-ERROR GATE (run LAST)

Follow the PARENT PROMPT rules (including the plain-language report at the end). Do not fix new feature areas here. Send any failure back to its module for a fix, then re-run this gate.

# PART 1: PRODUCTION CLEANUP (do this FIRST)

## Safety rules for the cleanup
- Work on a separate branch. Make the cleanup its own commits (one per category) so any single step can be reverted.
- List everything you plan to delete in /audit/CLEANUP_PLAN.md BEFORE deleting. Delete only what is clearly unused (proven by search: no imports, no references, no route links). If you are not sure, do NOT delete. Put it under "Needs your decision" instead.
- After each category: run type-check, lint, build and the test suite. If anything breaks, revert that step.
- Never delete: real automated tests, test configs and CI workflows (keep them in the repo, but make sure they are excluded from the production build and deploy output), migrations, .env.example, README, runbook, legal pages, the `audit-prompts` folder, the `/audit` folder, and the production analytics/monitoring the owner wants live (e.g. GA4, Search Console tags, Sentry).
- Be careful with "unused code" tools: they can wrongly flag dynamic imports and framework-specific files (route files, middleware, config). Prove non-use by searching references before deleting.

## A. REMOVE FROM THE PRODUCTION CODE AND BUILD
1. Temporary and junk files: *.bak, *.old, *.tmp, *.orig, copies of files ("Copy of...", "-final-v2"), scratch notes, unused sample or dummy images/PDFs/fonts, stray logs, OS files (.DS_Store, Thumbs.db), unused exports and zip files.
2. Debug and dev-only code: console.log/debug/trace calls, debugger statements, commented-out code blocks, leftover TODO/FIXME/HACK notes (fix them, or list them for me), test pages and test API routes (e.g. /test, /debug, /dev, /api/seed, /api/test), dev-only admin shortcuts, hardcoded test users or bypass flags, "skip auth" switches.
3. Seed, mock and fixture data used by the app: mock data files, faker usage, demo content, placeholder text and images. Seed scripts may stay only if they are dev-only, clearly named, and excluded from the production build.
4. Unused code: unused components, hooks, utilities, styles, routes, assets, types, API routes, DB functions and feature flags (find with tools such as knip, ts-prune, depcheck, unused-CSS checks, and by searching references).
5. Unused dependencies: remove packages that nothing imports. Move test-only packages to devDependencies. Re-run the dependency audit afterwards.
6. Analytics and tracking used only for testing or auditing: test or debug analytics IDs, debug mode flags, duplicate or abandoned tracking scripts, console-only analytics, load-test and audit helper scripts or endpoints, test event triggers, and any test tools that ship to the browser. KEEP the real production analytics the owner wants, but confirm there is exactly one active setup per tool, using production IDs only, loading after cookie consent.
7. Test-only code inside the app: test IDs and mocks that ship to users, "if (process.env.TEST)" branches in app code, test-only environment variables, and tests/fixtures/audit folders included in the production bundle or deploy output. Add proper exclusions (build config, .vercelignore or equivalent, .dockerignore, .npmignore).
8. Config clutter: unused env vars (remove from code, .env.example and the host settings list), duplicate or outdated config files, unused CI jobs, unused scripts in package.json, unused feature flags.
9. Repo hygiene: confirm .gitignore covers build output, env files, logs, coverage and reports, audit output and local tools. Ensure no large unneeded files are tracked. Ensure the production source maps are not public.
10. The /audit and audit-prompts folders: do not ship them. Keep them out of the deployed app (ignore in build and deploy) and keep them only for handover. Tell me where they live.

## B. CLEAN THE DATA ENVIRONMENT (ask me before running anything on production)
- Find test accounts, test records, dummy uploads, sample content and test files in the PRODUCTION database and storage. Produce a list and a safe cleanup plan with a backup taken first. Do NOT delete real user data. Only run the cleanup after I approve the list.
- Confirm production uses only production keys, URLs and IDs: no test or sandbox keys, no localhost, no staging URLs in the built output.
- Search the BUILT output for leftovers: test URLs, "localhost", "staging", "example.com", "lorem", dev tokens, debug flags, source map references.

## C. PROVE THE CLEANUP WAS SAFE
- Before/after comparison with numbers: number of files, bundle size per route, dependency count, build time, Lighthouse scores, lines removed.
- Full type-check, lint, build and test suite all still pass after cleanup.

# PART 2: FINAL ZERO-ERROR GATE (run on the cleaned code)

Run and record actual results (commands and outputs, no screenshots) for:
1. Type-check 0 errors, lint 0 errors/warnings, production build success.
2. Full test suite (unit + integration + E2E + responsive + cross-browser + a11y + security) run 3 times consecutively: 100% passing, 0 skipped, 0 flaky.
3. Coverage thresholds met. Zero console errors and zero unexpected failed requests in E2E.
4. No seed, mock, placeholder or test data in the app; all data from the DB (re-run the Module 2 proof tests).
5. Lighthouse 90+ on key pages; Core Web Vitals and load-test targets met.
6. Zero critical/high security findings; MFA per policy; RLS verified; no leaked secrets; dependency audit clean for high/critical.
7. Restore drill meets RTO/RPO; monitoring and alerts verified; rollback tested.
8. SEO/AEO/GEO checks pass; schema validates.
9. Docs, runbook, legal pages and .env.example complete.
10. Cleanup verified: no debug code, test routes, test analytics, temp files or test-only dependencies in the production build.

# DELIVERABLES

A) /audit/FINAL_REPORT_TECH.md: full technical checklist, cleanup log, findings table and metrics (for developers).

B) /audit/FINAL_REPORT_PLAIN.md, written for a non-specialist, in this order:
   1. LAUNCH VERDICT: 🟢 GO / 🟡 GO WITH CONDITIONS / 🔴 NO-GO, with a 3-sentence honest explanation.
   2. REPORT CARD: one row per area (Data, Database, Errors, Login & MFA, Security, Speed/Caching, Features, Testing, Mobile & Browsers, Accessibility, Google/AI visibility, Operations, Legal, Code Cleanliness) with 🟢/🟡/🔴 and ONE plain sentence each.
   3. WHAT WAS CLEANED UP, in plain words: what kinds of leftover files and code were removed, what was kept on purpose and why (for example "the automated tests stay so future changes can be checked, but they no longer ship to visitors"), and what I need to decide (items you were unsure about).
   4. TOP 5 RISKS in plain words, with what could go wrong in real life if ignored, and how likely it is.
   5. WHAT WAS FIXED during this audit (most important ones, in plain words, grouped by theme).
   6. DECISIONS STILL OPEN, with my recommendation for each.
   7. YOUR TO-DO LIST: numbered manual steps before launch, then after launch (day 1, day 7, day 30), written so a non-developer can follow.
   8. A SHORT GLOSSARY of any technical term used in the report.
   9. WHAT I WOULD DO NEXT if this were my own project, in priority order.

Show me section B in the chat when finished.
