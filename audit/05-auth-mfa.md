# MODULE 5: AUTHENTICATION, MFA & SESSIONS

Follow the PARENT PROMPT rules (including the plain-language report at the end).

- Signup/login/logout/reset flows: strong password policy, secure hashing (via the provider), email verification, no account enumeration, generic error messages.
- MFA (use the auth provider's native support first): TOTP enrolment with QR plus manual key, verification before activation, hashed single-use recovery codes (regenerable), enforcement for the roles in my MFA policy, step-up MFA for sensitive actions (password/email change, role change, payouts, data export, deletion), MFA reset flow with identity verification, rate limiting and lockout on MFA attempts. Passkeys/WebAuthn if the stack supports them.
- Sessions: short-lived access tokens with refresh rotation, secure cookies (HttpOnly, Secure, SameSite), invalidation on logout/password change/MFA change, active-session list with "log out other devices", idle and absolute timeouts, no session fixation.
- Brute-force protection, CAPTCHA/bot protection on public auth forms, new-login notification emails.
- Password reset tokens: single-use, expiring, hashed; old sessions revoked after reset.
- Write unit, integration and E2E tests for every flow, including MFA success, wrong code, expired code, reused recovery code and lost-device recovery.
- In the plain report, explain what an attacker could and could not do now, and give me step-by-step instructions for enrolling my own MFA and storing recovery codes safely.
