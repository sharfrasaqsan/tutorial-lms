# MODULE 14: OBSERVABILITY, DEPLOYMENT & OPERATIONS

Follow the PARENT PROMPT rules (including the plain-language report at the end).

## OBSERVABILITY
- Error monitoring, uptime monitoring with alerts, performance monitoring, structured logs with retention, DB slow-query alerts. Alerts go to a named owner.
- Analytics with consent handling and conversion events for the primary goals.

## BUILD AND CI/CD
- 0 type errors, 0 lint errors/warnings, clean production build.
- Env vars documented in .env.example and validated at startup (fail fast with clear messages). Dev, staging and production fully separated (DBs, keys, domains). Staging uses anonymized data only.
- CI/CD runs lint, type-check, all tests, build, security scan and Lighthouse CI on every PR. Deploy only on green. Preview deployments. One-step documented rollback (test it).

## INFRASTRUCTURE
- Domain, DNS, HTTPS/TLS (A grade on SSL Labs), HSTS, redirects. Email DNS (SPF/DKIM/DMARC). CDN/WAF/DDoS protection where available.
- Domain auto-renew, 2FA on registrar, DNS, host, DB and repo accounts.

## COST AND LIMITS
- Check plan limits (hosting, DB, storage, bandwidth, auth users, email/SMS quotas, API rate limits) against expected traffic. Set usage alerts and spending caps. Make sure nothing critical sits on a free tier that auto-pauses.

## DISASTER RECOVERY
- Document who does what if the host, DB or registrar fails. Confirm RTO/RPO from Module 3.

## RUNBOOK
- Write /docs/RUNBOOK.md: deploy, roll back, restore a backup, rotate secrets, purge cache, handle an incident.
- Smoke-test staging and production after every deploy.
- In the plain report, explain "what happens if the site goes down at 3 AM: who gets told, how, and what to do", and list the account settings I must check myself (2FA, auto-renew, spending alerts) with click-by-click steps.
