# MODULE 10: E2E & CROSS-BROWSER

Follow the PARENT PROMPT rules (including the plain-language report at the end).

- Use Playwright (or the project's existing E2E tool). Add scripts: test:e2e, test:e2e:ci.
- Cover every critical flow per role: login/logout, MFA login, session expiry, CRUD, search/filter/pagination, forms (validation, special characters, very long input, double click), uploads, exports, error recovery.
- Negative tests: forbidden pages, tampered IDs, expired links, offline mode, throttled network.
- FAIL any test on: console.error, unhandled rejection, unexpected 4xx/5xx, hydration warnings, missing images, failed requests.
- Do NOT use screenshots. Assert behaviour and measurements only.

## CROSS-BROWSER / CROSS-DEVICE
- Projects: Chromium, Firefox, WebKit (Safari engine), Edge, plus mobile emulation (iPhone Safari, Android Chrome, iPad). Run the full E2E suite on all.
- Check known browser issues: Safari date inputs and 100vh/dvh, flex/grid gap, backdrop-filter, sticky positioning, autofill styling, file inputs, clipboard, service workers, third-party cookies, storage in private mode.
- Verify browserslist targets, polyfills only where needed, and graceful fallbacks for unsupported features.
- Real-device or cloud-device (BrowserStack/LambdaTest) checks for iOS Safari and low-end Android cannot be automated by you: list them as manual steps for me, in plain words, with exactly what to open and what to look for.
- In the plain report, show a simple browser-by-browser result (Chrome, Safari, Firefox, Edge, iPhone, Android: works / problem found / fixed).
