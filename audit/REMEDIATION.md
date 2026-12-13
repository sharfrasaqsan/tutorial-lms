# Remediation & Upgrade Tracker (`/audit/REMEDIATION.md`)

**Date**: 2026-12-13  
**Branch**: `audit/remediation-upgrade`

## Step 1 & 2: Collected Open Items & Recent Changes
Prior `/audit` tracking files (`STATUS.md`, `FINDINGS.md`, `PLAIN/*.md`, `CLEANUP_PLAN.md`) did not exist yet, so Module 1 (`MAP.md`, `BASELINE.md`) was built first and all open items from `CHECKLIST.md` + `npm audit` + recent commits (`b95a5ea..426c8a5`) were collected.

## Step 3: Triage Table

| ID | Item | Severity | Triage Decision | Action / Evidence |
| --- | --- | --- | --- | --- |
| REM-01 | `xlsx` high-severity advisories (Prototype Pollution + ReDoS, no npm fix) | High | NEEDS DECISION | Admin-only & lazy-loaded (`BulkQuestionUploadCard.tsx`); replacing `xlsx` with `exceljs` requires package decision. |
| REM-02 | In-memory login rate limiter (`src/lib/auth/rate-limit.ts`) | High | NEEDS DECISION | Needs Postgres `login_attempts` table or Upstash Redis (DB schema / package change). |
| REM-03 | Audit log for marks / reopen / status changes | Medium | NEEDS DECISION | Needs new `audit_logs` table migration. |
| REM-04 | Pagination on admin & student lists | Medium | NEEDS DECISION | Touches multiple queries/components; low risk for single-college scale today, needed as data grows. |
| REM-05 | `SPEC.md`, custom `icon.svg`, `.github/workflows/ci.yml` | Low | ALREADY FIXED | Verified in `426c8a5`; `ci.yml` present, `favicon.ico` removed. |
| REM-06 | `global-error.tsx`, root `not-found.tsx`, `noindex`, `themeColor`, CSP/HSTS | Medium | ALREADY FIXED | Verified in `426c8a5` (`next.config.ts`, `src/app/layout.tsx`). |
| REM-07 | Modal focus traps, toast feedback, `?next=` redirect, `/admin` live stats, `noUncheckedIndexedAccess`, `no-floating-promises` | Medium | ALREADY FIXED | Verified in `426c8a5`; `tsc` + `lint` + `build` pass. |
| REM-08 | `tailwindcss` & `@tailwindcss/turbopack` `4.3.3 -> 4.3.5` | Low | SAFE PATCH UPGRADE | Patch upgrade only (`npm audit` unaffected; optional). |
| REM-09 | `typescript` `5.9.3 -> 7.0.2`, `@types/node` `20 -> 26` | Low | MAJOR — DO NOT APPLY | Major version bumps; held without approval. |
| REM-10 | Automated Vitest / Playwright suites & Sentry | Medium | NEEDS DECISION | Requires adding dev/runtime packages. |
| REM-11 | Live Supabase migrations `01`–`06`, Auth settings, Vercel env vars, real-device & Lighthouse checks | High | ONLY USER CAN DO | Requires Supabase/Vercel dashboard & real device access. |
| REM-12 | Firebase, public SEO, transactional email, e-commerce/payments | — | NO LONGER RELEVANT / N/A | Not used in this single-college Supabase app. |
