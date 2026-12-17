# Testing Guide

Automated suites cover unit logic, database RLS/RPC security, and end-to-end flows. Keep the manual checklist at the bottom for real-device, Lighthouse, and physical slip printing checks that cannot be automated.

---

## Automated Test Suites

### 1. Typecheck, Lint & Security Audit

```bash
npm run typecheck
npm run lint
npm audit --omit=dev --audit-level=high
```

### 2. Unit Tests (Vitest)

Covers `getExamStatusInfo` / `getExamLockState`, `buildShuffledOptions`, `colomboDateTimeLocalToUtcIso` / `formatDateOnly`, `generateReadablePassword`, `resolveLoginEmail` / `resolveSafeNextPath`, `bulk-validation` / `bulk-parser`, `csv` formula neutralization, `redact` helpers, and `useAutosaveQueue` retry/backoff/storage helpers.

```bash
npm test
npm run test:ci   # runs Vitest with v8 coverage for src/lib
```

### 3. Database Security & Migration Tests (Local Supabase)

Runs [supabase/tests/rls_and_rpc_security_tests.sql](file:///d:/Next Projects/tutorial-lms/supabase/tests/rls_and_rpc_security_tests.sql) inside a rolled-back transaction against a local Supabase Postgres instance:

```bash
npx supabase start
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_and_rpc_security_tests.sql
npx supabase db reset
```

### 4. End-to-End Tests (Playwright + Local Supabase)

Covers owner setup (class, students, 3-question exam, publish), student login & password change, offline exam submit & reconnect, admin marks verification, cross-student isolation, `/admin` access block for students, and direct PostgREST `question_keys` access check.

> **Never run E2E tests against production.** `e2e/seed-local.mjs` refuses non-localhost Supabase URLs.

```bash
npx supabase start
# Export local API_URL, ANON_KEY, SERVICE_ROLE_KEY into NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm run build
node e2e/seed-local.mjs
npm run test:e2e
```

---

## Manual Checks (Cannot Be Automated)

- [ ] **Real-device mobile & tablet audit** (`360px`, `390px`, `768px`, `1024px`, `1440px`): verify no horizontal scrolling, `>= 44px` touch targets (`>= 60px` exam options), bottom tab bar / top bar / `248px` sidebar, and mobile fullscreen/blur behavior on actual iOS Safari & Android Chrome.
- [ ] **Printing student login slips**: On `/admin/students`, create a student or reset a password and test **Print slip** on a real printer / print preview to confirm clean formatting.
- [ ] **Lighthouse audit**: Run Chrome DevTools Lighthouse on `/login`, `/home`, `/exams`, and `/admin` against a production build (`npm run build && npm run start`) and verify Performance, Accessibility, and Best Practices scores.
- [ ] **Live deployment `/api/health` check**: After deploying, verify `GET https://<your-domain>/api/health` returns `200 OK` with matching `schemaVersion` and `finalizerStatus: "ok"`.
