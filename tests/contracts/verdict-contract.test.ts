import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  VerdictOutcome,
  UrgencyLabel,
  VerdictResponseSchema,
  validateVerdict,
  isValidVerdict,
  getVerdictValidationErrors,
  detectProhibitedPhrases,
  containsSafeUncertaintyPhrase,
  VERDICT_OUTCOMES,
  GATED_URGENCY_LABELS,
  PROHIBITED_DIRECTIVE_PHRASES,
  REQUIRED_SAFE_UNCERTAINTY_PHRASES,
  FallbackState,
} from '../../packages/contracts/src/verdict.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/verdicts');

function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Approved fixtures — all must pass validation
// ---------------------------------------------------------------------------

describe('Verdict Contract — approved fixtures', () => {
  const fixtureNames = [
    'affected',
    'not-affected',
    'monitor',
    'urgent-review',
    'fallback',
    'not-enough-verified-information',
  ];

  for (const name of fixtureNames) {
    it(`fixture "${name}" passes schema validation`, () => {
      const data = loadFixture(name);
      const result = VerdictResponseSchema.safeParse(data);
      expect(result.success, `Validation errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
    });
  }

  it('all six approved outcome states have a corresponding fixture', () => {
    expect(fixtureNames).toHaveLength(VERDICT_OUTCOMES.length);
  });
});

// ---------------------------------------------------------------------------
// Valid verdict states
// ---------------------------------------------------------------------------

describe('VerdictOutcome — valid states', () => {
  const validOutcomes = [
    'affected',
    'not_affected',
    'monitor',
    'urgent_review',
    'fallback',
    'not_enough_verified_information',
  ];

  for (const outcome of validOutcomes) {
    it(`"${outcome}" is a valid outcome`, () => {
      expect(VerdictOutcome.safeParse(outcome).success).toBe(true);
    });
  }
});

// ---------------------------------------------------------------------------
// Invalid verdict states — must be rejected
// ---------------------------------------------------------------------------

describe('VerdictOutcome — invalid states', () => {
  const invalidOutcomes = [
    'approved',
    'denied',
    'granted',
    'safe',
    'dangerous',
    'guaranteed',
    'AFFECTED',
    '',
    'contact_lawyer_now',
    'no_action',
  ];

  for (const outcome of invalidOutcomes) {
    it(`"${outcome}" is rejected as an invalid outcome`, () => {
      expect(VerdictOutcome.safeParse(outcome).success).toBe(false);
    });
  }
});

// ---------------------------------------------------------------------------
// Urgency gating labels
// ---------------------------------------------------------------------------

describe('UrgencyLabel — valid states', () => {
  const validLabels = ['none', 'monitor', 'time_sensitive_review', 'urgent_review'];

  for (const label of validLabels) {
    it(`"${label}" is a valid urgency label`, () => {
      expect(UrgencyLabel.safeParse(label).success).toBe(true);
    });
  }
});

describe('UrgencyLabel — gated labels require rationale', () => {
  for (const label of GATED_URGENCY_LABELS) {
    it(`"${label}" requires urgencyRationale in a full verdict`, () => {
      const base = loadFixture('not-affected') as Record<string, unknown>;
      const withoutRationale = {
        ...base,
        outcome: 'affected',
        urgency: label,
        urgencyRationale: null,
      };
      const result = VerdictResponseSchema.safeParse(withoutRationale);
      expect(result.success).toBe(false);
      if (!result.success) {
        const messages = result.error.issues.map((i) => i.message);
        expect(messages.some((m) => m.includes('rationale'))).toBe(true);
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Fallback labels
// ---------------------------------------------------------------------------

describe('FallbackState — fallback is first-class', () => {
  it('valid fallback state with reason', () => {
    const fallback = {
      isFallback: true,
      status: 'provider_unavailable',
      reason: 'Search provider returned 503',
    };
    expect(FallbackState.safeParse(fallback).success).toBe(true);
  });

  it('fallback without reason is rejected', () => {
    const fallback = {
      isFallback: true,
      status: 'provider_unavailable',
      reason: '',
    };
    expect(FallbackState.safeParse(fallback).success).toBe(false);
  });

  it('non-fallback state is valid', () => {
    const noFallback = { isFallback: false, status: 'none' };
    expect(FallbackState.safeParse(noFallback).success).toBe(true);
  });

  it('fallback outcome with isFallback=false is rejected in full verdict', () => {
    const base = loadFixture('fallback') as Record<string, unknown>;
    const mismatch = {
      ...base,
      fallback: { isFallback: false, status: 'none' },
    };
    const result = VerdictResponseSchema.safeParse(mismatch);
    expect(result.success).toBe(false);
  });

  it('non-fallback outcome with isFallback=true is rejected in full verdict', () => {
    const base = loadFixture('affected') as Record<string, unknown>;
    const mismatch = {
      ...base,
      fallback: {
        isFallback: true,
        status: 'provider_unavailable',
        reason: 'test',
      },
    };
    const result = VerdictResponseSchema.safeParse(mismatch);
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Safe uncertainty wording validation
// ---------------------------------------------------------------------------

describe('Legal-advice boundary — prohibited phrases', () => {
  it('detectProhibitedPhrases finds violations', () => {
    const text = 'You must file your application immediately.';
    const violations = detectProhibitedPhrases(text);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations).toContain('you must');
  });

  it('detectProhibitedPhrases returns empty for safe text', () => {
    const text = 'This development may warrant review with a qualified professional.';
    expect(detectProhibitedPhrases(text)).toHaveLength(0);
  });

  it('verdict with prohibited phrase in summary is rejected', () => {
    const base = loadFixture('not-affected') as Record<string, unknown>;
    const unsafe = {
      ...base,
      summary: 'You must file your I-485 adjustment of status application right away.',
    };
    const result = VerdictResponseSchema.safeParse(unsafe);
    expect(result.success).toBe(false);
  });
});

describe('Legal-advice boundary — safe uncertainty phrases', () => {
  it('containsSafeUncertaintyPhrase detects presence', () => {
    expect(
      containsSafeUncertaintyPhrase('This development may warrant review by counsel.'),
    ).toBe(true);
  });

  it('containsSafeUncertaintyPhrase returns false for missing phrases', () => {
    expect(
      containsSafeUncertaintyPhrase('Your case is affected and you need to act now.'),
    ).toBe(false);
  });

  it('all approved fixtures contain no prohibited phrases', () => {
    const names = ['affected', 'not-affected', 'monitor', 'urgent-review', 'fallback', 'not-enough-verified-information'];
    for (const name of names) {
      const fixture = loadFixture(name) as { summary: string };
      const violations = detectProhibitedPhrases(fixture.summary);
      expect(violations, `Fixture "${name}" contains prohibited phrases: ${violations}`).toHaveLength(0);
    }
  });

  it('no fixture contains identity fields or PII', () => {
    const names = ['affected', 'not-affected', 'monitor', 'urgent-review', 'fallback', 'not-enough-verified-information'];
    const piiPatterns = [/name/i, /passport/i, /uci/i, /receipt.?number/i, /employer/i, /email/i, /phone/i, /address/i];
    for (const name of names) {
      const raw = readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8');
      for (const pattern of piiPatterns) {
        // Only check the summary and factualClaims, not field names like "uncertaintyReason"
        const fixture = JSON.parse(raw) as { summary: string; factualClaims: string[] };
        const textToCheck = [fixture.summary, ...fixture.factualClaims].join(' ');
        expect(
          pattern.test(textToCheck),
          `Fixture "${name}" may contain PII matching ${pattern}`,
        ).toBe(false);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

describe('Validation helpers', () => {
  it('validateVerdict returns parsed data for valid input', () => {
    const data = loadFixture('affected');
    const result = validateVerdict(data);
    expect(result.outcome).toBe('affected');
  });

  it('validateVerdict throws for invalid input', () => {
    expect(() => validateVerdict({ outcome: 'invalid' })).toThrow();
  });

  it('isValidVerdict returns true for valid input', () => {
    expect(isValidVerdict(loadFixture('monitor'))).toBe(true);
  });

  it('isValidVerdict returns false for invalid input', () => {
    expect(isValidVerdict({ outcome: 'granted' })).toBe(false);
  });

  it('getVerdictValidationErrors returns errors for invalid input', () => {
    const errors = getVerdictValidationErrors({ outcome: 'invalid' });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('getVerdictValidationErrors returns empty for valid input', () => {
    expect(getVerdictValidationErrors(loadFixture('affected'))).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Integration contract test — simulates API boundary crossing
// ---------------------------------------------------------------------------

describe('Integration — verdict API response boundary', () => {
  it('a valid verdict survives JSON serialization and validation across service boundary', () => {
    const original = loadFixture('affected');

    // Simulate crossing an API boundary: serialize to JSON string and parse back
    const serialized = JSON.stringify(original);
    const deserialized = JSON.parse(serialized);

    // Validate against the shared schema on the "receiving" side
    const result = VerdictResponseSchema.safeParse(deserialized);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.outcome).toBe('affected');
      expect(result.data.correlationId).toBeDefined();
    }
  });

  it('an unapproved outcome state is rejected across the service boundary', () => {
    const tampered = {
      ...(loadFixture('affected') as Record<string, unknown>),
      outcome: 'approved_for_landing',
    };

    const serialized = JSON.stringify(tampered);
    const deserialized = JSON.parse(serialized);

    const result = VerdictResponseSchema.safeParse(deserialized);
    expect(result.success).toBe(false);
  });

  it('a partially valid response with missing required fields is rejected', () => {
    const partial = {
      outcome: 'affected',
      urgency: 'none',
      // Missing: fallback, summary, factualClaims, citationsRequired,
      //          checkedSources, legalBoundaryNotice, createdAt, correlationId
    };

    const serialized = JSON.stringify(partial);
    const deserialized = JSON.parse(serialized);

    const result = VerdictResponseSchema.safeParse(deserialized);
    expect(result.success).toBe(false);
  });

  it('all six fixture types survive round-trip and validate', () => {
    const names = ['affected', 'not-affected', 'monitor', 'urgent-review', 'fallback', 'not-enough-verified-information'];
    for (const name of names) {
      const original = loadFixture(name);
      const roundTripped = JSON.parse(JSON.stringify(original));
      const result = VerdictResponseSchema.safeParse(roundTripped);
      expect(result.success, `Fixture "${name}" failed round-trip validation`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Edge cases from WO-001
// ---------------------------------------------------------------------------

describe('Edge cases', () => {
  it('rejects unapproved custom verdict label from downstream service', () => {
    const custom = {
      ...(loadFixture('affected') as Record<string, unknown>),
      outcome: 'custom_approved',
    };
    expect(isValidVerdict(custom)).toBe(false);
  });

  it('rejects urgent label without case-specific time-sensitive reason', () => {
    const base = loadFixture('affected') as Record<string, unknown>;
    const noRationale = {
      ...base,
      urgency: 'urgent_review',
      urgencyRationale: null,
    };
    expect(isValidVerdict(noRationale)).toBe(false);
  });

  it('rejects fallback result with verified-style wording', () => {
    const base = loadFixture('fallback') as Record<string, unknown>;
    const misleading = {
      ...base,
      summary: 'Based on verified sources, you must file your application now.',
    };
    expect(isValidVerdict(misleading)).toBe(false);
  });

  it('rejects not_enough_verified_information with action recommendation', () => {
    const base = loadFixture('not-enough-verified-information') as Record<string, unknown>;
    const withAction = {
      ...base,
      summary: 'Not enough information found. We advise you to contact USCIS directly.',
    };
    expect(isValidVerdict(withAction)).toBe(false);
  });
});
