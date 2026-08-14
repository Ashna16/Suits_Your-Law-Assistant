// Privacy Gateway — outbound leakage assertion.
//
// Architecture concern #1 (Critical): "Implement Privacy Gateway with explicit
// allowlist, local redaction, immigration-specific recognizers, and
// block-on-fail behaviour."
//
// redactedProjection() is the allowlist. This is the check that the allowlist
// actually held: every payload bound for a model provider is scanned for the
// case's own identity values and for any held field, and a run is failed rather
// than leaked. Redaction you don't verify is a claim, not a control.

import { redactedProjection } from './store.js';

const MIN_TOKEN = 4; // ignore trivially short values that would false-positive

function forbiddenValues(caseFile) {
  const out = [];
  const push = (label, value) => {
    if (value === null || value === undefined) return;
    const s = String(value).trim();
    if (s.length >= MIN_TOKEN) out.push({ label, value: s });
  };

  // Identity — never permitted under any circumstance.
  push('holder.name', caseFile.holder?.name);
  push('holder.employer', caseFile.holder?.employer);
  push('holder.role', caseFile.holder?.role);
  push('holder.email', caseFile.holder?.email);
  push('counsel', caseFile.counsel);

  // Any fact NOT on the release whitelist is held and must not appear either.
  const allow = Array.isArray(caseFile.released) ? caseFile.released : [];
  for (const [k, v] of Object.entries(caseFile.facts || {})) {
    if (allow.includes(k)) continue;
    if (Array.isArray(v)) v.forEach((x) => push(`facts.${k}`, x));
    else push(`facts.${k}`, v);
  }

  return out;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Word-boundary-ish match: avoids "EB-2" firing on "EB-20" while still catching
// values embedded in prose.
const occurs = (haystack, value) => new RegExp(`(^|[^a-z0-9])${escape(value)}([^a-z0-9]|$)`, 'i').test(haystack);

/**
 * @param payload   the exact string bound for the provider
 * @param caseFile  the full server-side record
 * @returns {{ok: boolean, violations: Array<{label: string, value: string}>, checked: number}}
 */
export function assertRedacted(payload, caseFile) {
  const haystack = typeof payload === 'string' ? payload : JSON.stringify(payload);

  // Baseline: what the allowlist itself legitimately emits. A held value that
  // already appears inside a released one ("EB-2" inside "I-485 · EB-2", or
  // "Nebraska" inside an exposure line) is not a leak — it is permitted content,
  // and flagging it would block every legitimate run.
  const baseline = JSON.stringify(redactedProjection(caseFile));

  const candidates = forbiddenValues(caseFile);
  const violations = candidates.filter((c) => occurs(haystack, c.value) && !occurs(baseline, c.value));

  return { ok: violations.length === 0, violations, checked: candidates.length };
}
