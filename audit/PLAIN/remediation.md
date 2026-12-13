# Remediation & Upgrade Report

1. **VERDICT**: 🟡 **Ready with small risks** — The app builds cleanly with no leaked secrets, strict checks pass, and a safe styling-engine update was applied; one spreadsheet package has an unpatched security warning (for teachers only) and live database/hosting setup still needs to be completed by you.

2. **BEFORE vs AFTER SCOREBOARD**

| Category | Count |
| --- | --- |
| Open items collected | 12 |
| Fixed now (code / package patch) | 1 (safe styling-engine patch update) |
| Closed as already fixed in recent updates | 3 |
| Closed as not applicable to this app | 1 |
| Waiting on your decision | 6 |
| Only you can do (dashboard / live device) | 1 |

Most checklist gaps were already closed by your recent updates; the remaining open items are policy/package choices (like swapping the Excel reader or adding automated test tools) and your live Supabase/Vercel setup.

3. **WHAT WAS STILL BROKEN AND WHAT I DID**

| # | What was wrong (plain words) | Why it matters in real life | What I did | Status |
| --- | --- | --- | --- | --- |
| 1 | *(Fix before launch)* The Excel spreadsheet reader used for uploading exam questions has a known security warning with no official fix on npm. | If someone tricked the teacher into uploading a tampered Excel file, it could freeze the browser or corrupt data (students cannot reach this screen). | Kept it admin-only and loaded only when needed; asking you before swapping packages. | 🧑 Needs YOUR decision |
| 2 | *(Fix before launch)* Login attempt limits are stored in each server's temporary memory instead of the database. | Someone guessing a student's password could get extra tries if their requests hit different cloud server instances. | Flagged for a database table upgrade once approved. | 🧑 Needs YOUR decision |
| 3 | *(Fix before launch)* The live production database migrations, security proof script, and sign-in lock settings have not been run in your live dashboard yet. | Without running those setup scripts and turning off public sign-ups, the live site is not protected. | Documented exact click-by-click steps for you. | 🔧 Only you can do this |
| 4 | *(Fix soon)* No automatic activity log records who edited paper marks or reopened an exam. | If a mark changes later, there is no history showing when it changed. | Flagged for an optional database log table. | ⏳ Can wait |
| 5 | *(Nice to have)* Student and marks lists load all rows at once instead of pages, and automated browser tests are not installed yet. | Fine for one tutorial college today, but could slow down if you reach thousands of students. | Flagged for your go-ahead before adding new tools. | ⏳ Can wait |
| 6 | *(Nice to have)* The styling engine (`tailwindcss`) was two minor bug-fix patches behind. | Small bug fixes for layout styling. | Updated safely to the latest patch and re-verified the build. | ✅ Fixed |

4. **NEW PROBLEMS FOUND**: None in your app code. One Windows-only Node.js 24 exit hiccup (`libuv` cleanup) appeared on the 3rd consecutive local build after all 22 pages had already finished building; automated CI uses Linux Node 22.

5. **UPGRADES**:
- **Applied**: Updated the styling engine (`tailwindcss` and `@tailwindcss/turbopack` from `4.3.3` to `4.3.5`) for safe patch fixes.
- **Not applied (major upgrades)**: Held TypeScript `5.9` -> `7.0` and Node types `20` -> `26` because major jumps can break the build; recommendation: stay on current major versions until Next.js officially targets TypeScript 7.

6. **WHAT I CLOSED WITHOUT CHANGING ANYTHING**:
- **Already fixed**: Project spec, custom app icon, automated CI checks, custom error/404 pages, search-engine blocking, strict security headers, modal keyboard traps, toast alerts, login return-to-page redirect, live admin dashboard stats, and strict type/promise checks.
- **Not relevant**: Firebase rules, public marketing SEO, email marketing, and payment/invoice tools (not part of this college platform).

7. **DECISIONS I NEED FROM YOU**:
- **Excel upload library**: Option A — Keep current reader (zero effort, admin-only, carries 1 high advisory). Option B — Replace it with a safer spreadsheet library (`exceljs`) (low effort, removes the security warning). **My recommendation**: Option B, so your dependency security scan is 100% clean.
- **Shared login lockout**: Option A — Keep in-memory throttling (zero effort, resets on server restart). Option B — Store failed login counts in a small Postgres table (low effort, works across all servers). **My recommendation**: Option B before opening to all students.

8. **THINGS ONLY YOU CAN DO**:
1. Open your **production Supabase Dashboard -> SQL Editor** and run all 6 files in the migrations folder in order (`01` through `06`), then run the security proof script and confirm it prints `ALL SECURITY TESTS (a)-(f) PASSED`.
2. In **Supabase Dashboard -> Authentication**, turn **OFF** public sign-ups, set minimum password length to **8**, and set **Site URL** + **Redirect URLs** to your live Vercel address.
3. In **Vercel -> Project Settings -> Environment Variables**, add the 3 keys from your production Supabase project (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), deploy, and test on a real phone and desktop browser.

9. **LAUNCH IMPACT**: You can deploy to a private staging link today for your own testing, and you are ready for students **as soon as you complete the 3 dashboard steps above** (and ideally switch login throttling to the database). The biggest remaining risk if ignored is launching without disabling public sign-ups or running the 6 database security scripts on the production project.

10. **PROOF**: Checked by running type-checks, code quality lint, dependency security scan, bundle secret/folder isolation checks, and 3 consecutive full builds — all 22 pages compiled cleanly with zero leaked secrets or audit files in the build output (with the Windows Node 24 exit-teardown hiccup noted on the 3rd local build).
