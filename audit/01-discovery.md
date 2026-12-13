# MODULE 1: DISCOVERY & BASELINE

Follow the PARENT PROMPT rules (including the plain-language report at the end).

1. Inventory everything: pages/routes, components, hooks, utilities, API routes, server actions, middleware, DB tables/views/functions/triggers/policies, background jobs/crons, integrations, env vars, user flows per role, and third-party scripts. Save to /audit/MAP.md.
2. Build a test matrix (feature x unit / integration / E2E / responsive / cross-browser / a11y / security) in /audit/MATRIX.md.
3. Record BASELINE metrics before changing anything: type-check, lint and build results; test count and coverage; npm audit summary; bundle size per route; Lighthouse (mobile + desktop) on each page type; the 10 slowest queries; build time. Save to /audit/BASELINE.md.
4. Flag immediately: hardcoded secrets, committed .env files, missing lockfile, failing build, missing README or .env.example.
5. Propose the order in which the remaining modules should be run for this specific project, and mark any module that is N/A.
6. In the plain report, describe the app's current health in everyday words (what exists, what is broken, what is risky) so I understand the starting point.
