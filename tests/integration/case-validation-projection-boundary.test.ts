import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CaseProfileSchema,
  RawCaseRecordSchema,
  validateCaseProfile,
  IDENTITY_SENSITIVE_FIELDS,
} from '../../packages/contracts/src/case.js';
import {
  buildRedactedProjection,
  buildRedactedProjectionFromRecord,
  validateProjection,
  detectIdentityFields,
  detectIdentityInFreeText,
  isIdentitySensitiveField,
  getProjectionAllowlist,
} from '../../packages/contracts/src/privacy-projection.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/cases');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Integration: case validation and privacy projection use the same contract
// ---------------------------------------------------------------------------

describe('Integration — case validation and projection boundary', () => {
  it('validated US EB case produces a projection with only allowlisted fields', () => {
    const data = loadFixture('us-eb-complete');
    const profile = CaseProfileSchema.parse(data.profile);
    const validation = validateCaseProfile(data.profile as Record<string, unknown>);
    expect(validation.matchReady).toBe(true);

    const projection = buildRedactedProjection(profile);
    expect(projection.projectionValid).toBe(true);

    // All projected fields must be in the allowlist
    const allowlist = validation.projectionAllowedFields;
    for (const key of Object.keys(projection.projectedFields)) {
      expect(allowlist).toContain(key);
    }

    // No identity fields in projection
    for (const key of Object.keys(projection.projectedFields)) {
      expect(isIdentitySensitiveField(key)).toBe(false);
    }
  });

  it('validated CA EE case produces a projection with only allowlisted fields', () => {
    const data = loadFixture('ca-express-entry-complete');
    const profile = CaseProfileSchema.parse(data.profile);
    const validation = validateCaseProfile(data.profile as Record<string, unknown>);
    expect(validation.matchReady).toBe(true);

    const projection = buildRedactedProjection(profile);
    expect(projection.projectionValid).toBe(true);

    const allowlist = validation.projectionAllowedFields;
    for (const key of Object.keys(projection.projectedFields)) {
      expect(allowlist).toContain(key);
    }
  });

  it('raw record with identity fields produces a projection that strips all identity data', () => {
    const data = loadFixture('identity-heavy-raw-case');
    const rawRecord = RawCaseRecordSchema.parse(data.rawRecord);

    const projection = buildRedactedProjectionFromRecord(rawRecord);
    expect(projection.projectionValid).toBe(true);
    expect(projection.redactedFieldCount).toBeGreaterThan(0);

    // Validate no identity fields leaked
    const validationResult = validateProjection(projection.projectedFields as Record<string, unknown>);
    expect(validationResult.valid).toBe(true);
    expect(validationResult.blockedFields).toEqual([]);
  });

  it('identity-sensitive fields are detected and blocked from projections', () => {
    const data = loadFixture('identity-heavy-raw-case');
    const rawRecord = data.rawRecord as Record<string, unknown>;
    const identityFields = rawRecord.identityFields as Record<string, unknown>;

    const detected = detectIdentityFields(identityFields);
    expect(detected.length).toBeGreaterThan(0);
    expect(detected).toContain('applicantName');
    expect(detected).toContain('employer');
    expect(detected).toContain('receiptNumber');
  });

  it('free-text notes containing receipt numbers are detected', () => {
    const data = loadFixture('identity-heavy-raw-case');
    const rawRecord = data.rawRecord as Record<string, unknown>;
    const profile = rawRecord.profile as Record<string, unknown>;

    const freeTextBlocked = detectIdentityInFreeText(profile);
    expect(freeTextBlocked.length).toBeGreaterThan(0);
  });

  it('projection allowlist for US EB and CA EE contain no identity-sensitive fields', () => {
    const usAllowlist = getProjectionAllowlist('us_employment_based');
    const caAllowlist = getProjectionAllowlist('ca_express_entry');

    for (const field of [...usAllowlist, ...caAllowlist]) {
      expect(
        (IDENTITY_SENSITIVE_FIELDS as readonly string[]).includes(field),
        `${field} should not be in IDENTITY_SENSITIVE_FIELDS`,
      ).toBe(false);
    }
  });

  it('validation result projectionAllowedFields matches projection allowlist', () => {
    const usValidation = validateCaseProfile({
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      chargeabilityCountry: 'INDIA',
      priorityDate: '2015-03-01',
      caseStatus: 'pending',
    });
    expect(usValidation.projectionAllowedFields).toEqual(getProjectionAllowlist('us_employment_based'));

    const caValidation = validateCaseProfile({
      caseType: 'ca_express_entry',
      programme: 'federal_skilled_worker',
      crsScore: 475,
      profileStatus: 'active',
    });
    expect(caValidation.projectionAllowedFields).toEqual(getProjectionAllowlist('ca_express_entry'));
  });

  it('ambiguous date format is rejected by schema validation', () => {
    const profile = {
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      chargeabilityCountry: 'INDIA',
      priorityDate: '01-MAR-2015',
      caseStatus: 'pending',
      chartUseContext: null,
    };
    const result = CaseProfileSchema.safeParse(profile);
    expect(result.success).toBe(false);
  });

  it('incomplete case validation produces safe failure reason mappable to verdict', () => {
    const data = loadFixture('us-eb-incomplete');
    const result = validateCaseProfile(data.profile as Record<string, unknown>);
    expect(result.matchReady).toBe(false);
    expect(result.safeFailureReason).not.toBeNull();
    expect(result.safeFailureReason).toContain('required');
  });
});
