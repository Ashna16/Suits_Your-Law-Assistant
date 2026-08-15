import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DeterministicRuleResultSchema,
  validateRuleResult,
  SourceReferenceSchema,
  AuditTraceSchema,
  detectIdentityFieldsInTrace,
} from '../../packages/contracts/src/deterministic-rule.js';
import {
  buildRuleResult,
  buildVerifiedResult,
  buildInsufficientEvidenceResult,
  buildFallbackResult,
} from '../../packages/contracts/src/rule-result-builders.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/rules');

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Integration: mock orchestrator produces, serializes, deserializes results
// ---------------------------------------------------------------------------

describe('Integration — mock orchestrator round-trip', () => {
  it('US EB affected result survives serialize → deserialize → validate', () => {
    const fixture = loadFixture('us-eb-affected');
    const original = validateRuleResult(fixture.ruleResult);

    // Simulate serialization (e.g., sending over the wire)
    const serialized = JSON.stringify(original);
    const deserialized = JSON.parse(serialized);

    // Validate deserialized copy
    const restored = validateRuleResult(deserialized);
    expect(restored.outcome).toBe(original.outcome);
    expect(restored.ruleFamily).toBe(original.ruleFamily);
    expect(restored.sourceReferences).toEqual(original.sourceReferences);
    expect(restored.auditTrace.decisionPath).toEqual(original.auditTrace.decisionPath);
    expect(restored.auditTrace.sourceSnapshotIds).toEqual(original.auditTrace.sourceSnapshotIds);
    expect(restored.missingFields).toEqual(original.missingFields);
    expect(restored.correlationId).toBe(original.correlationId);
  });

  it('CA EE affected result survives round-trip without metadata loss', () => {
    const fixture = loadFixture('ca-ee-affected');
    const original = validateRuleResult(fixture.ruleResult);
    const restored = validateRuleResult(JSON.parse(JSON.stringify(original)));

    expect(restored.evidencePosture).toBe(original.evidencePosture);
    expect(restored.auditTrace.normalizedInputSummary).toEqual(
      original.auditTrace.normalizedInputSummary,
    );
    expect(restored.evaluatedAt).toBe(original.evaluatedAt);
  });

  it('missing-fields result preserves missing field details through round-trip', () => {
    const fixture = loadFixture('missing-fields');
    const original = validateRuleResult(fixture.ruleResult);
    const restored = validateRuleResult(JSON.parse(JSON.stringify(original)));

    expect(restored.missingFields).toEqual(original.missingFields);
    expect(restored.missingFields.length).toBe(2);
    expect(restored.missingFields[0].fieldName).toBe('chargeabilityCountry');
    expect(restored.missingFields[0].reason).toBe('not_provided');
  });

  it('conflicting-sources result preserves all source references through round-trip', () => {
    const fixture = loadFixture('conflicting-sources');
    const original = validateRuleResult(fixture.ruleResult);
    const restored = validateRuleResult(JSON.parse(JSON.stringify(original)));

    expect(restored.sourceReferences.length).toBe(2);
    expect(restored.auditTrace.sourceSnapshotIds.length).toBe(2);
    expect(restored.evidencePosture).toBe('conflicting');
  });

  it('fallback result preserves fallback metadata through round-trip', () => {
    const fixture = loadFixture('fallback-provider-unavailable');
    const original = validateRuleResult(fixture.ruleResult);
    const restored = validateRuleResult(JSON.parse(JSON.stringify(original)));

    expect(restored.fallbackStatus).toBe('provider_unavailable');
    expect(restored.fallbackReason).toBe(original.fallbackReason);
    expect(restored.auditTrace.executionDurationMs).toBe(original.auditTrace.executionDurationMs);
  });

  it('builder-created result survives round-trip identically', () => {
    const source = {
      sourceId: 'dos-visa-bulletin',
      sourceSnapshotId: 'vb-snap-001',
      sourceHash: 'sha256:abc123',
      sourceUrl: 'https://travel.state.gov/visa-bulletin',
      publicationDate: '2026-08-10T00:00:00Z',
      effectiveDate: '2026-09-01T00:00:00Z',
      jurisdiction: 'US' as const,
      sourceFamily: 'visa_bulletin',
    };

    const built = buildVerifiedResult({
      ruleFamily: 'us_visa_bulletin_matcher',
      ruleVersion: '1.0.0',
      caseType: 'us_employment_based',
      outcome: 'affected',
      riskLevel: 'high',
      urgency: 'time_sensitive_review',
      urgencyRationale: 'Retrogression detected; review may be needed',
      fallbackStatus: 'none',
      fallbackReason: null,
      sourceReferences: [source],
      requiredFieldsChecked: ['caseType', 'preferenceCategory', 'chargeabilityCountry', 'priorityDate'],
      missingFields: [],
      summary: 'Retrogression detected for EB-2 India',
      decisionPath: ['load_projection', 'compare_dates', 'retrogression'],
      normalizedInputSummary: { caseType: 'us_employment_based', preferenceCategory: 'EB-2' },
      executionDurationMs: 42,
      correlationId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    });

    const restored = validateRuleResult(JSON.parse(JSON.stringify(built)));
    expect(restored.outcome).toBe(built.outcome);
    expect(restored.evidencePosture).toBe('verified');
    expect(restored.sourceReferences).toEqual(built.sourceReferences);
    expect(restored.auditTrace.sourceSnapshotIds).toEqual(['vb-snap-001']);
    expect(restored.correlationId).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  });

  it('no fixture leaks identity fields through the orchestrator path', () => {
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
      const result = validateRuleResult(fixture.ruleResult);
      const violations = detectIdentityFieldsInTrace(result.auditTrace.normalizedInputSummary);
      expect(violations, `Fixture ${name} leaks identity fields`).toEqual([]);
    }
  });

  it('source snapshots fixture validates all entries as SourceReference', () => {
    const fixture = loadFixture('source-snapshots');
    const snapshots = fixture.snapshots as unknown[];
    expect(snapshots.length).toBeGreaterThan(0);
    for (const snap of snapshots) {
      const result = SourceReferenceSchema.safeParse(snap);
      expect(result.success, `Invalid snapshot: ${JSON.stringify(snap)}`).toBe(true);
    }
  });
});
