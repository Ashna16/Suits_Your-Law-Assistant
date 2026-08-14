import { useEffect, useRef, useState } from 'react';

export const VERDICT_STYLE = {
  affects: { fg: 'var(--color-accent-2-700)', bg: 'var(--color-accent-2-100)', exp: 'High' },
  monitor: { fg: 'var(--color-accent-700)', bg: 'var(--color-accent-100)', exp: 'Watch' },
  clear: { fg: 'var(--color-neutral-800)', bg: 'var(--color-neutral-200)', exp: 'Clear' },
  // Evidence absent — deliberately its own register, not a quiet "clear".
  unknown: { fg: 'var(--color-neutral-700)', bg: 'var(--color-neutral-100)', exp: 'Unverified' },
};

/** Maps the backend's verdict onto the design's three visual registers. */
export function toneOf(verdict) {
  if (!verdict) return 'clear';
  if (verdict.insufficient_evidence) return 'unknown';
  if (verdict.affects_case || verdict.action === 'contact_lawyer_now') return 'affects';
  if (verdict.action === 'monitor') return 'monitor';
  return 'clear';
}

export const BADGE = {
  affects: 'Affects your case',
  monitor: 'Monitor',
  clear: 'No action needed',
  unknown: 'Not enough verified information',
};

export const STAMP_WORD = { affects: 'Act', monitor: 'Watch', clear: 'Clear', unknown: 'Open' };

const ACTION_TEXT = {
  contact_lawyer_now: 'Contact your lawyer now',
  monitor: 'Monitor — no filing decision changes this week',
  no_action: 'No action — we will keep watching',
};

export default function Sandbox({ caseFile, cases, caseId, onSelect, onSend, onSimulate, running, messages }) {
  const [input, setInput] = useState('');
  const scroller = useRef(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, running]);

  const submit = (e) => {
    e.preventDefault();
    if (!input.trim() || running) return;
    onSend(input.trim());
    setInput('');
  };

  if (!caseFile) {
    return (
      <section className="col">
        <span className="kicker">The sandbox</span>
        <p className="case-summary">Loading case…</p>
      </section>
    );
  }

  const examples = cases.find((c) => c.id === caseId)?.examples || [];

  return (
    <section className="col">
      <div className="section-head">
        <span className="kicker">The sandbox · your whole file is in the room</span>
        <div className="case-switch">
          {cases.map((c) => (
            <button
              key={c.id}
              type="button"
              className={c.id === caseId ? 'active' : ''}
              onClick={() => onSelect(c.id)}
              disabled={running}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <h1 className="case-name">{caseFile.holder.name}</h1>
      <p className="case-summary">{caseFile.summary}</p>

      <div className="field-grid">
        {caseFile.fields.map((f) => (
          <div className="field" key={f.k}>
            <span className="label-xs">{f.k}</span>
            <span className="field-val">
              {f.v}
              <span className={`release-tag ${f.tag === 'released' ? 'is-released' : ''}`}>{f.tag}</span>
            </span>
          </div>
        ))}
      </div>

      <p className="release-note">
        All {caseFile.totalFields} fields are in the sandbox with you. Only {caseFile.released.length} ever
        leave the server on a run — {caseFile.releasedShort}. Identifiers and counsel notes are never part of
        a model call.
      </p>

      <div className="transcript" ref={scroller}>
        {messages.length === 0 && (
          <p className="transcript-empty">
            Ask anything about this file — paste a headline, a forum rumour, a client's 2 a.m. question. The
            floor on the left runs the same pipeline every time.
          </p>
        )}

        {messages.map((m) => (
          <div className="msg" key={m.id}>
            <span className="label-xs">
              {m.who} · {m.ts}
            </span>
            {m.role === 'user' && <p className="msg-quote">“{m.text}”</p>}
            {m.role === 'error' && (
              <p className="msg-quote" style={{ fontStyle: 'normal', color: 'var(--color-accent-2-700)' }}>
                {m.text}
              </p>
            )}
            {m.role === 'verdict' && <VerdictCard result={m.payload} />}
          </div>
        ))}
      </div>

      <div className="composer">
        <div className="example-row">
          {examples.map((ex) => (
            <button key={ex} type="button" className="example-btn" disabled={running} onClick={() => onSend(ex)}>
              “{ex}”
            </button>
          ))}
        </div>
        <form onSubmit={submit}>
          <input
            className="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything about this file…"
            disabled={running}
          />
          <button type="submit" className="btn btn-primary" style={{ fontSize: 15 }} disabled={running || !input.trim()}>
            {running ? 'On the floor…' : 'Ask'}
          </button>
          <button
            type="button"
            className="btn btn-secondary simulate"
            style={{ fontSize: 15 }}
            onClick={onSimulate}
            disabled={running}
          >
            Simulate: new draw released
          </button>
        </form>
      </div>
    </section>
  );
}

function VerdictCard({ result }) {
  const v = result.verdict;
  const tone = toneOf(v);
  const style = VERDICT_STYLE[tone];

  return (
    <div className="verdict-card" style={{ background: style.bg }}>
      <div className="verdict-top">
        <span className="verdict-badge" style={{ color: style.fg }}>
          {BADGE[tone]}
        </span>
        <span className="verdict-meta">
          confidence {v.confidence} · {(result.meta.total_ms / 1000).toFixed(1)}s
        </span>
      </div>

      <span className="verdict-headline">{v.headline}</span>
      <p className="verdict-why">{v.why.join(' ')}</p>

      {result.match?.matched_fields?.length > 0 && (
        <div className="stack-2">
          <span className="label-xs">Matched against your file</span>
          <div className="chips">
            {result.match.matched_fields.map((m) => (
              <span className="chip" key={m.field}>
                {m.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {result.sources?.length > 0 && (
        <div className="stack-2">
          <span className="label-xs">Sources retrieved</span>
          {result.sources.map((s, i) => (
            <div className="source-row" key={`${s.url}-${i}`}>
              <span className="title">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title || s.url}
                  </a>
                ) : (
                  s.title
                )}
              </span>
              <span className="meta">
                {s.source}
                {s.published ? ` · ${s.published}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {v.insufficient_evidence ? (
        // PRD US-007: sources checked are shown, no recommendation is made.
        <div className="recommend">
          <span className="label-xs">Recommended</span>
          <span className="value" style={{ color: 'var(--color-neutral-700)', fontStyle: 'italic' }}>
            No recommendation — evidence insufficient
          </span>
        </div>
      ) : (
        <div className="recommend">
          <span className="label-xs">Recommended</span>
          <span className="value" style={{ color: style.fg }}>
            {ACTION_TEXT[v.action] || v.action}
          </span>
        </div>
      )}

      {(result.meta.search_degraded || result.meta.llm_degraded) && (
        <span className="verdict-meta">
          {result.meta.search_provider} search · {result.meta.llm_provider} reasoning · offline fallback in use
        </span>
      )}
    </div>
  );
}
