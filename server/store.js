import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_CASES } from './data/seed-cases.js';

// Layer 3: server-side persistence. A JSON file is enough for a demo, and it
// makes the privacy claim structural: case records live here, the client only
// ever receives what an endpoint chooses to hand it, and the LLM only ever
// receives redactedProjection().
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data');
const FILE = path.join(DIR, 'store.json');

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (Array.isArray(raw.cases) && raw.cases.length) return raw;
  } catch {
    /* first run, or corrupted — reseed */
  }
  return { cases: structuredClone(SEED_CASES), alerts: [], history: {} };
}

let db = load();

function persist() {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
  } catch (err) {
    console.error('[store] persist failed:', err.message);
  }
}
persist();

export const listCases = () =>
  db.cases.map((c) => ({
    id: c.id,
    label: c.label,
    flag: c.flag,
    country: c.country,
    holder: c.holder.name,
    role: c.holder.role,
    employer: c.holder.employer,
    program: c.program,
    matter: c.program,
    stage: c.stage,
    status: c.status,
    summary: c.summary,
    counsel: c.counsel,
    examples: c.examples,
    fieldsReleased: (c.released || []).length,
    fieldsTotal: c.totalFields ?? 0,
    lastChecked: db.history[c.id]?.lastChecked ?? null,
    lastVerdict: db.history[c.id]?.lastVerdict ?? null,
    openAlerts: db.alerts.filter((a) => a.caseId === c.id && !a.dismissed).length,
  }));

export const getCase = (id) => db.cases.find((c) => c.id === id) || null;

/**
 * The only case data that may leave this process toward an LLM.
 *
 * Enforces the per-case `released` whitelist: identity, identifiers, counsel
 * notes and every other held field are dropped here, so the release tags shown
 * in the sandbox describe what actually happens rather than what we promise.
 * The same projection is served to the RocketRide pipeline's HTTP tool, so the
 * boundary holds whichever engine is driving.
 */
export function redactedProjection(c) {
  const allow = Array.isArray(c.released) ? c.released : Object.keys(c.facts || {});
  const facts = Object.fromEntries(
    Object.entries(c.facts || {}).filter(([k]) => allow.includes(k)),
  );
  return {
    case_ref: c.id,
    country: c.country,
    program: c.program,
    status: c.status,
    facts,
    fields_released: allow.length,
    fields_total: c.totalFields ?? Object.keys(c.facts || {}).length,
    exposure: c.exposure,
  };
}

export function recordRun(caseId, verdict) {
  db.history[caseId] = {
    lastChecked: new Date().toISOString(),
    lastVerdict: {
      affects_case: verdict.affects_case,
      action: verdict.action,
      insufficient_evidence: verdict.insufficient_evidence,
      headline: verdict.headline,
      claim_status: verdict.claim_status,
    },
  };
  persist();
}

export function addAlert({ caseId, claim, verdict, sources }) {
  const c = getCase(caseId);
  const alert = {
    id: `alert_${Date.now().toString(36)}`,
    caseId,
    caseLabel: c?.label ?? caseId,
    recipient: c?.holder?.email ?? c?.holder?.name ?? 'case-holder',
    claim,
    verdict,
    sourceCount: sources?.length ?? 0,
    createdAt: new Date().toISOString(),
    dismissed: false,
  };
  db.alerts.unshift(alert);
  persist();
  return alert;
}

export const listAlerts = () => db.alerts;

export function dismissAlert(id) {
  const a = db.alerts.find((x) => x.id === id);
  if (a) {
    a.dismissed = true;
    persist();
  }
  return a || null;
}
