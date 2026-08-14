import { useEffect, useState } from 'react';
import { getSecurity, getSpec, getUsage } from '../api.js';
import { VERDICT_STYLE, toneOf } from './Sandbox.jsx';

const EXPOSURE_LABEL = { affects: 'High', monitor: 'Watch', clear: 'Clear', unknown: 'Unverified' };

export default function Desk({ mode, cases, onOpen }) {
  const isEnt = mode === 'enterprise';
  const [security, setSecurity] = useState(null);
  const [usage, setUsage] = useState(null);
  const [spec, setSpec] = useState(null);

  useEffect(() => {
    getSecurity().then(setSecurity).catch(() => {});
    getUsage().then(setUsage).catch(() => {});
    getSpec().then(setSpec).catch(() => {});
  }, [mode]);

  const highExposure = cases.filter((c) => toneOf(c.lastVerdict) === 'affects').length;
  const cleared = cases.filter((c) => c.lastVerdict && toneOf(c.lastVerdict) === 'clear').length;
  const released = cases[0] ? `${cases[0].fieldsReleased} / ${cases[0].fieldsTotal}` : '—';
  const runs = usage?.total_events ?? 0;

  // Figures are computed from the live store, not authored — a demo that
  // invents 14 hires reads worse than one that shows the two it really has.
  const stats = isEnt
    ? [
        { k: 'Pending hires', v: String(cases.length), note: `across ${new Set(cases.map((c) => c.country)).size} jurisdictions`, color: 'var(--color-text)' },
        { k: 'Start dates at risk', v: String(highExposure), note: 'high exposure this week', color: 'var(--color-accent-2-700)' },
        { k: 'Fields released', v: released, note: 'per model call, per case', color: 'var(--color-accent-700)' },
        { k: 'Runs metered', v: String(runs), note: 'metered per execution', color: 'var(--color-text)' },
      ]
    : [
        { k: 'Active matters', v: String(cases.length), note: `${new Set(cases.map((c) => c.country)).size} country programmes`, color: 'var(--color-text)' },
        { k: 'High exposure', v: String(highExposure), note: 'escalated today', color: 'var(--color-accent-2-700)' },
        { k: 'Rumours cleared', v: String(cleared), note: 'client emails not sent', color: 'var(--color-accent-700)' },
        { k: 'Runs metered', v: String(runs), note: 'claim to recommendation', color: 'var(--color-text)' },
      ];

  return (
    <main className="desk">
      <div className="desk-head">
        <span className="kicker">
          {isEnt ? 'Enterprise · Northwind Robotics, mobility programme' : 'Counsel desk · Marchetti & Osei LLP'}
        </span>
        <h1>
          {isEnt
            ? 'Immigration-dependent hires, one exposure view'
            : "Every matter, ranked by what today's news actually did to it"}
        </h1>
        <p>
          {isEnt
            ? 'Every pending hire whose start date depends on an immigration outcome, with the exposure the floor computed on the last policy movement. Candidate records stay inside your tenancy; the model sees only the fields a match requires.'
            : "The same floor that answers a client's question runs on every matter in the book whenever an official source moves. Counsel sees exposure before the client sees the rumour."}
        </p>
      </div>

      <div className="desk-stats">
        {stats.map((s) => (
          <div className="desk-stat" key={s.k}>
            <span className="label-xs">{s.k}</span>
            <span className="figure-value" style={{ color: s.color }}>
              {s.v}
            </span>
            <span className="note">{s.note}</span>
          </div>
        ))}
      </div>

      <table className="table">
        <thead>
          <tr>
            <th>{isEnt ? 'Hire' : 'Client'}</th>
            <th>Matter</th>
            <th>Stage</th>
            <th>Exposure</th>
            <th>Last verdict</th>
            <th>Checked</th>
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => {
            const tone = toneOf(c.lastVerdict);
            const style = VERDICT_STYLE[tone];
            return (
              <tr key={c.id} className="clickable" onClick={() => onOpen(c.id)}>
                <td>
                  <div className="desk-row-name">{c.holder}</div>
                  <div className="desk-row-ref">{c.role}</div>
                </td>
                <td>{c.matter}</td>
                <td>{c.stage}</td>
                <td>
                  <span className="exposure-pill" style={{ background: style.bg, color: style.fg }}>
                    {c.lastVerdict ? EXPOSURE_LABEL[tone] : '—'}
                  </span>
                </td>
                <td style={{ color: 'var(--color-neutral-800)' }}>
                  {c.lastVerdict ? c.lastVerdict.headline : 'not yet checked'}
                </td>
                <td style={{ color: 'var(--color-neutral-600)', whiteSpace: 'nowrap' }}>
                  {c.lastChecked ? new Date(c.lastChecked).toLocaleTimeString() : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="trust">
        <div className="trust-block">
          <span className="kicker-accent">Data boundary</span>
          <span className="figure-line">
            {isEnt ? 'Nothing leaves your tenancy raw' : 'Client data never reaches a public model raw'}
          </span>
          <p>
            Files are read server-side. Each run releases only the fields the matcher requires — {cases[0]?.fieldsReleased ?? 4} of {cases[0]?.fieldsTotal ?? 19} — to a
            single stateless model call. No identifiers, no retention, no training. The comparison that
            decides the verdict runs in an isolated sandbox, not in the API process.
          </p>
          {spec?.ok && (
            <ul className="guardrail-list">
              {spec.guardrails.slice(0, 3).map((g) => (
                <li key={g.id}>
                  <span className="g-id">{g.id}</span>
                  <span>{g.enforced_by}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="trust-block">
          <span className="kicker-accent">Dependency scan</span>
          <span className="figure-line">
            {security
              ? `${security.counts?.critical ?? 0} critical · ${security.counts?.high ?? 0} high · ${security.counts?.moderate ?? 0} moderate`
              : 'scanning…'}
          </span>
          <p>
            {security
              ? `${security.scanner}, last run ${security.scanned_at ? new Date(security.scanned_at).toLocaleDateString() : '—'} across ${security.dependencies_scanned ?? '—'} dependencies.`
              : 'Running a real scan of this repository’s dependencies.'}
          </p>
        </div>

        <div className="trust-block">
          <span className="kicker-accent">Metering</span>
          <span className="figure-line">
            {runs} runs · ${(runs * 0.42).toFixed(2)} accrued
          </span>
          <p>
            Every execution writes a usage event: search calls, model calls and wall time, priced per run rather
            than per seat.
          </p>
        </div>
      </div>
    </main>
  );
}
