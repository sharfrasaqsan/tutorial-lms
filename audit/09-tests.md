# MODULE 9: UNIT & INTEGRATION TESTS

Follow the PARENT PROMPT rules (including the plain-language report at the end).

## TOOLING
- Use the stack's standard tools (e.g. Vitest/Jest + Testing Library + user-event; MSW for API mocks; real TEST database for integration). Add scripts: test:unit, test:integration, test:coverage. Add .env.test.example.

## UNIT
- Every utility, formatter, validator, calculation and custom hook; every UI component (variants, loading/empty/error states, interactions, accessible roles, no React warnings).
- Edge cases: null/undefined/empty, invalid types, boundaries, large and negative values, rounding, timezone and locale.
- Coverage thresholds: 90%+ on business logic, 80%+ overall. CI fails below them.

## INTEGRATION (real test DB, migrations applied automatically, reset per run)
- Every API route, server action and DB function: success, validation failure, unauthenticated, wrong role, not found, conflict and rate-limited cases. Verify status codes, response shape and DB side effects.
- Full CRUD round trips per entity, cross-module data-sync assertions, transaction rollback, idempotency, concurrency (double submit, simultaneous updates).
- Permission/RLS matrix: every role x every protected resource.
- Migration tests (empty to latest; previous version with data to latest).
- Optional: mutation testing (e.g. Stryker) on money/calculation code to prove the tests catch bugs.
- In the plain report, say how many automated checks exist now, which important areas they protect, and which areas are still unprotected, in everyday words.
