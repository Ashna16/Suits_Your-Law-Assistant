// Contracts and types
export {
  FetchResultState,
  RetryPolicySchema,
  DEFAULT_RETRY_POLICY,
  SourceAdapterConfigSchema,
  FetchMetadataSchema,
  FetchResultSchema,
  FetchRunRecordSchema,
  CircuitBreakerConfigSchema,
  CircuitBreakerState,
} from './contracts.js';

export type {
  RetryPolicy,
  SourceAdapterConfig,
  FetchMetadata,
  FetchResult,
  SourceAdapter,
  FetchRunRecord,
  CircuitBreakerConfig,
  FetchMetrics,
  FetchLogger,
  FetchRunRepository,
  SourceRegistryRepository,
} from './contracts.js';

// Fetch wrapper
export {
  fetchOfficialSource,
  computeBackoffDelay,
  isRetryableStatus,
  classifyHttpResponse,
  isAllowedRedirect,
  computeContentHash,
} from './fetch-wrapper.js';

export type { FetchOptions } from './fetch-wrapper.js';

// Circuit breaker
export { CircuitBreaker } from './circuit-breaker.js';

// Repository implementations
export {
  InMemoryFetchRunRepository,
  InMemorySourceRegistryRepository,
  SOURCE_FETCHER_MIGRATIONS,
} from './repository.js';

// Worker
export { executeSourceFetch } from './worker.js';

export type { WorkerConfig, WorkerFetchResult } from './worker.js';
