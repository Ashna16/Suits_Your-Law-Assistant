import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Layer 5 trust signal: a real dependency scan of this repo, surfaced in the
// enterprise view. Snyk when a token is configured, otherwise `npm audit`,
// which is a genuine advisory-database scan and is labelled as such.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'server', 'data', 'security-scan.json');

const run = (cmd, args) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd: ROOT, timeout: 90000, maxBuffer: 12 * 1024 * 1024 }, (err, stdout) => {
      resolve(stdout || '');
    });
  });

function summariseNpmAudit(raw) {
  const j = JSON.parse(raw);
  const v = j.metadata?.vulnerabilities || {};
  const findings = Object.entries(j.vulnerabilities || {})
    .filter(([, x]) => x.severity && x.severity !== 'info')
    .slice(0, 10)
    .map(([name, x]) => ({
      package: name,
      severity: x.severity,
      title: Array.isArray(x.via) ? x.via.find((y) => typeof y === 'object')?.title || 'advisory' : 'advisory',
      fixAvailable: Boolean(x.fixAvailable),
    }));
  return {
    scanner: 'npm audit (GitHub Advisory Database)',
    dependencies_scanned: j.metadata?.dependencies?.total ?? null,
    counts: {
      critical: v.critical || 0,
      high: v.high || 0,
      moderate: v.moderate || 0,
      low: v.low || 0,
    },
    findings,
  };
}

function summariseSnyk(raw) {
  const j = JSON.parse(raw);
  const arr = Array.isArray(j) ? j : [j];
  const vulns = arr.flatMap((p) => p.vulnerabilities || []);
  const count = (s) => vulns.filter((x) => x.severity === s).length;
  return {
    scanner: 'Snyk Open Source',
    dependencies_scanned: arr[0]?.dependencyCount ?? null,
    counts: {
      critical: count('critical'),
      high: count('high'),
      moderate: count('medium'),
      low: count('low'),
    },
    findings: vulns.slice(0, 10).map((x) => ({
      package: x.packageName,
      severity: x.severity,
      title: x.title,
      fixAvailable: Boolean(x.isUpgradable || x.isPatchable),
    })),
  };
}

let cached = null;

export async function securityReport({ refresh = false } = {}) {
  if (!refresh && cached) return cached;
  if (!refresh) {
    try {
      cached = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
      return cached;
    } catch {
      /* no cached scan yet */
    }
  }

  let report;
  try {
    if (process.env.SNYK_TOKEN) {
      const raw = await run('npx', ['--yes', 'snyk', 'test', '--json']);
      report = summariseSnyk(raw);
    } else {
      const raw = await run('npm', ['audit', '--json']);
      report = summariseNpmAudit(raw);
    }
  } catch (err) {
    report = { scanner: 'unavailable', error: String(err.message || err), counts: {}, findings: [] };
  }

  report.scanned_at = new Date().toISOString();
  report.repo = 'sentinel';
  cached = report;
  try {
    fs.writeFileSync(CACHE, JSON.stringify(report, null, 2));
  } catch {
    /* cache is best-effort */
  }
  return report;
}
