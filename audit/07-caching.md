# MODULE 7: CACHING

Follow the PARENT PROMPT rules (including the plain-language report at the end).

- Define a strategy per data type: static (SSG), semi-static (ISR/revalidate), user-specific (private, never shared-cached), real-time (no cache). Write it to /audit/CACHE.md.
- Implement: Cache-Control/ETag/stale-while-revalidate headers, immutable hashed static assets on the CDN, framework data cache with TAG-BASED or on-demand revalidation triggered by every write, and optional Redis/KV for expensive queries and rate limiting.
- Prove CORRECTNESS: after every create/update/delete, every page and API showing that data reflects the change. Test the invalidation path for each entity.
- Prove SAFETY: private or authenticated responses are never cached publicly; no cross-user cache leaks; service workers (if any) never serve stale private data.
- Cache stampede protection, sensible TTLs, cache-busting on deploy, documented purge procedure.
- Measure cache hit ratio, TTFB and DB query count before and after.
- In the plain report, explain caching as "which pages are remembered for speed, how long, and how we make sure nobody sees old or someone else's data".
