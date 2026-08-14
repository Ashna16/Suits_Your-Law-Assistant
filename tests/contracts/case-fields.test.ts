import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UsEmploymentBasedCaseSchema,
  CaExpressEntryCaseSchema,
  CaseProfileSchema,
  RawCaseRecordSchema,
  IdentityFieldsSchema,
  IDENTITY_SENSITIVE_FIELDS,
  US_EB_REQUIRED_MATCH_FIELDS,
  CA_EE_REQUIRED_MATCH_FIELDS,
  validateUsEbCase,
  validateCaEeCase,
  validateCaseProfile,
  getUsEbProjectionFields,
  getCaEeProjectionFields,
} from '../../packages/contracts/src/case.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/cases');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// U.S. Employment-Based Case Validation
// ---------------------------------------------------------------------------

describe('UsEmploymentBasedCase — schema validation', () => {
  it('complete US EB case passes schema validation', () => {
    const data = loadFixture('us-eb-complete');
    const result = UsEmploymentBasedCaseSchema.safeParse(data.profile);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('rejects US EB case with missing preference category', () => {
    const data = loadFixture('us-eb-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, preferenceCategory: undefined };
    expect(UsEmploymentBasedCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects US EB case with invalid preference category', () => {
    const data = loadFixture('us-eb-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, preferenceCategory: 'EB-6' };
    expect(UsEmploymentBasedCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects US EB case with invalid priority date format', () => {
    const data = loadFixture('us-eb-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, priorityDate: '03/01/2015' };
    expect(UsEmploymentBasedCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects US EB case with invalid chargeability country', () => {
    const data = loadFixture('us-eb-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, chargeabilityCountry: 'BRAZIL' };
    expect(UsEmploymentBasedCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('accepts US EB case with null optional fields', () => {
    const profile = {
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-1',
      chargeabilityCountry: 'ALL_OTHER',
      priorityDate: '2020-01-01',
      caseStatus: 'pending',
      chartUseContext: null,
    };
    expect(UsEmploymentBasedCaseSchema.safeParse(profile).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Canadian Express Entry Case Validation
// ---------------------------------------------------------------------------

describe('CaExpressEntryCase — schema validation', () => {
  it('complete CA Express Entry case passes schema validation', () => {
    const data = loadFixture('ca-express-entry-complete');
    const result = CaExpressEntryCaseSchema.safeParse(data.profile);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('rejects CA case with CRS score below 0', () => {
    const data = loadFixture('ca-express-entry-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, crsScore: -1 };
    expect(CaExpressEntryCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects CA case with CRS score above 1200', () => {
    const data = loadFixture('ca-express-entry-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, crsScore: 1201 };
    expect(CaExpressEntryCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects CA case with non-integer CRS score', () => {
    const data = loadFixture('ca-express-entry-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, crsScore: 475.5 };
    expect(CaExpressEntryCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects CA case with invalid programme', () => {
    const data = loadFixture('ca-express-entry-complete');
    const profile = data.profile as Record<string, unknown>;
    const invalid = { ...profile, programme: 'provincial_nominee' };
    expect(CaExpressEntryCaseSchema.safeParse(invalid).success).toBe(false);
  });

  it('accepts CA case with edge CRS scores (0 and 1200)', () => {
    const data = loadFixture('ca-express-entry-complete');
    const profile = data.profile as Record<string, unknown>;
    expect(CaExpressEntryCaseSchema.safeParse({ ...profile, crsScore: 0 }).success).toBe(true);
    expect(CaExpressEntryCaseSchema.safeParse({ ...profile, crsScore: 1200 }).success).toBe(true);
  });

  it('accepts CA case with null optional fields', () => {
    const profile = {
      caseType: 'ca_express_entry',
      programme: 'canadian_experience_class',
      crsScore: 500,
      categoryEligibility: ['none'],
      drawType: null,
      profileStatus: 'active',
      profileSubmittedAt: null,
    };
    expect(CaExpressEntryCaseSchema.safeParse(profile).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Discriminated Union
// ---------------------------------------------------------------------------

describe('CaseProfile — discriminated union', () => {
  it('discriminates US EB case correctly', () => {
    const data = loadFixture('us-eb-complete');
    const result = CaseProfileSchema.safeParse(data.profile);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.caseType).toBe('us_employment_based');
    }
  });

  it('discriminates CA EE case correctly', () => {
    const data = loadFixture('ca-express-entry-complete');
    const result = CaseProfileSchema.safeParse(data.profile);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.caseType).toBe('ca_express_entry');
    }
  });

  it('rejects unsupported case type', () => {
    const invalid = { caseType: 'uk_tier2', programme: 'skilled_worker' };
    expect(CaseProfileSchema.safeParse(invalid).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Raw Case Record
// ---------------------------------------------------------------------------

describe('RawCaseRecord — schema validation', () => {
  it('complete US EB raw record passes validation', () => {
    const data = loadFixture('us-eb-complete');
    const result = RawCaseRecordSchema.safeParse(data.rawRecord);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('complete CA EE raw record passes validation', () => {
    const data = loadFixture('ca-express-entry-complete');
    const result = RawCaseRecordSchema.safeParse(data.rawRecord);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('identity-heavy raw case passes validation', () => {
    const data = loadFixture('identity-heavy-raw-case');
    const result = RawCaseRecordSchema.safeParse(data.rawRecord);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Identity-Sensitive Field Classification
// ---------------------------------------------------------------------------

describe('Identity-sensitive field classification', () => {
  it('IDENTITY_SENSITIVE_FIELDS includes all required sensitive fields', () => {
    const required = [
      'applicantName', 'employer', 'role', 'receiptNumber',
      'passportNumber', 'aNumber', 'socialSecurityNumber',
    ];
    for (const field of required) {
      expect(IDENTITY_SENSITIVE_FIELDS).toContain(field);
    }
  });

  it('identity fields schema validates the identity-heavy fixture', () => {
    const data = loadFixture('identity-heavy-raw-case');
    const rawRecord = data.rawRecord as Record<string, unknown>;
    const result = IdentityFieldsSchema.safeParse(rawRecord.identityFields);
    expect(result.success).toBe(true);
  });

  it('projection-allowed fields do not overlap with identity-sensitive fields', () => {
    const usProjection = getUsEbProjectionFields();
    const caProjection = getCaEeProjectionFields();
    const allProjection = [...usProjection, ...caProjection];
    for (const field of allProjection) {
      expect(IDENTITY_SENSITIVE_FIELDS as readonly string[]).not.toContain(field);
    }
  });
});

// ---------------------------------------------------------------------------
// Case Validation Helpers
// ---------------------------------------------------------------------------

describe('validateUsEbCase — missing fields', () => {
  it('returns valid for a complete US EB case', () => {
    const data = loadFixture('us-eb-complete');
    const result = validateUsEbCase(data.profile as Record<string, unknown>);
    expect(result.validationStatus).toBe('valid');
    expect(result.matchReady).toBe(true);
    expect(result.missingRequiredFields).toEqual([]);
    expect(result.safeFailureReason).toBeNull();
  });

  it('detects missing chargeability country', () => {
    const data = loadFixture('us-eb-incomplete');
    const result = validateUsEbCase(data.profile as Record<string, unknown>);
    expect(result.validationStatus).toBe('missing_required_fields');
    expect(result.matchReady).toBe(false);
    expect(result.missingRequiredFields).toContain('chargeabilityCountry');
    expect(result.safeFailureReason).toContain('chargeabilityCountry is required');
  });

  it('US case with priority date but no chargeability must not match', () => {
    const profile = {
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      chargeabilityCountry: null,
      priorityDate: '2015-03-01',
      caseStatus: 'pending',
    };
    const result = validateUsEbCase(profile as unknown as Record<string, unknown>);
    expect(result.matchReady).toBe(false);
    expect(result.missingRequiredFields).toContain('chargeabilityCountry');
  });

  it('detects invalid priority date format', () => {
    const profile = {
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      chargeabilityCountry: 'INDIA',
      priorityDate: 'March 1, 2015',
      caseStatus: 'pending',
    };
    const result = validateUsEbCase(profile as Record<string, unknown>);
    expect(result.validationStatus).toBe('invalid_fields');
    expect(result.matchReady).toBe(false);
    expect(result.invalidFields.some(f => f.field === 'priorityDate')).toBe(true);
  });
});

describe('validateCaEeCase — missing fields', () => {
  it('returns valid for a complete CA EE case', () => {
    const data = loadFixture('ca-express-entry-complete');
    const result = validateCaEeCase(data.profile as Record<string, unknown>);
    expect(result.validationStatus).toBe('valid');
    expect(result.matchReady).toBe(true);
    expect(result.missingRequiredFields).toEqual([]);
  });

  it('detects missing category eligibility for category-based draw', () => {
    const data = loadFixture('ca-express-entry-incomplete');
    const result = validateCaEeCase(data.profile as Record<string, unknown>);
    expect(result.validationStatus).toBe('missing_required_fields');
    expect(result.matchReady).toBe(false);
    expect(result.missingRequiredFields).toContain('categoryEligibility');
  });

  it('detects invalid CRS score', () => {
    const profile = {
      caseType: 'ca_express_entry',
      programme: 'federal_skilled_worker',
      crsScore: 1500,
      categoryEligibility: ['none'],
      drawType: 'general',
      profileStatus: 'active',
    };
    const result = validateCaEeCase(profile as Record<string, unknown>);
    expect(result.validationStatus).toBe('invalid_fields');
    expect(result.matchReady).toBe(false);
    expect(result.invalidFields.some(f => f.field === 'crsScore')).toBe(true);
  });

  it('CA case with CRS but no category eligibility for category draw fails', () => {
    const profile = {
      caseType: 'ca_express_entry',
      programme: 'federal_skilled_worker',
      crsScore: 475,
      categoryEligibility: [],
      drawType: 'category_based',
      profileStatus: 'active',
    };
    const result = validateCaEeCase(profile as Record<string, unknown>);
    expect(result.matchReady).toBe(false);
  });
});

describe('validateCaseProfile — dispatch', () => {
  it('dispatches to US EB validator', () => {
    const data = loadFixture('us-eb-complete');
    const result = validateCaseProfile(data.profile as Record<string, unknown>);
    expect(result.caseType).toBe('us_employment_based');
    expect(result.matchReady).toBe(true);
  });

  it('dispatches to CA EE validator', () => {
    const data = loadFixture('ca-express-entry-complete');
    const result = validateCaseProfile(data.profile as Record<string, unknown>);
    expect(result.caseType).toBe('ca_express_entry');
    expect(result.matchReady).toBe(true);
  });

  it('rejects unsupported case type', () => {
    const result = validateCaseProfile({ caseType: 'uk_tier2' });
    expect(result.matchReady).toBe(false);
    expect(result.safeFailureReason).toContain('Unsupported case type');
  });
});

// ---------------------------------------------------------------------------
// Required match fields arrays
// ---------------------------------------------------------------------------

describe('Required match field constants', () => {
  it('US EB required fields include the four match-critical fields', () => {
    expect(US_EB_REQUIRED_MATCH_FIELDS).toContain('preferenceCategory');
    expect(US_EB_REQUIRED_MATCH_FIELDS).toContain('chargeabilityCountry');
    expect(US_EB_REQUIRED_MATCH_FIELDS).toContain('priorityDate');
    expect(US_EB_REQUIRED_MATCH_FIELDS).toContain('caseStatus');
  });

  it('CA EE required fields include the three match-critical fields', () => {
    expect(CA_EE_REQUIRED_MATCH_FIELDS).toContain('programme');
    expect(CA_EE_REQUIRED_MATCH_FIELDS).toContain('crsScore');
    expect(CA_EE_REQUIRED_MATCH_FIELDS).toContain('profileStatus');
  });
});
