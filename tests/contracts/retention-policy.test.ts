import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RetentionPolicyMatrixSchema,
  RetentionPolicyEntrySchema,
  RedactionAuditRecordSchema,
  ARTIFACT_CLASSES,
  validateRetentionPolicies,
  findRetentionPolicy,
  findMissingRetentionClasses,
  isExpiryBlockedByLegalHold,
} from '../../packages/contracts/src/retention.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const configDir = resolve(__dirname, '../../config');
const fixturesDir = resolve(__dirname, '../fixtures/privacy');

function loadRetentionConfig(): unknown {
  return JSON.parse(readFileSync(resolve(configDir, 'retention-policies.json'), 'utf8'));
}

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Retention Policy Matrix Validation
// ---------------------------------------------------------------------------

describe('Retention Policy Matrix — schema validation', () => {
  it('retention-policies.json passes schema validation', () => {
    const data = loadRetentionConfig();
    const result = RetentionPolicyMatrixSchema.safeParse(data);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('retention matrix covers all known artifact classes', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    const missing = findMissingRetentionClasses(matrix);
    expect(missing, `Missing retention classes: ${missing.join(', ')}`).toEqual([]);
  });

  it('every policy entry has a positive retention duration', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    for (const policy of matrix.policies) {
      expect(policy.defaultRetentionDays).toBeGreaterThan(0);
    }
  });

  it('every audit-required policy has a review cadence', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    for (const policy of matrix.policies) {
      if (policy.auditRequired) {
        expect(policy.reviewCadence.length).toBeGreaterThan(0);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Retention Policy Lookup
// ---------------------------------------------------------------------------

describe('Retention policy lookup', () => {
  it('finds retention policy for case_record', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    const policy = findRetentionPolicy(matrix, 'case_record');
    expect(policy).not.toBeNull();
    expect(policy!.owner).toBe('case-management');
    expect(policy!.legalHoldSupported).toBe(true);
  });

  it('finds retention policy for provider_payload_audit', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    const policy = findRetentionPolicy(matrix, 'provider_payload_audit');
    expect(policy).not.toBeNull();
    expect(policy!.defaultRetentionDays).toBe(90);
  });

  it('returns null for unknown artifact class', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    expect(findRetentionPolicy(matrix, 'unknown_class')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Missing Retention Class Detection
// ---------------------------------------------------------------------------

describe('Missing retention class detection', () => {
  it('detects missing artifact class when policy is removed', () => {
    const data = loadRetentionConfig() as Record<string, unknown>;
    const policies = (data.policies as unknown[]).slice(1); // remove first
    const matrix = validateRetentionPolicies({ ...data, policies });
    const missing = findMissingRetentionClasses(matrix);
    expect(missing.length).toBeGreaterThan(0);
  });

  it('reports no missing classes for complete matrix', () => {
    const matrix = validateRetentionPolicies(loadRetentionConfig());
    expect(findMissingRetentionClasses(matrix)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Retention Policy Entry Validation
// ---------------------------------------------------------------------------

describe('RetentionPolicyEntry — invalid entries', () => {
  it('rejects entry with missing artifact class', () => {
    const invalid = {
      artifactClass: '',
      owner: 'test',
      defaultRetentionDays: 30,
      deletionMode: 'hard_delete',
      exportEligible: false,
      legalHoldSupported: false,
      auditRequired: false,
      reviewCadence: 'monthly',
    };
    expect(RetentionPolicyEntrySchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects entry with zero retention days', () => {
    const invalid = {
      artifactClass: 'case_record',
      owner: 'test',
      defaultRetentionDays: 0,
      deletionMode: 'hard_delete',
      exportEligible: false,
      legalHoldSupported: false,
      auditRequired: false,
      reviewCadence: 'monthly',
    };
    expect(RetentionPolicyEntrySchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects entry with invalid deletion mode', () => {
    const invalid = {
      artifactClass: 'case_record',
      owner: 'test',
      defaultRetentionDays: 30,
      deletionMode: 'purge',
      exportEligible: false,
      legalHoldSupported: false,
      auditRequired: false,
      reviewCadence: 'monthly',
    };
    expect(RetentionPolicyEntrySchema.safeParse(invalid).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Redaction Audit Record
// ---------------------------------------------------------------------------

describe('Redaction audit record', () => {
  it('valid redaction audit record passes schema validation', () => {
    const data = loadFixture('redaction-audit-record');
    const result = RedactionAuditRecordSchema.safeParse(data.record);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('legal-hold record passes validation', () => {
    const data = loadFixture('redaction-audit-record');
    const result = RedactionAuditRecordSchema.safeParse(data.legalHoldRecord);
    expect(result.success).toBe(true);
  });

  it('expiry is blocked when legal hold is active', () => {
    const data = loadFixture('redaction-audit-record');
    const record = RedactionAuditRecordSchema.parse(data.legalHoldRecord);
    expect(isExpiryBlockedByLegalHold(record)).toBe(true);
  });

  it('expiry is not blocked when legal hold is inactive', () => {
    const data = loadFixture('redaction-audit-record');
    const record = RedactionAuditRecordSchema.parse(data.record);
    expect(isExpiryBlockedByLegalHold(record)).toBe(false);
  });
});
