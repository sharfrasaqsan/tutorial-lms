# Baseline Metrics (`/audit/BASELINE.md`)

**Recorded**: 2026-12-13 (branch `audit/remediation-upgrade`, commit `426c8a5`)

- **Type-check (`npx tsc --noEmit`)**: PASS (exit 0)
- **ESLint (`npm run lint`)**: PASS (exit 0, 0 errors, 0 warnings; includes `@typescript-eslint/no-floating-promises`)
- **Production build (`npm run build`)**: PASS (exit 0, 22/22 routes compiled; combined `tsc + lint + build` duration: `15.6s`)
- **Automated unit/E2E tests**: None configured (`vitest` / `playwright` not installed)
- **SQL security suite**: `supabase/tests/rls_and_rpc_security_tests.sql` exists (requires live Supabase SQL Editor execution)
- **`npm audit`**: 1 high vulnerability (`xlsx *` — Prototype Pollution `GHSA-4r6h-8v6p-xvw6`, ReDoS `GHSA-5pgg-2g8v-p4x9`; no fix available on npm)
- **Outdated packages (`npm outdated`)**:
  - Patch: `tailwindcss` `4.3.3 -> 4.3.5`, `@tailwindcss/turbopack` `4.3.3 -> 4.3.5`
  - Major (held): `@types/node` `20 -> 26`, `typescript` `5.9.3 -> 7.0.2`
- **Hardcoded secrets / committed `.env`**: None (`.env.local` gitignored; `.next/static` verified clean of `SUPABASE_SERVICE_ROLE_KEY` / `sb_secret_`)
