import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ProviderBoundaryPolicySchema,
  validateProviderBoundaryPolicy,
  validateProviderPayload,
  requiresFallback,
} from '../../packages/contracts/src/provider-boundary.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const configDir = resolve(__dirname, '../../config');
const fixturesDir = resolve(__dirname, '../fixtures/privacy');

function loadBoundaryPolicy(): unknown {
  return JSON.parse(readFileSync(resolve(configDir, 'provider-boundary-policy.json'), 'utf8'));
}

function loadFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(fixturesDir, `${name}.json`), 'utf8'));
}

// ---------------------------------------------------------------------------
// Provider Boundary Policy Schema Validation
// ---------------------------------------------------------------------------

describe('Provider Boundary Policy — schema validation', () => {
  it('provider-boundary-policy.json passes schema validation', () => {
    const data = loadBoundaryPolicy();
    const result = ProviderBoundaryPolicySchema.safeParse(data);
    expect(result.success, `Errors: ${JSON.stringify(result.error?.issues)}`).toBe(true);
  });

  it('policy includes all identity-sensitive categories', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const required = ['applicantName', 'employer', 'role', 'receiptNumber', 'passportNumber', 'aNumber'];
    for (const field of required) {
      expect(policy.disallowedSensitiveCategories).toContain(field);
    }
  });

  it('policy has timeout and retry settings', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    expect(policy.timeoutMs).toBeGreaterThan(0);
    expect(policy.maxRetries).toBeGreaterThanOrEqual(0);
  });

  it('policy requires fallback', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    expect(policy.fallbackRequired).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Provider Payload Validation — allowed payloads
// ---------------------------------------------------------------------------

describe('Provider payload validation — allowed', () => {
  it('allows a valid redacted US EB projection', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const fixture = loadFixture('allowed-redacted-projection');
    const result = validateProviderPayload(
      policy,
      fixture.payload as Record<string, unknown>,
      fixture.caseType as string,
    );
    expect(result.allowed).toBe(true);
    expect(result.blockedReasons).toEqual([]);
  });

  it('allows a valid redacted CA EE projection', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const payload = {
      caseType: 'ca_express_entry',
      programme: 'federal_skilled_worker',
      crsScore: 475,
      profileStatus: 'active',
    };
    const result = validateProviderPayload(policy, payload, 'ca_express_entry');
    expect(result.allowed).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Provider Payload Validation — blocked payloads
// ---------------------------------------------------------------------------

describe('Provider payload validation — blocked', () => {
  it('blocks payload with identity-sensitive fields', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const fixture = loadFixture('blocked-identity-payload');
    const result = validateProviderPayload(
      policy,
      fixture.payload as Record<string, unknown>,
      fixture.caseType as string,
    );
    expect(result.allowed).toBe(false);
    expect(result.blockedReasons.length).toBeGreaterThan(0);
    expect(result.detectedSensitiveCategories).toContain('applicantName');
  });

  it('blocks payload with nested identity in notes', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const payload = {
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      notes: 'Filed by SRC2190050001 for A123456789',
    };
    const result = validateProviderPayload(policy, payload, 'us_employment_based');
    expect(result.allowed).toBe(false);
  });

  it('blocks payload with unsupported case type', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const payload = { caseType: 'uk_tier2', someField: 'value' };
    const result = validateProviderPayload(policy, payload, 'uk_tier2');
    expect(result.allowed).toBe(false);
  });

  it('blocks all payloads when provider mode is disabled', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const disabledPolicy = { ...policy, currentMode: 'disabled' as const };
    const payload = { caseType: 'us_employment_based', preferenceCategory: 'EB-2' };
    const result = validateProviderPayload(disabledPolicy, payload, 'us_employment_based');
    expect(result.allowed).toBe(false);
    expect(result.blockedReasons).toContain('Provider calls are disabled');
  });

  it('blocks field not in projection allowlist', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const payload = {
      caseType: 'us_employment_based',
      preferenceCategory: 'EB-2',
      chargeabilityCountry: 'INDIA',
      priorityDate: '2015-03-01',
      caseStatus: 'pending',
      internalNote: 'should not be allowed',
    };
    const result = validateProviderPayload(policy, payload, 'us_employment_based');
    expect(result.allowed).toBe(false);
    expect(result.blockedReasons.some(r => r.includes('internalNote'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Fallback requirements
// ---------------------------------------------------------------------------

describe('Fallback requirements', () => {
  it('requires fallback when policy says so', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    expect(requiresFallback(policy)).toBe(true);
  });

  it('requires fallback when provider is disabled', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const disabled = { ...policy, currentMode: 'disabled' as const, fallbackRequired: false };
    expect(requiresFallback(disabled)).toBe(true);
  });

  it('does not require fallback when disabled and policy says no', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const noFallback = { ...policy, currentMode: 'hosted_single_provider' as const, fallbackRequired: false };
    expect(requiresFallback(noFallback)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Validation result structure
// ---------------------------------------------------------------------------

describe('Validation result structure', () => {
  it('includes policy version in result', () => {
    const policy = validateProviderBoundaryPolicy(loadBoundaryPolicy());
    const fixture = loadFixture('allowed-redacted-projection');
    const result = validateProviderPayload(
      policy,
      fixture.payload as Record<string, unknown>,
      fixture.caseType as string,
    );
    expect(result.policyVersion).toBe('1.0.0');
    expect(result.providerMode).toBe('hosted_single_provider');
    expect(result.fallbackRequired).toBe(true);
  });
});
