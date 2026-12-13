# MODULE 6: AUTHORIZATION & SECURITY

Follow the PARENT PROMPT rules (including the plain-language report at the end). Run active tests against STAGING or LOCAL only.

## AUTHORIZATION
- Enforce permissions SERVER-SIDE on every API route, server action and page. Test every role against every protected route. Test IDOR (changing an ID in a URL to see someone else's data), privilege escalation, mass assignment and cross-user/cross-tenant leakage.
- RLS/security rules: verify on EVERY table, collection and storage bucket with allow and deny tests per role. Confirm service-role/admin keys never reach the client.

## OWASP AND APP SECURITY
- Injection (SQL/NoSQL/command), XSS (stored/reflected/DOM), CSRF, SSRF, open redirects, path traversal, insecure deserialization, security misconfiguration, vulnerable components, logging failures.
- Output encoding and sanitization of rich text/HTML.
- File uploads: type/size/magic-byte checks, randomized names, private buckets with signed URLs, no executable uploads, image re-encoding.
- Security headers: CSP (nonces, avoid unsafe-inline), HSTS, X-Content-Type-Options, frame-ancestors, Referrer-Policy, Permissions-Policy, COOP/CORP. Strict CORS (no wildcard with credentials). SRI on third-party scripts.
- Rate limiting on auth, forms, search, uploads and expensive endpoints. Honeypot/CAPTCHA on public forms. Webhook signature verification and replay protection.
- Audit log of sensitive actions (who, what, when, IP).

## SUPPLY CHAIN AND REPO
- Lockfile committed, exact versions, CI uses frozen installs. Run npm audit / osv-scanner; fix high/critical, remove unused packages, check licences. Enable Dependabot/Renovate.
- Scan repo AND git history for secrets (gitleaks/trufflehog). Confirm .env files are not committed. Public vs server-only env vars separated. Document a rotation process.
- Search the BUILT client bundle for leaked keys, tokens and internal URLs. Production source maps not publicly served.
- Branch protection on main, least-privilege CI permissions, secrets only in CI/host stores.
- Framework-specific: server actions validate input and auth; middleware matchers cover all protected routes; no sensitive data passed to client components.
- /.well-known/security.txt. Check for dangling DNS and subdomain takeover risk.
- Run an automated scan (OWASP ZAP baseline, nuclei if available) against staging; fix or document every finding.
- In the plain report, describe each risk as "what a bad actor could have done" and "can they do it now?". If any secret was ever exposed, tell me exactly which accounts or keys I must change, step by step.
