import { createHash } from 'node:crypto';
import type {
  SourceAdapterConfig,
  FetchResult,
  FetchMetadata,
  FetchResultState,
  FetchLogger,
  RetryPolicy,
} from './contracts.js';

// ---------------------------------------------------------------------------
// HTTP fetch wrapper with timeout, retry, backoff, redirect validation
// ---------------------------------------------------------------------------

/**
 * Computes exponential backoff delay with jitter.
 */
export function computeBackoffDelay(attempt: number, policy: RetryPolicy): number {
  const exponential = Math.min(
    policy.baseDelayMs * Math.pow(2, attempt),
    policy.maxDelayMs,
  );
  // Add ±25% jitter to avoid thundering herd
  const jitter = exponential * (0.75 + Math.random() * 0.5);
  return Math.round(jitter);
}

/**
 * Determines whether a given HTTP status code warrants a retry.
 */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

/**
 * Classifies an HTTP response into a FetchResultState.
 */
export function classifyHttpResponse(
  status: number,
  contentType: string | null,
  body: string | null,
): FetchResultState {
  if (status >= 200 && status < 300) {
    if (!body || body.trim().length === 0) {
      return 'parse_deferred';
    }
    const ct = (contentType ?? '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('application/json') && !ct.includes('text/xml')) {
      return 'parse_deferred';
    }
    return 'success';
  }
  if (status === 403 || status === 451) return 'blocked';
  if (status === 404) return 'permanent_error';
  if (isRetryableStatus(status)) return 'transient_error';
  if (status >= 400 && status < 500) return 'permanent_error';
  if (status >= 500) return 'transient_error';
  return 'unavailable';
}

/**
 * Validates that a redirect URL stays within allowed domains.
 */
export function isAllowedRedirect(
  originalUrl: string,
  redirectUrl: string,
  allowedRedirectDomains: string[],
): boolean {
  try {
    const originalHost = new URL(originalUrl).hostname;
    const redirectHost = new URL(redirectUrl).hostname;
    // Same-domain redirects are always allowed
    if (redirectHost === originalHost) return true;
    // Check subdomain match (e.g., www.travel.state.gov → travel.state.gov)
    if (redirectHost.endsWith(`.${originalHost}`) || originalHost.endsWith(`.${redirectHost}`)) {
      return true;
    }
    // Check explicit allowlist
    return allowedRedirectDomains.some(
      (domain) => redirectHost === domain || redirectHost.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

/**
 * Computes a SHA-256 hash of content for integrity tracking.
 */
export function computeContentHash(content: string): string {
  return `sha256:${createHash('sha256').update(content, 'utf8').digest('hex')}`;
}

// ---------------------------------------------------------------------------
// Main fetch function
// ---------------------------------------------------------------------------

export interface FetchOptions {
  config: SourceAdapterConfig;
  correlationId: string;
  logger?: FetchLogger;
  /** Override for testing — replaces the global fetch */
  fetchFn?: typeof globalThis.fetch;
  /** Override for testing — replaces Date.now */
  nowFn?: () => number;
  /** Override for testing — replaces setTimeout-based delay */
  delayFn?: (ms: number) => Promise<void>;
}

/**
 * Fetches content from an official source with timeout, retry, and redirect validation.
 * Never throws — always returns a typed FetchResult.
 */
export async function fetchOfficialSource(options: FetchOptions): Promise<FetchResult> {
  const { config, correlationId, logger } = options;
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const nowFn = options.nowFn ?? Date.now;
  const delayFn = options.delayFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  const startTime = nowFn();
  let lastError: string | null = null;
  let lastErrorClass: string | null = null;
  let lastStatus: number | null = null;
  let retryCount = 0;

  for (let attempt = 0; attempt <= config.retryPolicy.maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = computeBackoffDelay(attempt - 1, config.retryPolicy);
      logger?.info('Retrying source fetch', {
        sourceKey: config.sourceKey,
        attempt,
        delayMs: delay,
        correlationId,
      });
      await delayFn(delay);
      retryCount = attempt;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config.fetchTimeoutMs);

      const response = await fetchFn(config.canonicalUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Sentinel-SourceFetcher/1.0',
          'Accept': 'text/html, application/json, text/xml',
        },
      });

      clearTimeout(timeoutId);

      // Validate redirect destination
      const finalUrl = response.url || config.canonicalUrl;
      if (finalUrl !== config.canonicalUrl) {
        if (!isAllowedRedirect(config.canonicalUrl, finalUrl, config.allowedRedirectDomains)) {
          const elapsed = nowFn() - startTime;
          logger?.warn('Rejected redirect to unapproved domain', {
            sourceKey: config.sourceKey,
            originalUrl: config.canonicalUrl,
            redirectUrl: finalUrl,
            correlationId,
          });
          return buildResult({
            state: 'permanent_error',
            config,
            correlationId,
            finalUrl,
            httpStatus: response.status,
            contentType: null,
            rawContent: null,
            elapsedMs: elapsed,
            retryCount,
            errorClass: 'REDIRECT_REJECTED',
            errorMessage: `Redirect to unapproved domain: ${new URL(finalUrl).hostname}`,
            startTime,
            nowFn,
          });
        }
      }

      const contentType = response.headers.get('content-type');
      const body = await response.text();
      const status = response.status;
      lastStatus = status;

      const state = classifyHttpResponse(status, contentType, body);

      // If transient and we have retries left, continue
      if (state === 'transient_error' && attempt < config.retryPolicy.maxRetries) {
        lastError = `HTTP ${status}`;
        lastErrorClass = 'TRANSIENT_HTTP_ERROR';
        continue;
      }

      // If transient on the last attempt, all retries are exhausted → unavailable
      const finalState = (state === 'transient_error' && attempt >= config.retryPolicy.maxRetries)
        ? 'unavailable' as FetchResultState
        : state;

      const elapsed = nowFn() - startTime;
      const contentHash = finalState === 'success' ? computeContentHash(body) : null;

      logger?.info('Source fetch completed', {
        sourceKey: config.sourceKey,
        state: finalState,
        httpStatus: status,
        elapsedMs: elapsed,
        retryCount,
        correlationId,
      });

      return buildResult({
        state: finalState,
        config,
        correlationId,
        finalUrl,
        httpStatus: status,
        contentType,
        rawContent: finalState === 'success' || finalState === 'parse_deferred' ? body : null,
        contentHash,
        elapsedMs: elapsed,
        retryCount,
        errorClass: finalState !== 'success' && finalState !== 'parse_deferred'
          ? `HTTP_${status}`
          : null,
        errorMessage: finalState !== 'success' && finalState !== 'parse_deferred'
          ? `HTTP ${status} from ${config.sourceKey}`
          : null,
        startTime,
        nowFn,
      });
    } catch (err: unknown) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      const isTimeout = isAbort ||
        (err instanceof TypeError && String(err.message).includes('abort'));

      if (isTimeout) {
        lastError = 'Request timed out';
        lastErrorClass = 'TIMEOUT';
        // Timeouts are not retried — they represent the full timeout budget
        const elapsed = nowFn() - startTime;
        logger?.warn('Source fetch timed out', {
          sourceKey: config.sourceKey,
          timeoutMs: config.fetchTimeoutMs,
          correlationId,
        });
        return buildResult({
          state: 'timeout',
          config,
          correlationId,
          finalUrl: config.canonicalUrl,
          httpStatus: null,
          contentType: null,
          rawContent: null,
          elapsedMs: elapsed,
          retryCount,
          errorClass: 'TIMEOUT',
          errorMessage: `Request timed out after ${config.fetchTimeoutMs}ms`,
          startTime,
          nowFn,
        });
      }

      // Network errors are retryable
      lastError = err instanceof Error ? err.message : String(err);
      lastErrorClass = 'NETWORK_ERROR';

      if (attempt < config.retryPolicy.maxRetries) {
        logger?.warn('Source fetch network error, will retry', {
          sourceKey: config.sourceKey,
          attempt,
          error: lastError,
          correlationId,
        });
        continue;
      }
    }
  }

  // All retries exhausted
  const elapsed = nowFn() - startTime;
  logger?.error('Source fetch failed after all retries', {
    sourceKey: config.sourceKey,
    retryCount,
    lastError,
    correlationId,
  });

  return buildResult({
    state: 'unavailable',
    config,
    correlationId,
    finalUrl: config.canonicalUrl,
    httpStatus: lastStatus,
    contentType: null,
    rawContent: null,
    elapsedMs: elapsed,
    retryCount,
    errorClass: lastErrorClass,
    errorMessage: lastError,
    startTime,
    nowFn,
  });
}

// ---------------------------------------------------------------------------
// Internal result builder
// ---------------------------------------------------------------------------

interface BuildResultParams {
  state: FetchResultState;
  config: SourceAdapterConfig;
  correlationId: string;
  finalUrl: string;
  httpStatus: number | null;
  contentType?: string | null;
  rawContent: string | null;
  contentHash?: string | null;
  elapsedMs: number;
  retryCount: number;
  errorClass: string | null;
  errorMessage: string | null;
  startTime: number;
  nowFn: () => number;
}

function buildResult(params: BuildResultParams): FetchResult {
  const metadata: FetchMetadata = {
    sourceKey: params.config.sourceKey,
    requestedUrl: params.config.canonicalUrl,
    finalUrl: params.finalUrl,
    httpStatus: params.httpStatus,
    contentType: params.contentType ?? null,
    contentLengthBytes: params.rawContent ? Buffer.byteLength(params.rawContent, 'utf8') : null,
    contentHashCandidate: params.contentHash ?? null,
    retrievedAt: new Date().toISOString(),
    elapsedMs: params.elapsedMs,
    retryCount: params.retryCount,
    correlationId: params.correlationId,
  };

  return {
    state: params.state,
    metadata,
    rawContent: params.rawContent,
    errorClass: params.errorClass,
    errorMessage: params.errorMessage,
  };
}
