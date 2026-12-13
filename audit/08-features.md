# MODULE 8: FEATURE & FLOW VERIFICATION

Follow the PARENT PROMPT rules (including the plain-language report at the end).

- For every role, list every feature and user flow, then verify each works end to end with REAL database data: CRUD, search, filters, sorting, pagination, uploads/downloads, exports (CSV/PDF), print views, notifications, emails/SMS, scheduled jobs, webhooks, payments (test mode only) and language switching.
- Detect and fix: console errors, unhandled rejections, broken internal/external links, missing images, dead buttons, unused routes, unreachable pages, and inconsistent labels.
- Email: templates render correctly in major clients, SPF/DKIM/DMARC pass, unsubscribe link where required, bounce handling.
- PWA/offline (only if applicable): manifest, icons, installability, service worker rules, offline page, update flow.
- API contract (only if the app exposes an API): OpenAPI/typed contract, versioning, consistent pagination/filter conventions, contract tests.
- Record each flow's result in /audit/MATRIX.md.
- In the plain report, list features in plain words per role (e.g. "Teacher can mark attendance: works / broken / fixed").
