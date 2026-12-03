# Activity search Worker (222-test.html only)

This Worker implements `GET /api/events/search?q=SHINee&country=KR&limit=20` and `GET /api/health`. Results combine Taiwan Ministry of Culture concert/music open data for TW/global and optional Ticketmaster Discovery API records, **not comprehensive Korean/Japanese/Taiwan listings**. No fabricated results. Historical coverage depends on provider.

## Deploy
1. Create a Cloudflare Worker, paste `worker.js` and deploy.
2. In Worker Settings → Variables and Secrets, optionally add **secret** `TICKETMASTER_API_KEY` (obtain from https://developer.ticketmaster.com/). Never put the key in GitHub or 222.html.
3. Configure a Worker rate limiting binding named `SEARCH_LIMITER` (suggested starting limit: 10 requests per 60 seconds per IP; use a unique namespace ID). The Worker refuses searches if this binding is absent. Verify the binding is available on your plan before deploying.
4. Check `https://YOUR-WORKER.workers.dev/api/health` returns `configured:true` (limiter configured); `ticketmasterConfigured` reports whether the optional provider key exists).
5. Update `ACTIVITY_API_BASE` in `js/app-222-test.js` to the deployed HTTPS origin (without trailing path), bump only `222-test.html` script version. Do not modify production or its service worker.
6. Verify search for SHINee/KR and SMTOWN LIVE/JP. Empty results are valid if Ticketmaster lacks listings.
7. Confirm date, venue and source before importing; geocode using existing form controls.

Security: CORS allows only the GitHub Pages origin; CORS is not authentication. Add Cloudflare rate limiting / bot protection and monitor upstream quota before broad use. The upstream API key stays secret. This Worker does not scrape ticketing websites or claim poster reuse rights.

## Quota and deployment checks
- Ticketmaster public Discovery API: default 5,000 requests/day; official pages differ on per-second limits (2 vs 5), so design conservatively and handle HTTP 429 without automatic retries.
- Cloudflare Workers Free: 100,000 requests/day, account-wide. Stay on the Free plan; no paid upgrade is required by this code.
- The limiter is per IP and approximate/local, not a global daily quota. Origin checks are not authentication and can be forged. Monitor provider usage and add stronger abuse protection before public rollout. Never log the upstream URL containing the API key.
- Upstream timeout: 8 seconds; frontend timeout: 12 seconds. No automatic retries. Missing limiter returns 503; a missing Ticketmaster secret only disables that provider. KR/JP currently require Ticketmaster. Provider 429 returns 429; empty results are valid.
- References: https://developer.ticketmaster.com/support/faq/ ; https://developers.cloudflare.com/workers/platform/limits/ .

## Taiwan open data
- Concerts: https://data.gov.tw/dataset/6013 ; music: https://data.gov.tw/dataset/6017 . Attribution: Ministry of Culture, Government Open Data License v1.0.
- Fetch categories 17 and 1 from the published JSON feed; cache upstream feed for 30 minutes where supported. Match normalized title/performing unit and expand explicit showInfo sessions. Never invent session dates or artist identities. No historical completeness guarantee.
- Sources run independently; warnings identify unavailable sources. Exact normalized title/date/time/venue matches are deduplicated conservatively; missing fields prevent merging. Keep source references. No automatic poster or coordinate import.
- Test TW/global before adding a Ticketmaster secret. Validate partial failures and multi-session results in deployed Worker.
