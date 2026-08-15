# Source Fetcher Operations Runbook

## Overview

The source fetcher framework retrieves content from official government immigration sources (DOS Visa Bulletin, USCIS Chart Use Guidance, Canada Express Entry Rounds, IRCC Programme Notices). This runbook covers SLO signals, alert thresholds, and recovery procedures.

## SLO Signals

| Signal | Target | Measurement |
|---|---|---|
| Fetch success rate | >= 95% per source per 24h | `source_fetch_runs WHERE result_state = 'success'` / total runs |
| Fetch latency p95 | < 15s | `elapsed_ms` from `source_fetch_runs` |
| Fetch latency p99 | < 20s | `elapsed_ms` from `source_fetch_runs` |
| Circuit breaker open duration | < 10min per incident | Duration between `open` and `closed` state changes |
| Source freshness | Updated within configured interval | Gap between latest `success` run and current time |

## Alert Thresholds

### Critical

- **Circuit breaker open > 30 minutes** for any source: indicates persistent government site unavailability or a configuration issue.
- **Zero successful fetches in 4 hours** for any active source: downstream verdicts cannot use fresh evidence.
- **All sources simultaneously failing**: possible network issue or proxy misconfiguration.

### Warning

- **Success rate drops below 90%** for a source over a 1-hour window.
- **Retry count consistently > 2** for a source (indicates flaky connectivity).
- **Fetch latency p95 > 15s** for a source over 30 minutes.

### Informational

- **New `blocked` result**: a source returned HTTP 403/451, possibly due to rate limiting or WAF changes.
- **`parse_deferred` result**: successful retrieval but content was empty or unexpected content type.

## Diagnosing Source Unavailability

1. **Check the circuit breaker state:**
   ```sql
   SELECT source_key, result_state, COUNT(*), MAX(started_at)
   FROM source_fetch_runs
   WHERE started_at > NOW() - INTERVAL '1 hour'
   GROUP BY source_key, result_state
   ORDER BY source_key, COUNT(*) DESC;
   ```

2. **Check the last successful fetch:**
   ```sql
   SELECT source_key, started_at, elapsed_ms, content_hash_candidate
   FROM source_fetch_runs
   WHERE result_state = 'success'
   ORDER BY started_at DESC
   LIMIT 10;
   ```

3. **Verify the source URL is reachable** from the fetcher's network:
   ```bash
   curl -v -H "User-Agent: Sentinel-SourceFetcher/1.0" \
     --max-time 20 \
     "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html"
   ```

4. **Check for DNS or TLS issues:**
   ```bash
   dig travel.state.gov
   openssl s_client -connect travel.state.gov:443 -servername travel.state.gov < /dev/null
   ```

## Circuit Breaker Recovery

### Automatic Recovery

The circuit breaker automatically transitions from `open` → `half_open` after the configured reset interval (default: 60 seconds). In `half_open` state, the next fetch attempt determines the circuit state:
- **Success** → circuit closes, normal operation resumes
- **Failure** → circuit reopens for another reset interval

### Manual Reset

If a circuit breaker is stuck open due to a transient issue that has been resolved:

1. Verify the source is actually reachable (see "Diagnosing" above).
2. Reset the circuit breaker via the admin API or by restarting the worker process.
3. Monitor the next fetch attempt to confirm recovery.

## Repeated Official Host Failures

If an official government host is persistently failing:

1. **Check government status pages** (if available) for scheduled maintenance.
2. **Review error classes** in fetch run records:
   - `TIMEOUT` — host is slow; consider temporarily increasing `fetchTimeoutMs`
   - `NETWORK_ERROR` — DNS/TLS/connectivity issue; check network configuration
   - `HTTP_5xx` — server-side issue on the government host; wait for recovery
   - `REDIRECT_REJECTED` — the host changed its redirect behavior; update `allowedRedirectDomains`
   - `BLOCKED` (403/451) — possible rate limiting or WAF block; reduce fetch frequency
3. **Temporarily deactivate the source** if verdicts should not wait on an unreachable source:
   ```sql
   UPDATE source_registry SET active = false WHERE source_key = 'affected-source';
   ```
4. **Re-activate** once the host is confirmed reachable and stable.

## Key Metrics for Dashboards

- `sentinel.source_fetcher.fetch_duration_ms` — histogram by source_key, result_state
- `sentinel.source_fetcher.fetch_result_total` — counter by source_key, result_state
- `sentinel.source_fetcher.retry_count` — histogram by source_key
- `sentinel.source_fetcher.circuit_breaker_state` — gauge by source_key (0=closed, 1=half_open, 2=open)
- `sentinel.source_fetcher.source_freshness_age_seconds` — gauge by source_key
