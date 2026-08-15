import { z } from 'zod';

// ---------------------------------------------------------------------------
// Fetch Result State — typed outcomes for every retrieval attempt
// ---------------------------------------------------------------------------

export const FetchResultState = z.enum([
  'success',
  'timeout',
  'unavailable',
  'blocked',
  'transient_error',
  'permanent_error',
  'parse_deferred',
  'circuit_open',
]);
export type FetchResultState = z.infer<typeof FetchResultState>;

// ---------------------------------------------------------------------------
// Retry Policy — bounded retry configuration
// ---------------------------------------------------------------------------

export const RetryPolicySchema = z.object({
  maxRetries: z.number().int().min(0).max(5),
  baseDelayMs: z.number().int().min(100).max(10000),
  maxDelayMs: z.number().int().min(1000).max(60000),
});
export type RetryPolicy = z.infer<typeof RetryPolicySchema>;

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 10000,
};

// ---------------------------------------------------------------------------
// Source Adapter Config — configuration for a registered official source
// ---------------------------------------------------------------------------

export const SourceAdapterConfigSchema = z.object({
  sourceKey: z.string().min(1),
  sourceName: z.string().min(1),
  jurisdiction: z.enum(['CA', 'US']),
  canonicalUrl: z.string().url(),
  fetchTimeoutMs: z.number().int().min(1000).max(60000).default(20000),
  retryPolicy: RetryPolicySchema.default(DEFAULT_RETRY_POLICY),
  allowedRedirectDomains: z.array(z.string().min(1)).default([]),
  active: z.boolean().default(true),
});
export type SourceAdapterConfig = z.infer<typeof SourceAdapterConfigSchema>;

// ---------------------------------------------------------------------------
// Fetch Metadata — retrieval details returned with every attempt
// ---------------------------------------------------------------------------

export const FetchMetadataSchema = z.object({
  sourceKey: z.string().min(1),
  requestedUrl: z.string().url(),
  finalUrl: z.string().url(),
  httpStatus: z.number().int().nullable(),
  contentType: z.string().nullable(),
  contentLengthBytes: z.number().int().min(0).nullable(),
  contentHashCandidate: z.string().nullable(),
  retrievedAt: z.string().datetime(),
  elapsedMs: z.number().min(0),
  retryCount: z.number().int().min(0),
  correlationId: z.string().min(1),
});
export type FetchMetadata = z.infer<typeof FetchMetadataSchema>;

// ---------------------------------------------------------------------------
// Fetch Result — the canonical retrieval result
// ---------------------------------------------------------------------------

export const FetchResultSchema = z.object({
  state: FetchResultState,
  metadata: FetchMetadataSchema,
  rawContent: z.string().nullable(),
  errorClass: z.string().nullable(),
  errorMessage: z.string().nullable(),
});
export type FetchResult = z.infer<typeof FetchResultSchema>;

// ---------------------------------------------------------------------------
// Source Adapter Interface — contract that each source-specific adapter fulfills
// ---------------------------------------------------------------------------

export interface SourceAdapter {
  readonly config: SourceAdapterConfig;
  fetch(correlationId: string): Promise<FetchResult>;
}

// ---------------------------------------------------------------------------
// Fetch Run Record — durable record of each fetch attempt
// ---------------------------------------------------------------------------

export const FetchRunRecordSchema = z.object({
  id: z.string().min(1),
  sourceKey: z.string().min(1),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  resultState: FetchResultState,
  httpStatus: z.number().int().nullable(),
  finalUrl: z.string().url(),
  retryCount: z.number().int().min(0),
  errorClass: z.string().nullable(),
  contentHashCandidate: z.string().nullable(),
  correlationId: z.string().min(1),
  workerId: z.string().min(1),
  elapsedMs: z.number().min(0),
});
export type FetchRunRecord = z.infer<typeof FetchRunRecordSchema>;

// ---------------------------------------------------------------------------
// Circuit Breaker Config
// ---------------------------------------------------------------------------

export const CircuitBreakerConfigSchema = z.object({
  failureThreshold: z.number().int().min(1).default(5),
  resetIntervalMs: z.number().int().min(1000).default(60000),
});
export type CircuitBreakerConfig = z.infer<typeof CircuitBreakerConfigSchema>;

export const CircuitBreakerState = z.enum(['closed', 'open', 'half_open']);
export type CircuitBreakerState = z.infer<typeof CircuitBreakerState>;

// ---------------------------------------------------------------------------
// Metrics — structured operational signals
// ---------------------------------------------------------------------------

export interface FetchMetrics {
  recordFetchAttempt(sourceKey: string, state: FetchResultState, elapsedMs: number, retryCount: number): void;
  recordCircuitBreakerStateChange(sourceKey: string, fromState: CircuitBreakerState, toState: CircuitBreakerState): void;
}

// ---------------------------------------------------------------------------
// Logger — structured log interface
// ---------------------------------------------------------------------------

export interface FetchLogger {
  info(message: string, context: Record<string, unknown>): void;
  warn(message: string, context: Record<string, unknown>): void;
  error(message: string, context: Record<string, unknown>): void;
}

// ---------------------------------------------------------------------------
// Repository — persistence abstractions
// ---------------------------------------------------------------------------

export interface FetchRunRepository {
  saveFetchRun(record: FetchRunRecord): Promise<void>;
  findBySourceKey(sourceKey: string, limit: number): Promise<FetchRunRecord[]>;
  findByCorrelationId(correlationId: string): Promise<FetchRunRecord[]>;
}

export interface SourceRegistryRepository {
  findAll(): Promise<SourceAdapterConfig[]>;
  findByKey(sourceKey: string): Promise<SourceAdapterConfig | null>;
  save(config: SourceAdapterConfig): Promise<void>;
}
