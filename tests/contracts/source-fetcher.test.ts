import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FetchResultState,
  SourceAdapterConfigSchema,
  FetchResultSchema,
  FetchRunRecordSchema,
  RetryPolicySchema,
  DEFAULT_RETRY_POLICY,
  CircuitBreakerConfigSchema,
} from '../../packages/source-fetcher/src/contracts.js';
import {
  computeBackoffDelay,
  isRetryableStatus,
  classifyHttpResponse,
  isAllowedRedirect,
  computeContentHash,
  fetchOfficialSource,
} from '../../packages/source-fetcher/src/fetch-wrapper.js';
import { CircuitBreaker } from '../../packages/source-fetcher/src/circuit-breaker.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/source-fetcher');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Schema validation
// ---------------------------------------------------------------------------

describe('Source fetcher schemas', () => {
  it('FetchResultState includes all states', () => {
    const states = FetchResultState.options;
    expect(states).toContain('success');
    expect(states).toContain('timeout');
    expect(states).toContain('unavailable');
    expect(states).toContain('blocked');
    expect(states).toContain('transient_error');
    expect(states).toContain('permanent_error');
    expect(states).toContain('parse_deferred');
    expect(states).toContain('circuit_open');
  });

  it('validates source adapter config from fixture', () => {
    const fixture = loadFixture('success-html');
    const result = SourceAdapterConfigSchema.safeParse(fixture.sourceConfig);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('validates default retry policy', () => {
    const result = RetryPolicySchema.safeParse(DEFAULT_RETRY_POLICY);
    expect(result.success).toBe(true);
  });

  it('rejects adapter config with invalid URL', () => {
    const invalid = { ...loadFixture('success-html').sourceConfig, canonicalUrl: 'not-a-url' };
    expect(SourceAdapterConfigSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects retry policy with too many retries', () => {
    expect(RetryPolicySchema.safeParse({ maxRetries: 10, baseDelayMs: 1000, maxDelayMs: 10000 }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Retry / backoff
// ---------------------------------------------------------------------------

describe('Retry and backoff', () => {
  it('computeBackoffDelay increases exponentially', () => {
    const policy = { maxRetries: 3, baseDelayMs: 1000, maxDelayMs: 10000 };
    const d0 = computeBackoffDelay(0, policy);
    const d1 = computeBackoffDelay(1, policy);
    const d2 = computeBackoffDelay(2, policy);
    // Base * 2^attempt, with jitter ±25%
    expect(d0).toBeGreaterThanOrEqual(750);  // 1000 * 0.75
    expect(d0).toBeLessThanOrEqual(1250);    // 1000 * 1.25
    expect(d1).toBeGreaterThanOrEqual(1500); // 2000 * 0.75
    expect(d2).toBeGreaterThanOrEqual(3000); // 4000 * 0.75
  });

  it('computeBackoffDelay caps at maxDelayMs', () => {
    const policy = { maxRetries: 5, baseDelayMs: 5000, maxDelayMs: 10000 };
    const d4 = computeBackoffDelay(4, policy);
    expect(d4).toBeLessThanOrEqual(12500); // 10000 * 1.25
  });

  it('isRetryableStatus returns true for 429, 502, 503, 504', () => {
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(502)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(504)).toBe(true);
  });

  it('isRetryableStatus returns false for 200, 400, 404, 500', () => {
    expect(isRetryableStatus(200)).toBe(false);
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
    expect(isRetryableStatus(500)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// HTTP response classification
// ---------------------------------------------------------------------------

describe('HTTP response classification', () => {
  it('classifies 200 with HTML as success', () => {
    expect(classifyHttpResponse(200, 'text/html; charset=utf-8', '<html></html>')).toBe('success');
  });

  it('classifies 200 with empty body as parse_deferred', () => {
    expect(classifyHttpResponse(200, 'text/html', '')).toBe('parse_deferred');
  });

  it('classifies 200 with non-HTML content type as parse_deferred', () => {
    expect(classifyHttpResponse(200, 'application/octet-stream', 'binary data')).toBe('parse_deferred');
  });

  it('classifies 403 as blocked', () => {
    expect(classifyHttpResponse(403, 'text/html', 'Forbidden')).toBe('blocked');
  });

  it('classifies 451 as blocked', () => {
    expect(classifyHttpResponse(451, 'text/html', 'Unavailable')).toBe('blocked');
  });

  it('classifies 404 as permanent_error', () => {
    expect(classifyHttpResponse(404, 'text/html', 'Not Found')).toBe('permanent_error');
  });

  it('classifies 503 as transient_error', () => {
    expect(classifyHttpResponse(503, 'text/html', 'Service Unavailable')).toBe('transient_error');
  });

  it('classifies 500 as transient_error', () => {
    expect(classifyHttpResponse(500, 'text/html', 'Server Error')).toBe('transient_error');
  });
});

// ---------------------------------------------------------------------------
// Redirect validation
// ---------------------------------------------------------------------------

describe('Redirect validation', () => {
  it('allows same-domain redirect', () => {
    expect(isAllowedRedirect(
      'https://travel.state.gov/page1',
      'https://travel.state.gov/page2',
      [],
    )).toBe(true);
  });

  it('allows subdomain redirect', () => {
    expect(isAllowedRedirect(
      'https://travel.state.gov/page1',
      'https://www.travel.state.gov/page2',
      [],
    )).toBe(true);
  });

  it('allows redirect to explicitly allowed domain', () => {
    expect(isAllowedRedirect(
      'https://travel.state.gov/page1',
      'https://ceac.state.gov/page2',
      ['ceac.state.gov'],
    )).toBe(true);
  });

  it('rejects redirect to unapproved domain', () => {
    expect(isAllowedRedirect(
      'https://travel.state.gov/page1',
      'https://evil.example.com/phish',
      [],
    )).toBe(false);
  });

  it('rejects redirect with invalid URL', () => {
    expect(isAllowedRedirect('https://travel.state.gov', 'not-a-url', [])).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Content hash
// ---------------------------------------------------------------------------

describe('Content hash', () => {
  it('produces a sha256 prefixed hash', () => {
    const hash = computeContentHash('test content');
    expect(hash).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('produces the same hash for the same content', () => {
    expect(computeContentHash('hello')).toBe(computeContentHash('hello'));
  });

  it('produces different hashes for different content', () => {
    expect(computeContentHash('hello')).not.toBe(computeContentHash('world'));
  });
});

// ---------------------------------------------------------------------------
// Circuit breaker
// ---------------------------------------------------------------------------

describe('Circuit breaker', () => {
  let breaker: CircuitBreaker;
  let currentTime: number;

  beforeEach(() => {
    currentTime = 1000000;
    breaker = new CircuitBreaker(
      { failureThreshold: 3, resetIntervalMs: 30000 },
      { nowFn: () => currentTime },
    );
  });

  it('starts in closed state', () => {
    expect(breaker.getState('source-a')).toBe('closed');
    expect(breaker.allowRequest('source-a')).toBe(true);
  });

  it('stays closed below failure threshold', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    expect(breaker.getState('source-a')).toBe('closed');
    expect(breaker.allowRequest('source-a')).toBe(true);
  });

  it('opens after reaching failure threshold', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    expect(breaker.getState('source-a')).toBe('open');
    expect(breaker.allowRequest('source-a')).toBe(false);
  });

  it('transitions from open to half_open after reset interval', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    expect(breaker.getState('source-a')).toBe('open');

    // Advance time past reset interval
    currentTime += 30001;
    expect(breaker.getState('source-a')).toBe('half_open');
    expect(breaker.allowRequest('source-a')).toBe(true);
  });

  it('closes from half_open on success', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    currentTime += 30001;
    breaker.getState('source-a'); // trigger half_open transition
    breaker.recordSuccess('source-a');
    expect(breaker.getState('source-a')).toBe('closed');
  });

  it('reopens from half_open on failure', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    currentTime += 30001;
    breaker.getState('source-a'); // trigger half_open
    breaker.recordFailure('source-a');
    expect(breaker.getState('source-a')).toBe('open');
  });

  it('resets to closed manually', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    expect(breaker.getState('source-a')).toBe('open');
    breaker.reset('source-a');
    expect(breaker.getState('source-a')).toBe('closed');
    expect(breaker.allowRequest('source-a')).toBe(true);
  });

  it('tracks independent circuits per source key', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    expect(breaker.getState('source-a')).toBe('open');
    expect(breaker.getState('source-b')).toBe('closed');
  });

  it('getSnapshot returns all circuit states', () => {
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordFailure('source-a');
    breaker.recordSuccess('source-b');

    const snapshot = breaker.getSnapshot();
    expect(snapshot.get('source-a')?.state).toBe('open');
    expect(snapshot.get('source-b')?.state).toBe('closed');
  });

  it('emits metrics on state change', () => {
    const metrics = {
      recordFetchAttempt: vi.fn(),
      recordCircuitBreakerStateChange: vi.fn(),
    };
    const trackedBreaker = new CircuitBreaker(
      { failureThreshold: 2, resetIntervalMs: 30000 },
      { metrics, nowFn: () => currentTime },
    );

    trackedBreaker.recordFailure('source-x');
    trackedBreaker.recordFailure('source-x');

    expect(metrics.recordCircuitBreakerStateChange).toHaveBeenCalledWith(
      'source-x', 'closed', 'open',
    );
  });
});

// ---------------------------------------------------------------------------
// Fetch wrapper — with mocked fetch
// ---------------------------------------------------------------------------

describe('fetchOfficialSource', () => {
  const baseConfig = {
    sourceKey: 'test-source',
    sourceName: 'Test Source',
    jurisdiction: 'US' as const,
    canonicalUrl: 'https://example.gov/page',
    fetchTimeoutMs: 20000,
    retryPolicy: { maxRetries: 0, baseDelayMs: 100, maxDelayMs: 1000 },
    allowedRedirectDomains: [] as string[],
    active: true,
  };

  it('returns success for 200 HTML response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      url: 'https://example.gov/page',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('<html><body>content</body></html>'),
    });

    const result = await fetchOfficialSource({
      config: baseConfig,
      correlationId: 'test-001',
      fetchFn: mockFetch as unknown as typeof globalThis.fetch,
      nowFn: () => 1000000,
    });

    expect(result.state).toBe('success');
    expect(result.rawContent).toContain('<html>');
    expect(result.metadata.sourceKey).toBe('test-source');
    expect(result.metadata.contentHashCandidate).toMatch(/^sha256:/);
    expect(result.errorClass).toBeNull();
  });

  it('returns timeout when fetch is aborted', async () => {
    const mockFetch = vi.fn().mockRejectedValue(
      new DOMException('The operation was aborted', 'AbortError'),
    );

    const result = await fetchOfficialSource({
      config: baseConfig,
      correlationId: 'test-002',
      fetchFn: mockFetch as unknown as typeof globalThis.fetch,
      nowFn: () => 1000000,
    });

    expect(result.state).toBe('timeout');
    expect(result.errorClass).toBe('TIMEOUT');
  });

  it('returns blocked for 403 response', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 403,
      url: 'https://example.gov/page',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('Forbidden'),
    });

    const result = await fetchOfficialSource({
      config: baseConfig,
      correlationId: 'test-003',
      fetchFn: mockFetch as unknown as typeof globalThis.fetch,
      nowFn: () => 1000000,
    });

    expect(result.state).toBe('blocked');
  });

  it('rejects redirect to unapproved domain', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      url: 'https://evil.example.com/phish',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('<html></html>'),
    });

    const result = await fetchOfficialSource({
      config: baseConfig,
      correlationId: 'test-004',
      fetchFn: mockFetch as unknown as typeof globalThis.fetch,
      nowFn: () => 1000000,
    });

    expect(result.state).toBe('permanent_error');
    expect(result.errorClass).toBe('REDIRECT_REJECTED');
  });

  it('retries on transient error then returns unavailable', async () => {
    const config = { ...baseConfig, retryPolicy: { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 50 } };
    const mockFetch = vi.fn().mockResolvedValue({
      status: 503,
      url: 'https://example.gov/page',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('Service Unavailable'),
    });

    const result = await fetchOfficialSource({
      config,
      correlationId: 'test-005',
      fetchFn: mockFetch as unknown as typeof globalThis.fetch,
      nowFn: () => 1000000,
      delayFn: async () => {},
    });

    expect(mockFetch).toHaveBeenCalledTimes(3); // initial + 2 retries
    expect(result.state).toBe('unavailable');
    expect(result.metadata.retryCount).toBe(2);
  });

  it('returns parse_deferred for 200 with empty body', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      url: 'https://example.gov/page',
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve(''),
    });

    const result = await fetchOfficialSource({
      config: baseConfig,
      correlationId: 'test-006',
      fetchFn: mockFetch as unknown as typeof globalThis.fetch,
      nowFn: () => 1000000,
    });

    expect(result.state).toBe('parse_deferred');
  });
});
