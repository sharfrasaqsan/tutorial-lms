# MODULE 13: PERFORMANCE & LOAD TESTING

Follow the PARENT PROMPT rules (including the plain-language report at the end).

## PERFORMANCE
- Lighthouse (mobile + desktop) on every page type. Targets: Performance 90+, LCP < 2.5s, INP < 200ms, CLS < 0.1, TTFB < 600ms. Record before/after against /audit/BASELINE.md.
- Images (modern formats, correct sizes, lazy loading, priority on the LCP image), fonts (subset, preload, font-display), third-party scripts (defer, lazy-load or remove), critical CSS, no render-blocking resources.
- Bundle analysis: code splitting, tree shaking, dynamic imports, remove unused dependencies, set JS budgets per route.
- Compression (brotli/gzip), HTTP/2 or HTTP/3, CDN configuration, preconnect/preload hints, server response time.
- Test on slow profiles (4x CPU throttle + slow 4G). Set up real-user Web Vitals monitoring.
- Add Lighthouse CI so regressions fail the build.

## LOAD, STRESS AND RELIABILITY (staging only)
- With k6 or Artillery, load-test the main flows and APIs at expected traffic and at 5x. Record p50/p95/p99 latency, error rate, DB CPU and connections. Find and fix bottlenecks.
- Soak test for memory and connection leaks; spike test for autoscaling and rate limits.
- Failure modes: DB restart, cache down, third-party timeout. Confirm graceful behaviour and recovery.
- In the plain report, translate numbers into experience: "the home page now appears in about 1.8 seconds on a mid-range phone with slow internet (was 5.2)", and "the site stays fast with about N people using it at the same time; it starts to struggle at about M".
