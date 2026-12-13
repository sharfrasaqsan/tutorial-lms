# MODULE 15: LEGAL, LOCALIZATION, DOCS, UAT & LAUNCH

Follow the PARENT PROMPT rules (including the plain-language report at the end).

## LEGAL AND PRIVACY (draft where missing; tell me a lawyer should review)
- Privacy policy, terms of service, cookie consent (no non-essential cookies before consent), data retention policy, user data export and deletion, PII minimisation.
- Encrypt sensitive data at rest and in transit; no PII in logs, URLs or analytics. Apply the regulations listed in my context.
- Accessibility statement; licence/attribution check for fonts, images and packages.

## LOCALIZATION AND CONTENT QA
- Correct fonts and rendering for every supported script, line-height for Indic/complex scripts, text expansion that does not break layouts, translated validation/error/email text, locale-aware dates, numbers and currency.
- Proofread all copy. No placeholder text, broken links or wrong contact details. Every image has alt text and a valid licence.

## DOCUMENTATION
- README (setup, scripts, env vars, architecture, how to run each test type), API docs, DB schema/ER diagram, admin/user guide, maintenance checklist (updates, backups, renewals).

## UAT AND LAUNCH
- Write UAT (user acceptance testing) scenarios per role for the real owner/client to run, in simple step-by-step language; collect issues, fix and re-verify.
- Launch checklist: DNS cutover plan, redirect map from any old site, freeze window, rollback trigger.
- Post-launch monitoring plan for days 1, 7 and 30: errors, Core Web Vitals, Search Console indexing, conversion events, backups.
- Handover: admin training notes, credential transfer checklist, maintenance/SLA note.
- In the plain report, clearly separate "what I wrote for you" from "what a lawyer or the client must still approve".
