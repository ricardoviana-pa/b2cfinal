# Cookie banner: initial baseline

The visual refresh removes the artificial two-second delay and keeps both decisions equally prominent. No consent defaults or advertising tags change.

The first-party POST /api/cookie-banner-metrics accepts only `event` (impression, accept, essential) and `device` (mobile, desktop). Browser requests omit credentials and referrer. The app persists only daily counters, never individual events, identifiers, URLs, IPs or ad signals. Standard infrastructure request logs and short-lived rate limits are separate; review their retention and the privacy notice before production deployment.

Counters represent initial banner exposures (not unique visitors), and at most one explicit initial decision per document. Reopening preferences after a saved choice is excluded. Reloads with no saved preference are separate impressions. The difference between impressions and decisions is a rough estimate of no decision; network failures, cross-tab choices and midnight boundaries may affect it.

Read daily totals in the existing authorized production database:

```sql
SELECT day, device,
 SUM(CASE WHEN event = 'impression' THEN total ELSE 0 END) AS impressions,
 SUM(CASE WHEN event = 'accept' THEN total ELSE 0 END) AS accepts,
 SUM(CASE WHEN event = 'essential' THEN total ELSE 0 END) AS rejects
FROM cookie_banner_daily
GROUP BY day, device
ORDER BY day DESC, device;
```

Interaction rate = (accepts + rejects) / impressions. Acceptance rate = accepts / impressions. Never interpret these as unique users or attach the counters to ad attribution.

Before rollout: review translations, mobile/desktop layout including checkout and fixed controls, explicit consent/denial in GTM, and whether infrastructure logs meet retention requirements. Deploy only after review. Compare a future alternate design with these same counters; this PR does not claim a before/after improvement because no baseline existed.

Management uses the same validated aggregate payload at `/api/management-cookie-banner-metrics`, but the totals are stored in `management_cookie_banner_daily`. Run the same SELECT against that table for separate B2B reporting; there is no change to the B2C consent or counter behavior.
