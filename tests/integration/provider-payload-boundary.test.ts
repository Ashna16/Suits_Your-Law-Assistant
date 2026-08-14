import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CaseProfileSchema,
  RawCaseRecordSchema,
  validateCaseProfile,
} from '../../packages/contracts/src/case.js';
import {
  buildRedactedProjection,
  buildRedactedProjectionFromRecord,
  validateProjection,
} from '../../packages/contracts/src/privacy-projection.js';
import {
  validateProviderBoundaryPolicy,
  validateProviderPayload,
} from '../../packages/contracts/src/provider-boundary.js';
import {
  validateRetentionPolicies,
  findRetentionPolicy,
  findMissingRetentionClasses,
} from '../../packages/contracts/src/retention.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const configDir = resolve(__dirname, '../../config');
const caseFixturesDir = resolve(__dirname, '../fixtures/cases');

function loadProviderPolicy() {
  return validateProviderBoundaryPolicy(
    JSON.parse(readFileSync(resolve(configDir, 'provider-boundary-policy.json'), 'utf8')),
  );
}

function loadRetentionMatrix() {
  return validateRetentionPolicies(
    JSON.parse(readFileSync(resolve(configDir, 'retention-policies.json'), 'utf8')),
  );
}

function loadCaseFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(caseFixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Integration: provider payload boundary with case validation + projection
// ---------------------------------------------------------------------------

describe('Integration — provider payload boundary', () => {
  it('complete US EB case → redacted projection → provider boundary passes', () => {
    const policy = loadProviderPolicy();
    const data = loadCaseFixture('us-eb-complete');
    const profile = CaseProfileSchema.parse(data.profile);

    // Validate case
    const validation = validateCaseProfile(data.profile as Record<string, unknown>);
    expect(validation.matchReady).toBe(true);

    // Build redacted projection
    const projection = buildRedactedProjection(profile);
    expect(projection.projectionValid).toBe(true);

    // Validate projection for privacy
    const privacyResult = validateProjection(projection.projectedFields as Record<string, unknown>);
    expect(privacyResult.valid).toBe(true);

    // Validate against provider boundary
    const boundaryResult = validateProviderPayload(
      policy,
      projection.projectedFields as Record<string, unknown>,
      profile.caseType,
    );
    expect(boundaryResult.allowed).toBe(true);
    expect(boundaryResult.blockedReasons).toEqual([]);
  });

  it('complete CA EE case → redacted projection → provider boundary passes', () => {
    const policy = loadProviderPolicy();
    const data = loadCaseFixture('ca-express-entry-complete');
    const profile = CaseProfileSchema.parse(data.profile);

    const projection = buildRedactedProjection(profile);
    const boundaryResult = validateProviderPayload(
      policy,
      projection.projectedFields as Record<string, unknown>,
      profile.caseType,
    );
    expect(boundaryResult.allowed).toBe(true);
  });

  it('identity-heavy raw record → projection strips identity → provider boundary passes', () => {
    const policy = loadProviderPolicy();
    const data = loadCaseFixture('identity-heavy-raw-case');
    const record = RawCaseRecordSchema.parse(data.rawRecord);

    const projection = buildRedactedProjectionFromRecord(record);
    expect(projection.redactedFieldCount).toBeGreaterThan(0);

    const boundaryResult = validateProviderPayload(
      policy,
      projection.projectedFields as Record<string, unknown>,
      record.profile.caseType,
    );
    expect(boundaryResult.allowed).toBe(true);
  });

  it('raw identity fields sent directly to provider boundary are blocked', () => {
    const policy = loadProviderPolicy();
    const data = loadCaseFixture('identity-heavy-raw-case');
    const rawRecord = data.rawRecord as Record<string, unknown>;
    const identityFields = rawRecord.identityFields as Record<string, unknown>;

    // Simulate sending identity fields directly — must be blocked
    const result = validateProviderPayload(policy, identityFields, 'us_employment_based');
    expect(result.allowed).toBe(false);
    expect(result.detectedSensitiveCategories.length).toBeGreaterThan(0);
  });

  it('retention matrix covers all artifact classes used in provider audit trail', () => {
    const matrix = loadRetentionMatrix();
    const missing = findMissingRetentionClasses(matrix);
    expect(missing).toEqual([]);

    // Provider payload audits have a retention policy
    const payloadPolicy = findRetentionPolicy(matrix, 'provider_payload_audit');
    expect(payloadPolicy).not.toBeNull();
    expect(payloadPolicy!.auditRequired).toBe(true);
  });

  it('provider boundary policy allowlist matches case validation projection fields', () => {
    const policy = loadProviderPolicy();

    // US EB
    const usValidation = validateCaseProfile({
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      chargeabilityCountry: 'INDIA',
      priorityDate: '2015-03-01',
      caseStatus: 'pending',
    });
    expect(usValidation.projectionAllowedFields.sort()).toEqual(
      policy.allowedProjectionFields.us_employment_based.sort(),
    );

    // CA EE
    const caValidation = validateCaseProfile({
      caseType: 'ca_express_entry',
      programme: 'federal_skilled_worker',
      crsScore: 475,
      profileStatus: 'active',
    });
    expect(caValidation.projectionAllowedFields.sort()).toEqual(
      policy.allowedProjectionFields.ca_express_entry.sort(),
    );
  });
});
