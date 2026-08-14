import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RuleFamily,
  EvidencePosture,
  MissingFieldReason,
  RiskLevel,
  SourceReferenceSchema,
  AuditTraceSchema,
  DeterministicRuleResultSchema,
  RuleContractErrorSchema,
  validateRuleResult,
  isValidRuleResult,
  getRuleResultErrors,
  detectIdentityFieldsInTrace,
} from '../../packages/contracts/src/deterministic-rule.js';
import {
  buildRuleResult,
  buildVerifiedResult,
  buildInsufficientEvidenceResult,
  buildFallbackResult,
  RuleResultValidationError,
} from '../../packages/contracts/src/rule-result-builders.js';
import { IDENTITY_SENSITIVE_FIELDS } from '../../packages/contracts/src/case.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/rules');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Enum serialization
// ---------------------------------------------------------------------------

describe('Deterministic rule enums', () => {
  it('RuleFamily includes all supported families', () => {
    expect(RuleFamily.options).toContain('us_visa_bulletin_matcher');
    expect(RuleFamily.options).toContain('ca_express_entry_matcher');
    expect(RuleFamily.options).toContain('urgency_gate');
    expect(RuleFamily.options).toContain('fallback_reasoner');
  });

  it('EvidencePosture includes all posture states', () => {
    expect(EvidencePosture.options).toContain('verified');
    expect(EvidencePosture.options).toContain('ambiguous');
    expect(EvidencePosture.options).toContain('conflicting');
    expect(EvidencePosture.options).toContain('stale');
    expect(EvidencePosture.options).toContain('absent');
  });

  it('MissingFieldReason includes all reasons', () => {
    expect(MissingFieldReason.options).toContain('not_provided');
    expect(MissingFieldReason.options).toContain('redacted');
    expect(MissingFieldReason.options).toContain('invalid_format');
    expect(MissingFieldReason.options).toContain('out_of_range');
  });

  it('RiskLevel includes all levels', () => {
    expect(RiskLevel.options).toContain('none');
    expect(RiskLevel.options).toContain('low');
    expect(RiskLevel.options).toContain('medium');
    expect(RiskLevel.options).toContain('high');
    expect(RiskLevel.options).toContain('critical');
  });

  it('rejects unknown RuleFamily value', () => {
    expect(RuleFamily.safeParse('unknown_matcher').success).toBe(false);
  });

  it('rejects unknown EvidencePosture value', () => {
    expect(EvidencePosture.safeParse('unknown_posture').success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Source Reference schema
// ---------------------------------------------------------------------------

describe('SourceReference schema', () => {
  it('validates a well-formed source reference', () => {
    const fixture = loadFixture('source-snapshots');
    const snapshots = fixture.snapshots as unknown[];
    for (const snap of snapshots) {
      expect(SourceReferenceSchema.safeParse(snap).success).toBe(true);
    }
  });

  it('rejects source reference without sourceHash', () => {
    const invalid = {
      sourceId: 'test',
      sourceSnapshotId: 'snap-001',
      sourceUrl: 'https://example.com',
      publicationDate: null,
      effectiveDate: null,
      jurisdiction: 'US',
      sourceFamily: 'visa_bulletin',
    };
    expect(SourceReferenceSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects source reference without sourceSnapshotId', () => {
    const invalid = {
      sourceId: 'test',
      sourceHash: 'sha256:abc',
      sourceUrl: 'https://example.com',
      publicationDate: null,
      effectiveDate: null,
      jurisdiction: 'US',
      sourceFamily: 'visa_bulletin',
    };
    expect(SourceReferenceSchema.safeParse(invalid).success).toBe(false);
  });

  it('rejects source reference with invalid URL', () => {
    const invalid = {
      sourceId: 'test',
      sourceSnapshotId: 'snap-001',
      sourceHash: 'sha256:abc',
      sourceUrl: 'not-a-url',
      publicationDate: null,
      effectiveDate: null,
      jurisdiction: 'US',
      sourceFamily: 'visa_bulletin',
    };
    expect(SourceReferenceSchema.safeParse(invalid).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Audit Trace schema
// ---------------------------------------------------------------------------

describe('AuditTrace schema', () => {
  it('validates audit trace from fixture', () => {
    const fixture = loadFixture('us-eb-affected');
    const ruleResult = fixture.ruleResult as Record<string, unknown>;
    expect(AuditTraceSchema.safeParse(ruleResult.auditTrace).success).toBe(true);
  });

  it('rejects audit trace with identity-sensitive field in normalizedInputSummary', () => {
    const invalidTrace = {
      ruleFamily: 'us_visa_bulletin_matcher',
      ruleVersion: '1.0.0',
      normalizedInputSummary: {
        caseType: 'us_employment_based',
        applicantName: 'John Doe',
      },
      sourceSnapshotIds: [],
      missingFields: [],
      decisionPath: ['step1'],
      outcome: 'affected',
      executionDurationMs: 10,
    };
    const result = AuditTraceSchema.safeParse(invalidTrace);
    expect(result.success).toBe(false);
  });

  it('rejects audit trace with negative execution duration', () => {
    const invalid = {
      ruleFamily: 'us_visa_bulletin_matcher',
      ruleVersion: '1.0.0',
      normalizedInputSummary: { caseType: 'us_employment_based' },
      sourceSnapshotIds: [],
      missingFields: [],
      decisionPath: ['step1'],
      outcome: 'affected',
      executionDurationMs: -1,
    };
    expect(AuditTraceSchema.safeParse(invalid).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// DeterministicRuleResult schema — fixture validation
// ---------------------------------------------------------------------------

describe('DeterministicRuleResult schema — fixtures', () => {
  it('US EB affected fixture passes validation', () => {
    const fixture = loadFixture('us-eb-affected');
    const result = DeterministicRuleResultSchema.safeParse(fixture.ruleResult);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('US EB not-affected fixture passes validation', () => {
    const fixture = loadFixture('us-eb-not-affected');
    const result = DeterministicRuleResultSchema.safeParse(fixture.ruleResult);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('CA EE affected fixture passes validation', () => {
    const fixture = loadFixture('ca-ee-affected');
    const result = DeterministicRuleResultSchema.safeParse(fixture.ruleResult);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('missing-fields fixture passes validation', () => {
    const fixture = loadFixture('missing-fields');
    const result = DeterministicRuleResultSchema.safeParse(fixture.ruleResult);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('conflicting-sources fixture passes validation', () => {
    const fixture = loadFixture('conflicting-sources');
    const result = DeterministicRuleResultSchema.safeParse(fixture.ruleResult);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('fallback fixture passes validation', () => {
    const fixture = loadFixture('fallback-provider-unavailable');
    const result = DeterministicRuleResultSchema.safeParse(fixture.ruleResult);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// DeterministicRuleResult — constraint enforcement
// ---------------------------------------------------------------------------

describe('DeterministicRuleResult — constraint enforcement', () => {
  it('rejects verified evidence posture with zero source references', () => {
    const fixture = loadFixture('us-eb-affected');
    const data = { ...(fixture.ruleResult as Record<string, unknown>), sourceReferences: [] };
    const result = DeterministicRuleResultSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('rejects not_enough_verified_information with verified evidence posture', () => {
    const fixture = loadFixture('missing-fields');
    const data = { ...(fixture.ruleResult as Record<string, unknown>), evidencePosture: 'verified' };
    const result = DeterministicRuleResultSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('rejects gated urgency without rationale', () => {
    const fixture = loadFixture('us-eb-affected');
    const data = {
      ...(fixture.ruleResult as Record<string, unknown>),
      urgency: 'urgent_review',
      urgencyRationale: null,
    };
    const result = DeterministicRuleResultSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('rejects fallback outcome with none fallback status', () => {
    const fixture = loadFixture('fallback-provider-unavailable');
    const data = {
      ...(fixture.ruleResult as Record<string, unknown>),
      fallbackStatus: 'none',
      fallbackReason: null,
    };
    const result = DeterministicRuleResultSchema.safeParse(data);
    expect(result.success).toBe(false);
  });

  it('rejects non-none fallback status without fallback reason', () => {
    const fixture = loadFixture('fallback-provider-unavailable');
    const data = {
      ...(fixture.ruleResult as Record<string, unknown>),
      fallbackReason: null,
    };
    const result = DeterministicRuleResultSchema.safeParse(data);
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

describe('Validation helpers', () => {
  it('validateRuleResult returns parsed result for valid data', () => {
    const fixture = loadFixture('us-eb-affected');
    const result = validateRuleResult(fixture.ruleResult);
    expect(result.outcome).toBe('affected');
    expect(result.ruleFamily).toBe('us_visa_bulletin_matcher');
  });

  it('validateRuleResult throws for invalid data', () => {
    expect(() => validateRuleResult({})).toThrow();
  });

  it('isValidRuleResult returns true for valid fixture', () => {
    const fixture = loadFixture('ca-ee-affected');
    expect(isValidRuleResult(fixture.ruleResult)).toBe(true);
  });

  it('isValidRuleResult returns false for invalid data', () => {
    expect(isValidRuleResult({ outcome: 'invalid' })).toBe(false);
  });

  it('getRuleResultErrors returns empty array for valid data', () => {
    const fixture = loadFixture('us-eb-not-affected');
    expect(getRuleResultErrors(fixture.ruleResult)).toEqual([]);
  });

  it('getRuleResultErrors returns error descriptions for invalid data', () => {
    const errors = getRuleResultErrors({});
    expect(errors.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Identity field detection in audit traces
// ---------------------------------------------------------------------------

describe('Identity field detection in audit traces', () => {
  it('detects no identity fields in clean fixtures', () => {
    const fixture = loadFixture('us-eb-affected');
    const ruleResult = fixture.ruleResult as Record<string, unknown>;
    const trace = ruleResult.auditTrace as Record<string, unknown>;
    const summary = trace.normalizedInputSummary as Record<string, unknown>;
    expect(detectIdentityFieldsInTrace(summary)).toEqual([]);
  });

  it('detects identity fields when present', () => {
    const tainted = {
      caseType: 'us_employment_based',
      applicantName: 'John Doe',
      employer: 'Acme Corp',
      passportNumber: 'AB1234567',
    };
    const violations = detectIdentityFieldsInTrace(tainted);
    expect(violations).toContain('applicantName');
    expect(violations).toContain('employer');
    expect(violations).toContain('passportNumber');
  });

  it('no fixture contains identity-sensitive fields in normalizedInputSummary', () => {
    const fixtureNames = [
      'us-eb-affected',
      'us-eb-not-affected',
      'ca-ee-affected',
      'missing-fields',
      'conflicting-sources',
      'fallback-provider-unavailable',
    ];
    for (const name of fixtureNames) {
      const fixture = loadFixture(name);
      const ruleResult = fixture.ruleResult as Record<string, unknown>;
      const trace = ruleResult.auditTrace as Record<string, unknown>;
      const summary = trace.normalizedInputSummary as Record<string, unknown>;
      const violations = detectIdentityFieldsInTrace(summary);
      expect(violations, `Fixture ${name} contains identity fields: ${violations.join(', ')}`).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// RuleContractError schema
// ---------------------------------------------------------------------------

describe('RuleContractError schema', () => {
  it('validates a well-formed contract error', () => {
    const err = {
      errorCode: 'missing_source_reference',
      message: 'Verified results require at least one source reference',
      ruleFamily: 'us_visa_bulletin_matcher',
    };
    expect(RuleContractErrorSchema.safeParse(err).success).toBe(true);
  });

  it('rejects unknown error code', () => {
    const err = {
      errorCode: 'unknown_error',
      message: 'some message',
    };
    expect(RuleContractErrorSchema.safeParse(err).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Result builders
// ---------------------------------------------------------------------------

describe('Result builders', () => {
  const baseInput = {
    ruleFamily: 'us_visa_bulletin_matcher' as const,
    ruleVersion: '1.0.0',
    caseType: 'us_employment_based' as const,
    riskLevel: 'none' as const,
    urgency: 'none' as const,
    urgencyRationale: null,
    fallbackStatus: 'none' as const,
    fallbackReason: null,
    requiredFieldsChecked: ['caseType', 'preferenceCategory'],
    missingFields: [],
    summary: 'Test result summary',
    decisionPath: ['step1', 'step2'],
    normalizedInputSummary: { caseType: 'us_employment_based' },
    executionDurationMs: 10,
    correlationId: '11111111-2222-3333-4444-555555555555',
  };

  const sampleSource = {
    sourceId: 'dos-visa-bulletin',
    sourceSnapshotId: 'vb-snap-001',
    sourceHash: 'sha256:abc',
    sourceUrl: 'https://travel.state.gov/visa-bulletin',
    publicationDate: '2026-08-10T00:00:00Z',
    effectiveDate: '2026-09-01T00:00:00Z',
    jurisdiction: 'US' as const,
    sourceFamily: 'visa_bulletin',
  };

  it('buildRuleResult creates a valid result', () => {
    const result = buildRuleResult({
      ...baseInput,
      outcome: 'not_affected',
      evidencePosture: 'verified',
      sourceReferences: [sampleSource],
    });
    expect(result.outcome).toBe('not_affected');
    expect(result.correlationId).toBe('11111111-2222-3333-4444-555555555555');
  });

  it('buildVerifiedResult enforces source references', () => {
    expect(() =>
      buildVerifiedResult({
        ...baseInput,
        outcome: 'affected',
        sourceReferences: [] as unknown as [typeof sampleSource],
      }),
    ).toThrow(RuleResultValidationError);
  });

  it('buildVerifiedResult creates valid verified result', () => {
    const result = buildVerifiedResult({
      ...baseInput,
      outcome: 'affected',
      sourceReferences: [sampleSource],
    });
    expect(result.evidencePosture).toBe('verified');
    expect(result.sourceReferences.length).toBe(1);
  });

  it('buildInsufficientEvidenceResult creates not_enough_verified_information', () => {
    const result = buildInsufficientEvidenceResult({
      ...baseInput,
      evidencePosture: 'absent',
      sourceReferences: [],
      missingFields: [{ fieldName: 'priorityDate', reason: 'not_provided' }],
    });
    expect(result.outcome).toBe('not_enough_verified_information');
    expect(result.missingFields.length).toBe(1);
  });

  it('buildFallbackResult creates fallback outcome', () => {
    const result = buildFallbackResult({
      ...baseInput,
      evidencePosture: 'absent',
      sourceReferences: [],
      fallbackStatus: 'provider_unavailable',
      fallbackReason: 'Provider timed out',
    });
    expect(result.outcome).toBe('fallback');
    expect(result.fallbackStatus).toBe('provider_unavailable');
  });

  it('buildRuleResult auto-generates correlationId when not provided', () => {
    const { correlationId: _, ...inputWithoutCorrelation } = baseInput;
    const result = buildRuleResult({
      ...inputWithoutCorrelation,
      outcome: 'not_affected',
      evidencePosture: 'verified',
      sourceReferences: [sampleSource],
    });
    expect(result.correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});
