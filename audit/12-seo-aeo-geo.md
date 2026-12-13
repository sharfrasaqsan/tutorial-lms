# MODULE 12: SEO, AEO & GEO

Follow the PARENT PROMPT rules (including the plain-language report at the end). Verify with curl and view-source, not only the browser.

## SEO
- Unique title and meta description per page; canonical URLs; one H1 per page with a logical heading hierarchy; clean URLs; no duplicate content.
- robots.txt; dynamic XML sitemap generated from the DB (with lastmod, split if large); noindex on admin, auth, thank-you and internal search pages.
- Open Graph and Twitter Cards with working share images; favicon set and manifest; hreflang for multilingual pages.
- Correct 301/308 redirects (no chains or loops); real 404 status; no soft-404s; consistent www/non-www and trailing slash; HTTPS only.
- JSON-LD validated: Organization/LocalBusiness, WebSite (+SearchAction), BreadcrumbList, plus Article/Product/Service/Course/Event/FAQ as appropriate.
- Internal linking, descriptive anchors, image alt text and file names, pagination and faceted-navigation handling.
- All indexable content is server-rendered or static HTML.
- Provide Google Search Console and Bing Webmaster setup steps and a post-launch monitoring list.

## AEO (Answer Engine Optimization)
- Question-style headings with concise 40-60 word direct answers; FAQ sections with FAQPage schema; HowTo schema where relevant; scannable lists, tables and definitions. Validate every schema (Rich Results Test / Schema.org validator output).

## GEO (Generative Engine Optimization)
- Consistent entity data everywhere (name, description, address, phone, email, hours, sameAs profiles, authors/founders).
- /llms.txt (and llms-full.txt if useful). robots.txt rules for AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot, etc.) according to my AI crawler policy.
- Author bylines, publish/update dates, cited sources, original data, and About/Contact/credentials/testimonials as E-E-A-T signals. Key content readable without JavaScript.
- In the plain report, explain how Google and AI assistants see the site now vs before ("Google could not find your page X", "AI tools had no clear description of your business"), and give me step-by-step instructions for Search Console and Bing setup.
