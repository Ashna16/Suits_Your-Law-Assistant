import type {
  FetchRunRecord,
  FetchRunRepository,
  SourceAdapterConfig,
  SourceRegistryRepository,
} from './contracts.js';

// ---------------------------------------------------------------------------
// In-Memory Fetch Run Repository — used in tests and development
// ---------------------------------------------------------------------------

export class InMemoryFetchRunRepository implements FetchRunRepository {
  private readonly records: FetchRunRecord[] = [];

  async saveFetchRun(record: FetchRunRecord): Promise<void> {
    this.records.push({ ...record });
  }

  async findBySourceKey(sourceKey: string, limit: number): Promise<FetchRunRecord[]> {
    return this.records
      .filter((r) => r.sourceKey === sourceKey)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, limit);
  }

  async findByCorrelationId(correlationId: string): Promise<FetchRunRecord[]> {
    return this.records.filter((r) => r.correlationId === correlationId);
  }

  /** Test helper — returns all stored records */
  getAllRecords(): FetchRunRecord[] {
    return [...this.records];
  }

  /** Test helper — clears all stored records */
  clear(): void {
    this.records.length = 0;
  }
}

// ---------------------------------------------------------------------------
// In-Memory Source Registry Repository — used in tests and development
// ---------------------------------------------------------------------------

export class InMemorySourceRegistryRepository implements SourceRegistryRepository {
  private readonly sources: Map<string, SourceAdapterConfig> = new Map();

  async findAll(): Promise<SourceAdapterConfig[]> {
    return Array.from(this.sources.values());
  }

  async findByKey(sourceKey: string): Promise<SourceAdapterConfig | null> {
    return this.sources.get(sourceKey) ?? null;
  }

  async save(config: SourceAdapterConfig): Promise<void> {
    this.sources.set(config.sourceKey, { ...config });
  }

  /** Test helper — clears all stored sources */
  clear(): void {
    this.sources.clear();
  }
}

// ---------------------------------------------------------------------------
// SQL Migration Definitions — for production PostgreSQL deployment
// ---------------------------------------------------------------------------

/**
 * SQL statements for creating the source fetcher tables.
 * These are provided as constants for migration tooling to consume.
 */
export const SOURCE_FETCHER_MIGRATIONS = {
  version: '001',
  up: `
    CREATE TABLE IF NOT EXISTS source_registry (
      source_key       VARCHAR(128) PRIMARY KEY,
      source_name      VARCHAR(256) NOT NULL,
      jurisdiction     VARCHAR(2) NOT NULL CHECK (jurisdiction IN ('CA', 'US')),
      canonical_url    TEXT NOT NULL,
      fetch_timeout_ms INTEGER NOT NULL DEFAULT 20000,
      retry_max        INTEGER NOT NULL DEFAULT 3,
      retry_base_ms    INTEGER NOT NULL DEFAULT 1000,
      retry_max_ms     INTEGER NOT NULL DEFAULT 10000,
      allowed_redirect_domains TEXT[] NOT NULL DEFAULT '{}',
      active           BOOLEAN NOT NULL DEFAULT true,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS source_fetch_runs (
      id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      source_key            VARCHAR(128) NOT NULL REFERENCES source_registry(source_key),
      started_at            TIMESTAMPTZ NOT NULL,
      completed_at          TIMESTAMPTZ NOT NULL,
      result_state          VARCHAR(32) NOT NULL,
      http_status           INTEGER,
      final_url             TEXT NOT NULL,
      retry_count           INTEGER NOT NULL DEFAULT 0,
      error_class           VARCHAR(64),
      content_hash_candidate VARCHAR(128),
      correlation_id        VARCHAR(128) NOT NULL,
      worker_id             VARCHAR(128) NOT NULL,
      elapsed_ms            DOUBLE PRECISION NOT NULL,
      created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_fetch_runs_source_key ON source_fetch_runs(source_key, started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_fetch_runs_correlation ON source_fetch_runs(correlation_id);
    CREATE INDEX IF NOT EXISTS idx_fetch_runs_result_state ON source_fetch_runs(result_state, started_at DESC);
  `,
  down: `
    DROP TABLE IF EXISTS source_fetch_runs;
    DROP TABLE IF EXISTS source_registry;
  `,
} as const;
