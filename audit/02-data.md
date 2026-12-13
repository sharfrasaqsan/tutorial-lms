# MODULE 2: DATA (DB-only, integrity, sync, business logic)

Follow the PARENT PROMPT rules (including the plain-language report at the end).

## A. DB-ONLY DATA (no local seed or mock data)
- Search the entire codebase for hardcoded arrays, JSON data files, faker/mock data, placeholder text (lorem ipsum, John Doe, test@test.com, TODO, dummy images, fake phone numbers) and static fallbacks standing in for real data, including footers, contact info, menus, settings, dropdown options, stats and testimonials.
- Everything shown to users must come from the database through the data layer.
- Seed scripts must be dev-only, excluded from the production build, and not required for the app to function.
- Prove it with a test: change a DB row and assert the page or API output changes.

## B. INTEGRITY AND SYNC
- DB schema, generated types, validation schemas (Zod etc.), API payloads and UI labels must agree on field names, types, enums, required/optional and relations. Fix drift; generate types from the schema where possible.
- Cross-module consistency: an update in one module appears everywhere the data is shown (lists, counts, dashboards, reports, search, sitemap, exports, notifications).
- Constraints: foreign keys, cascades, unique, NOT NULL, check constraints, defaults, created_at/updated_at, soft-delete behaviour, no orphaned rows. Find orphans with queries.
- Consistent units and formats: money stored as integers or decimals (never floats), dates stored in UTC and displayed in local time, number/phone/locale formats, measurement units.

## C. BUSINESS LOGIC
- List every calculation and workflow (totals, fees, taxes, discounts, salary, grades, statuses, period boundaries, rounding). Test each with normal, boundary, zero, negative, very large and leap-year/timezone edge cases. Fix any wrong results.
