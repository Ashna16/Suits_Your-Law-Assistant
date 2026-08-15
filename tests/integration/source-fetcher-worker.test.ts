import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SourceAdapterConfigSchema,
  type FetchLogger,
  type FetchMetrics,
} from '../../packages/source-fetcher/src/contracts.js';
import { CircuitBreaker } from '../../packages/source-fetcher/src/circuit-breaker.js';
import {
  InMemoryFetchRunRepository,
  InMemorySourceRegistryRepository,
} from '../../packages/source-fetcher/src/repository.js';
import { executeSourceFetch, type WorkerConfig } from '../../packages/source-fetcher/src/worker.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/source-fetcher');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Integration: worker fetch flow with mocked HTTP endpoints
// ---------------------------------------------------------------------------

describe('Integration — source fetcher worker', () => {
  let fetchRunRepo: InMemoryFetchRunRepository;
  let sourceRepo: InMemorySourceRegistryRepository;
  let circuitBreaker: CircuitBreaker;
  let metrics: FetchMetrics;
  let logger: FetchLogger;

  beforeEach(() => {
    fetchRunRepo = new InMemoryFetchRunRepository();
    sourceRepo = new InMemorySourceRegistryRepository();
    circuitBreaker = new CircuitBreaker(
      { failureThreshold: 3, resetIntervalMs: 30000 },
      { nowFn: () => 1000000 },
    );
    metrics = {
      recordFetchAttempt: vi.fn(),
      recordCircuitBreakerStateChange: vi.fn(),
    };
    logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
  });

  function makeWorkerConfig(fetchFn: typeof globalThis.fetch): WorkerConfig {
    return {
      workerId: 'test-worker-001',
      fetchRunRepository: fetchRunRepo,
      sourceRegistryRepository: sourceRepo,
      circuitBreaker,
      metrics,
      logger,
      fetchFn,
      nowFn: () => 1000000,
      delayFn: async () => {},
    };
  }

  it('successful HTML fetch → persists run record + emits metrics', async () => {
    const fixture = loadFixture('success-html');
    const config = SourceAdapterConfigSchema.parse(fixture.sourceConfig);
    await sourceRepo.save(config);

    const mock = fixture.mockResponse as Record<string, unknown>;
    const mockFetch = vi.fn().mockResolvedValue({
      status: mock.status,
      url: config.canonicalUrl,
      headers: new Headers(mock.headers as Record<string, string>),
      text: () => Promise.resolve(mock.body as string),
    });

    const result = await executeSourceFetch(
      config.sourceKey,
      makeWorkerConfig(mockFetch as unknown as typeof globalThis.fetch),
      'corr-001',
    );

    expect(result.fetchResult.state).toBe('success');
    expect(result.fetchResult.rawContent).toContain('<html>');
    expect(result.fetchRunRecord.sourceKey).toBe(config.sourceKey);
    expect(result.fetchRunRecord.resultState).toBe('success');
    expect(result.fetchRunRecord.correlationId).toBe('corr-001');
    expect(result.fetchRunRecord.workerId).toBe('test-worker-001');
    expect(result.circuitBreakerState).toBe('closed');

    // Verify persistence
    const records = fetchRunRepo.getAllRecords();
    expect(records.length).toBe(1);
    expect(records[0].sourceKey).toBe(config.sourceKey);

    // Verify metrics
    expect(metrics.recordFetchAttempt).toHaveBeenCalledWith(
      config.sourceKey, 'success', expect.any(Number), expect.any(Number),
    );

    // Verify structured logging
    expect(logger.info).toHaveBeenCalled();
  });

  it('blocked fetch → persists run record with blocked state', async () => {
    const fixture = loadFixture('blocked-robots');
    const config = SourceAdapterConfigSchema.parse(fixture.sourceConfig);
    await sourceRepo.save(config);

    const mock = fixture.mockResponse as Record<string, unknown>;
    const mockFetch = vi.fn().mockResolvedValue({
      status: mock.status,
      url: config.canonicalUrl,
      headers: new Headers(mock.headers as Record<string, string>),
      text: () => Promise.resolve(mock.body as string),
    });

    const result = await executeSourceFetch(
      config.sourceKey,
      makeWorkerConfig(mockFetch as unknown as typeof globalThis.fetch),
      'corr-002',
    );

    expect(result.fetchResult.state).toBe('blocked');
    expect(result.fetchRunRecord.resultState).toBe('blocked');

    const records = fetchRunRepo.getAllRecords();
    expect(records.length).toBe(1);
    expect(records[0].resultState).toBe('blocked');
  });

  it('timeout fetch → persists run record with timeout state', async () => {
    const fixture = loadFixture('timeout');
    const config = SourceAdapterConfigSchema.parse(fixture.sourceConfig);
    await sourceRepo.save(config);

    const mockFetch = vi.fn().mockRejectedValue(
      new DOMException('The operation was aborted', 'AbortError'),
    );

    const result = await executeSourceFetch(
      config.sourceKey,
      makeWorkerConfig(mockFetch as unknown as typeof globalThis.fetch),
      'corr-003',
    );

    expect(result.fetchResult.state).toBe('timeout');
    expect(result.fetchRunRecord.errorClass).toBe('TIMEOUT');

    const records = fetchRunRepo.getAllRecords();
    expect(records.length).toBe(1);
    expect(records[0].resultState).toBe('timeout');
  });

  it('unknown source key → permanent_error with SOURCE_NOT_FOUND', async () => {
    const result = await executeSourceFetch(
      'nonexistent-source',
      makeWorkerConfig(vi.fn() as unknown as typeof globalThis.fetch),
      'corr-004',
    );

    expect(result.fetchResult.state).toBe('permanent_error');
    expect(result.fetchResult.errorClass).toBe('SOURCE_NOT_FOUND');

    const records = fetchRunRepo.getAllRecords();
    expect(records.length).toBe(1);
    expect(records[0].errorClass).toBe('SOURCE_NOT_FOUND');
  });

  it('inactive source → permanent_error with SOURCE_INACTIVE', async () => {
    const fixture = loadFixture('success-html');
    const config = SourceAdapterConfigSchema.parse({ ...fixture.sourceConfig, active: false });
    await sourceRepo.save(config);

    const result = await executeSourceFetch(
      config.sourceKey,
      makeWorkerConfig(vi.fn() as unknown as typeof globalThis.fetch),
      'corr-005',
    );

    expect(result.fetchResult.state).toBe('permanent_error');
    expect(result.fetchResult.errorClass).toBe('SOURCE_INACTIVE');
  });

  it('circuit breaker open → circuit_open state without HTTP call', async () => {
    const fixture = loadFixture('success-html');
    const config = SourceAdapterConfigSchema.parse(fixture.sourceConfig);
    await sourceRepo.save(config);

    // Open the circuit
    circuitBreaker.recordFailure(config.sourceKey);
    circuitBreaker.recordFailure(config.sourceKey);
    circuitBreaker.recordFailure(config.sourceKey);

    const mockFetch = vi.fn();
    const result = await executeSourceFetch(
      config.sourceKey,
      makeWorkerConfig(mockFetch as unknown as typeof globalThis.fetch),
      'corr-006',
    );

    expect(result.fetchResult.state).toBe('circuit_open');
    expect(result.fetchRunRecord.errorClass).toBe('CIRCUIT_OPEN');
    expect(mockFetch).not.toHaveBeenCalled(); // No HTTP call made
    expect(metrics.recordFetchAttempt).toHaveBeenCalledWith(
      config.sourceKey, 'circuit_open', 0, 0,
    );
  });

  it('repeated failures open circuit, then recovery after reset interval', async () => {
    const fixture = loadFixture('success-html');
    const config = SourceAdapterConfigSchema.parse(fixture.sourceConfig);
    await sourceRepo.save(config);

    let currentTime = 1000000;
    const timedBreaker = new CircuitBreaker(
      { failureThreshold: 2, resetIntervalMs: 5000 },
      { nowFn: () => currentTime },
    );

    const failFetch = vi.fn().mockResolvedValue({
      status: 503,
      url: config.canonicalUrl,
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('Service Unavailable'),
    });

    const workerCfg: WorkerConfig = {
      workerId: 'test-worker',
      fetchRunRepository: fetchRunRepo,
      sourceRegistryRepository: sourceRepo,
      circuitBreaker: timedBreaker,
      metrics,
      logger,
      fetchFn: failFetch as unknown as typeof globalThis.fetch,
      nowFn: () => currentTime,
      delayFn: async () => {},
    };

    // Two failures → circuit opens
    await executeSourceFetch(config.sourceKey, workerCfg, 'corr-a');
    await executeSourceFetch(config.sourceKey, workerCfg, 'corr-b');
    expect(timedBreaker.getState(config.sourceKey)).toBe('open');

    // Circuit open — fetch blocked
    const blockedResult = await executeSourceFetch(config.sourceKey, workerCfg, 'corr-c');
    expect(blockedResult.fetchResult.state).toBe('circuit_open');

    // Advance past reset interval
    currentTime += 5001;

    // Now recovery attempt succeeds
    const successFetch = vi.fn().mockResolvedValue({
      status: 200,
      url: config.canonicalUrl,
      headers: new Headers({ 'content-type': 'text/html' }),
      text: () => Promise.resolve('<html>recovered</html>'),
    });
    workerCfg.fetchFn = successFetch as unknown as typeof globalThis.fetch;

    const recoveredResult = await executeSourceFetch(config.sourceKey, workerCfg, 'corr-d');
    expect(recoveredResult.fetchResult.state).toBe('success');
    expect(timedBreaker.getState(config.sourceKey)).toBe('closed');
  });

  it('all fetch runs are persisted with correlation IDs', async () => {
    const fixture = loadFixture('success-html');
    const config = SourceAdapterConfigSchema.parse(fixture.sourceConfig);
    await sourceRepo.save(config);

    const mock = fixture.mockResponse as Record<string, unknown>;
    const mockFetch = vi.fn().mockResolvedValue({
      status: mock.status,
      url: config.canonicalUrl,
      headers: new Headers(mock.headers as Record<string, string>),
      text: () => Promise.resolve(mock.body as string),
    });

    const workerCfg = makeWorkerConfig(mockFetch as unknown as typeof globalThis.fetch);
    await executeSourceFetch(config.sourceKey, workerCfg, 'corr-x1');
    await executeSourceFetch(config.sourceKey, workerCfg, 'corr-x2');

    const allRecords = fetchRunRepo.getAllRecords();
    expect(allRecords.length).toBe(2);

    const byCorrelation = await fetchRunRepo.findByCorrelationId('corr-x1');
    expect(byCorrelation.length).toBe(1);

    const bySource = await fetchRunRepo.findBySourceKey(config.sourceKey, 10);
    expect(bySource.length).toBe(2);
  });
});
