import { randomUUID } from 'node:crypto';
import type {
  SourceAdapterConfig,
  FetchResult,
  FetchRunRecord,
  FetchRunRepository,
  SourceRegistryRepository,
  FetchMetrics,
  FetchLogger,
} from './contracts.js';
import { fetchOfficialSource } from './fetch-wrapper.js';
import { CircuitBreaker } from './circuit-breaker.js';

// ---------------------------------------------------------------------------
// Worker — executes a single source fetch with full observability
// ---------------------------------------------------------------------------

export interface WorkerConfig {
  workerId: string;
  fetchRunRepository: FetchRunRepository;
  sourceRegistryRepository: SourceRegistryRepository;
  circuitBreaker: CircuitBreaker;
  metrics?: FetchMetrics;
  logger?: FetchLogger;
  /** Override for testing */
  fetchFn?: typeof globalThis.fetch;
  /** Override for testing */
  nowFn?: () => number;
  /** Override for testing */
  delayFn?: (ms: number) => Promise<void>;
}

export interface WorkerFetchResult {
  fetchResult: FetchResult;
  fetchRunRecord: FetchRunRecord;
  circuitBreakerState: string;
}

/**
 * Executes a single source fetch by source key.
 * Handles circuit breaker checks, fetch execution, persistence, and metrics.
 */
export async function executeSourceFetch(
  sourceKey: string,
  workerConfig: WorkerConfig,
  correlationId?: string,
): Promise<WorkerFetchResult> {
  const {
    workerId,
    fetchRunRepository,
    sourceRegistryRepository,
    circuitBreaker,
    metrics,
    logger,
    fetchFn,
    nowFn,
    delayFn,
  } = workerConfig;

  const corrId = correlationId ?? randomUUID();
  const effectiveNow = nowFn ?? Date.now;

  logger?.info('Worker starting source fetch', {
    sourceKey,
    workerId,
    correlationId: corrId,
  });

  // Look up source configuration
  const config = await sourceRegistryRepository.findByKey(sourceKey);
  if (!config) {
    const notFoundResult = buildNotFoundResult(sourceKey, corrId, workerId, effectiveNow);
    await fetchRunRepository.saveFetchRun(notFoundResult.fetchRunRecord);
    logger?.error('Source not found in registry', { sourceKey, correlationId: corrId });
    return notFoundResult;
  }

  if (!config.active) {
    const inactiveResult = buildInactiveResult(config, corrId, workerId, effectiveNow);
    await fetchRunRepository.saveFetchRun(inactiveResult.fetchRunRecord);
    logger?.warn('Source is inactive', { sourceKey, correlationId: corrId });
    return inactiveResult;
  }

  // Check circuit breaker
  if (!circuitBreaker.allowRequest(sourceKey)) {
    const circuitOpenResult = buildCircuitOpenResult(config, corrId, workerId, effectiveNow);
    await fetchRunRepository.saveFetchRun(circuitOpenResult.fetchRunRecord);
    metrics?.recordFetchAttempt(sourceKey, 'circuit_open', 0, 0);
    logger?.warn('Circuit breaker is open', { sourceKey, correlationId: corrId });
    return circuitOpenResult;
  }

  // Execute fetch
  const startedAt = new Date().toISOString();
  const fetchResult = await fetchOfficialSource({
    config,
    correlationId: corrId,
    logger,
    fetchFn,
    nowFn,
    delayFn,
  });

  // Update circuit breaker
  if (fetchResult.state === 'success' || fetchResult.state === 'parse_deferred') {
    circuitBreaker.recordSuccess(sourceKey);
  } else if (fetchResult.state !== 'blocked' && fetchResult.state !== 'permanent_error') {
    circuitBreaker.recordFailure(sourceKey);
  }

  // Emit metrics
  metrics?.recordFetchAttempt(
    sourceKey,
    fetchResult.state,
    fetchResult.metadata.elapsedMs,
    fetchResult.metadata.retryCount,
  );

  // Persist fetch run record
  const fetchRunRecord: FetchRunRecord = {
    id: randomUUID(),
    sourceKey,
    startedAt,
    completedAt: new Date().toISOString(),
    resultState: fetchResult.state,
    httpStatus: fetchResult.metadata.httpStatus,
    finalUrl: fetchResult.metadata.finalUrl,
    retryCount: fetchResult.metadata.retryCount,
    errorClass: fetchResult.errorClass,
    contentHashCandidate: fetchResult.metadata.contentHashCandidate,
    correlationId: corrId,
    workerId,
    elapsedMs: fetchResult.metadata.elapsedMs,
  };

  await fetchRunRepository.saveFetchRun(fetchRunRecord);

  logger?.info('Worker completed source fetch', {
    sourceKey,
    workerId,
    state: fetchResult.state,
    elapsedMs: fetchResult.metadata.elapsedMs,
    correlationId: corrId,
  });

  return {
    fetchResult,
    fetchRunRecord,
    circuitBreakerState: circuitBreaker.getState(sourceKey),
  };
}

// ---------------------------------------------------------------------------
// Helpers for special-case results
// ---------------------------------------------------------------------------

function buildNotFoundResult(
  sourceKey: string,
  correlationId: string,
  workerId: string,
  nowFn: () => number,
): WorkerFetchResult {
  const now = new Date().toISOString();
  const fetchResult: FetchResult = {
    state: 'permanent_error',
    metadata: {
      sourceKey,
      requestedUrl: 'unknown',
      finalUrl: 'unknown',
      httpStatus: null,
      contentType: null,
      contentLengthBytes: null,
      contentHashCandidate: null,
      retrievedAt: now,
      elapsedMs: 0,
      retryCount: 0,
      correlationId,
    },
    rawContent: null,
    errorClass: 'SOURCE_NOT_FOUND',
    errorMessage: `Source "${sourceKey}" not found in registry`,
  };

  const fetchRunRecord: FetchRunRecord = {
    id: randomUUID(),
    sourceKey,
    startedAt: now,
    completedAt: now,
    resultState: 'permanent_error',
    httpStatus: null,
    finalUrl: 'unknown',
    retryCount: 0,
    errorClass: 'SOURCE_NOT_FOUND',
    contentHashCandidate: null,
    correlationId,
    workerId,
    elapsedMs: 0,
  };

  return { fetchResult, fetchRunRecord, circuitBreakerState: 'closed' };
}

function buildInactiveResult(
  config: SourceAdapterConfig,
  correlationId: string,
  workerId: string,
  nowFn: () => number,
): WorkerFetchResult {
  const now = new Date().toISOString();
  const fetchResult: FetchResult = {
    state: 'permanent_error',
    metadata: {
      sourceKey: config.sourceKey,
      requestedUrl: config.canonicalUrl,
      finalUrl: config.canonicalUrl,
      httpStatus: null,
      contentType: null,
      contentLengthBytes: null,
      contentHashCandidate: null,
      retrievedAt: now,
      elapsedMs: 0,
      retryCount: 0,
      correlationId,
    },
    rawContent: null,
    errorClass: 'SOURCE_INACTIVE',
    errorMessage: `Source "${config.sourceKey}" is inactive`,
  };

  const fetchRunRecord: FetchRunRecord = {
    id: randomUUID(),
    sourceKey: config.sourceKey,
    startedAt: now,
    completedAt: now,
    resultState: 'permanent_error',
    httpStatus: null,
    finalUrl: config.canonicalUrl,
    retryCount: 0,
    errorClass: 'SOURCE_INACTIVE',
    contentHashCandidate: null,
    correlationId,
    workerId,
    elapsedMs: 0,
  };

  return { fetchResult, fetchRunRecord, circuitBreakerState: 'closed' };
}

function buildCircuitOpenResult(
  config: SourceAdapterConfig,
  correlationId: string,
  workerId: string,
  nowFn: () => number,
): WorkerFetchResult {
  const now = new Date().toISOString();
  const fetchResult: FetchResult = {
    state: 'circuit_open',
    metadata: {
      sourceKey: config.sourceKey,
      requestedUrl: config.canonicalUrl,
      finalUrl: config.canonicalUrl,
      httpStatus: null,
      contentType: null,
      contentLengthBytes: null,
      contentHashCandidate: null,
      retrievedAt: now,
      elapsedMs: 0,
      retryCount: 0,
      correlationId,
    },
    rawContent: null,
    errorClass: 'CIRCUIT_OPEN',
    errorMessage: `Circuit breaker is open for source "${config.sourceKey}"`,
  };

  const fetchRunRecord: FetchRunRecord = {
    id: randomUUID(),
    sourceKey: config.sourceKey,
    startedAt: now,
    completedAt: now,
    resultState: 'circuit_open',
    httpStatus: null,
    finalUrl: config.canonicalUrl,
    retryCount: 0,
    errorClass: 'CIRCUIT_OPEN',
    contentHashCandidate: null,
    correlationId,
    workerId,
    elapsedMs: 0,
  };

  return { fetchResult, fetchRunRecord, circuitBreakerState: 'open' };
}
