// Isolated execution for the Risk Assess stage.
//
// The numbers that decide a verdict (a draw cut-off, a visa-bulletin date) are
// scraped out of third-party web pages. The comparison that turns them into an
// answer runs in a Daytona sandbox rather than in this process — untrusted
// input, isolated evaluation. Without a key it degrades to in-process
// computation and says so.

let daytona = null;
let sandbox = null;
let warming = null;

export function activeSandboxProvider() {
  return process.env.DAYTONA_API_KEY ? 'daytona' : 'local';
}

const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

/**
 * Pulls the decisive figures out of the retrieved sources. Extraction stays
 * in-process (it is just parsing); the comparison is what gets isolated.
 */
export function extractSignals(caseFile, searchResults, claim = '') {
  const text = searchResults.map((r) => `${r.title} ${r.snippet}`).join(' ');

  // Only compute a threshold comparison when the claim is actually about that
  // threshold. Injecting "you cleared the cut-off" into an unrelated rumour
  // makes every verdict look urgent — the exact failure this product exists
  // to prevent.
  const isProgrammeChangeClaim =
    /(abolish|cancel|suspend|freez|scrap|halt|paus|shut ?down|discontinu|injunction|moratorium)/i.test(claim) ||
    /\bend(s|ed|ing)?\b/i.test(claim);
  if (isProgrammeChangeClaim) return null;

  const claimAboutDates = /bulletin|priority date|final action|dates for filing|retrogress|current|advance/i.test(
    claim,
  );
  const claimAboutDraw = /crs|draw|cut ?off|cutoff|score|round|ita\b|invitation/i.test(claim);

  if (claimAboutDates && caseFile.country === 'US' && caseFile.facts?.priority_date) {
    const cutoffs = [...text.matchAll(/(\d{2})([A-Z]{3})(\d{4})/g)]
      .map((m) => (MONTHS[m[2]] === undefined ? null : `${m[3]}-${String(MONTHS[m[2]] + 1).padStart(2, '0')}-${m[1]}`))
      .filter(Boolean);
    if (cutoffs.length) {
      return { kind: 'priority_date', mine: caseFile.facts.priority_date, cutoffs };
    }
  }

  if (claimAboutDraw && typeof caseFile.facts?.crs_score === 'number') {
    const cutoffs = [...text.matchAll(/(?:cut[- ]?off|score of|CRS of|minimum[^.]{0,24}score of)\D{0,12}(\d{3})/gi)]
      .map((m) => Number(m[1]))
      .filter((n) => n >= 300 && n <= 700);
    if (cutoffs.length) {
      return { kind: 'crs', mine: caseFile.facts.crs_score, cutoffs };
    }
  }

  return null;
}

// The program executed inside the sandbox. Pure arithmetic over injected JSON —
// no network, no credentials, nothing from this process but the numbers.
const PROGRAM = (signalsJson) => `
const s = ${signalsJson};
let out;
if (s.kind === 'crs') {
  const cutoff = Math.min(...s.cutoffs);
  out = { kind: 'crs', mine: s.mine, cutoff, clears: s.mine >= cutoff, gap: cutoff - s.mine };
} else {
  const mine = Date.parse(s.mine + 'T00:00:00Z');
  const stamps = s.cutoffs.map(d => Date.parse(d + 'T00:00:00Z')).filter(n => !isNaN(n));
  const cutoff = Math.max(...stamps);
  out = {
    kind: 'priority_date',
    mine: s.mine,
    cutoff: new Date(cutoff).toISOString().slice(0, 10),
    clears: mine < cutoff,
    gapDays: Math.round((cutoff - mine) / 86400000)
  };
}
console.log(JSON.stringify(out));
`;

async function getSandbox() {
  if (sandbox) return sandbox;
  if (warming) return warming;
  warming = (async () => {
    const { Daytona } = await import('@daytona/sdk');
    daytona = daytona || new Daytona({ apiKey: process.env.DAYTONA_API_KEY });
    sandbox = await daytona.create({ language: 'javascript' });
    return sandbox;
  })();
  try {
    return await warming;
  } finally {
    warming = null;
  }
}

/** In-process equivalent — the fallback, and the thing the sandbox replaces. */
function computeLocally(signals) {
  if (signals.kind === 'crs') {
    const cutoff = Math.min(...signals.cutoffs);
    return { kind: 'crs', mine: signals.mine, cutoff, clears: signals.mine >= cutoff, gap: cutoff - signals.mine };
  }
  const mine = Date.parse(`${signals.mine}T00:00:00Z`);
  const stamps = signals.cutoffs.map((d) => Date.parse(`${d}T00:00:00Z`)).filter((n) => !Number.isNaN(n));
  const cutoff = Math.max(...stamps);
  return {
    kind: 'priority_date',
    mine: signals.mine,
    cutoff: new Date(cutoff).toISOString().slice(0, 10),
    clears: mine < cutoff,
    gapDays: Math.round((cutoff - mine) / 86400000),
  };
}

export async function evaluateSignals(signals) {
  if (!signals) return null;
  const started = Date.now();

  if (activeSandboxProvider() !== 'daytona') {
    return { ...computeLocally(signals), provider: 'local', isolated: false, ms: Date.now() - started };
  }

  try {
    const s = await getSandbox();
    const res = await s.process.codeRun(PROGRAM(JSON.stringify(signals)));
    if (res.exitCode !== 0) throw new Error(`sandbox exit ${res.exitCode}`);
    const parsed = JSON.parse(String(res.result).trim());
    return {
      ...parsed,
      provider: 'daytona',
      isolated: true,
      sandbox_id: s.id,
      ms: Date.now() - started,
    };
  } catch (err) {
    // Never let the sandbox take the run down — degrade and label it.
    return {
      ...computeLocally(signals),
      provider: 'daytona',
      isolated: false,
      error: String(err.message || err),
      ms: Date.now() - started,
    };
  }
}

export async function shutdownSandbox() {
  if (sandbox && daytona) {
    try {
      await daytona.delete(sandbox);
    } catch {
      /* best effort */
    }
    sandbox = null;
  }
}
