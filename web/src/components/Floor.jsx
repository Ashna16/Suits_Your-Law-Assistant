import Lawyer from './Lawyer.jsx';
import PipelineDef from './PipelineDef.jsx';

// Verbs and the "what the lawyer is doing" copy come from the design handoff;
// the stage order matches the backend's own STAGES.
export const STAGE_COPY = [
  {
    verb: 'Listens',
    name: 'Ingest claim',
    work: 'at the intake desk — parsing the claim, pulling entities, dates and jurisdiction out of plain language.',
  },
  {
    verb: 'Reads',
    name: 'Web verify',
    work: 'at the wire desk — running live search against primary sources and reading what actually published.',
  },
  {
    verb: 'Pulls file',
    name: 'Match to case file',
    work: 'at the cabinet — reading the case record server-side and releasing only the fields a match needs.',
  },
  {
    verb: 'Weighs',
    name: 'Risk assess',
    work: 'at the bench — scoring the claim against your thresholds, dates and pending steps.',
  },
  {
    verb: 'Stamps',
    name: 'Verdict',
    work: 'at the stamp — composing the verdict, the reasoning and one recommended action.',
  },
];

const opacityFor = (i, stage) => {
  if (stage === i) return 1;
  if (stage > i) return 0.85;
  return 0.42;
};

/**
 * `stage` is derived from real backend events in App: -1 idle, 0–4 the stage
 * currently executing, 5 complete. Every prop animation and the lawyer's
 * position read from it — there is no separate animation clock.
 */
export default function Floor({ stage, running, stamp, log, usage, usageBilling, states }) {
  const idx = Math.max(0, Math.min(stage, 4));
  const at = (i) => running && stage === i;

  const nowStage = running
    ? `Stage 0${stage + 1} of 05 · ${STAGE_COPY[idx].name}`
    : stage >= 5
      ? `Run complete · ${STAGE_COPY[4].name}`
      : 'Idle · the floor is quiet';

  const nowDetail = running
    ? `The lawyer is ${STAGE_COPY[idx].work}`
    : stage >= 5
      ? 'Verdict stamped and filed to the transcript. The floor holds its last state so you can walk the reasoning back stage by stage.'
      : 'Ask a question in the sandbox, or trigger an automated run. The lawyer works left to right: listen, read the wires, pull your file, weigh the risk, stamp a verdict.';

  return (
    <section className="col">
      <div className="section-head">
        <span className="kicker">The floor · live execution</span>
        <span className={`run-state ${running ? 'is-running' : ''}`}>
          {running ? `executing · stage ${stage + 1} of 5` : stage >= 5 ? 'run complete' : 'idle'}
        </span>
      </div>

      <div style={{ display: 'grid', gap: 0 }}>
        <div className="props">
          {/* 01 — intake desk */}
          <div className="prop-cell">
            <div className="prop" style={{ height: 56, opacity: opacityFor(0, stage) }}>
              <i style={{ left: 0, bottom: 0, width: 52, height: 5, background: 'var(--color-text)' }} />
              <i style={{ left: 5, bottom: 0, width: 4, height: 26, background: 'var(--color-neutral-700)' }} />
              <i style={{ left: 43, bottom: 0, width: 4, height: 26, background: 'var(--color-neutral-700)' }} />
              <i style={{ left: 14, bottom: 5, width: 26, height: 14, borderRadius: 2, background: 'var(--color-neutral-700)' }} />
              <i
                style={{
                  left: 48,
                  bottom: 26,
                  width: 14,
                  height: 14,
                  border: '2px solid var(--color-accent)',
                  borderColor: 'var(--color-accent) var(--color-accent) transparent transparent',
                  borderRadius: '50%',
                  animation: at(0) ? 'sn-listen 1400ms ease-out infinite' : 'none',
                }}
              />
              <i
                style={{
                  left: 54,
                  bottom: 20,
                  width: 20,
                  height: 20,
                  border: '2px solid var(--color-accent)',
                  borderColor: 'var(--color-accent) var(--color-accent) transparent transparent',
                  borderRadius: '50%',
                  animation: at(0) ? 'sn-listen 1400ms ease-out 400ms infinite' : 'none',
                }}
              />
            </div>
          </div>

          {/* 02 — wire desk */}
          <div className="prop-cell">
            <div className="prop" style={{ height: 70, opacity: opacityFor(1, stage) }}>
              <i style={{ left: 18, bottom: 0, width: 5, height: 44, background: 'var(--color-neutral-700)' }} />
              <i
                style={{
                  left: 4,
                  bottom: 44,
                  width: 44,
                  height: 26,
                  background: 'var(--color-neutral-200)',
                  transformOrigin: '50% 100%',
                  animation: at(1) ? 'sn-read 900ms ease-in-out infinite' : 'none',
                }}
              >
                <i style={{ left: 4, top: 5, width: 36, height: 3, background: 'var(--color-neutral-500)' }} />
                <i style={{ left: 4, top: 12, width: 28, height: 3, background: 'var(--color-neutral-400)' }} />
                <i style={{ left: 4, top: 19, width: 32, height: 3, background: 'var(--color-neutral-400)' }} />
              </i>
            </div>
          </div>

          {/* 03 — file cabinet */}
          <div className="prop-cell">
            <div className="prop" style={{ height: 74, opacity: opacityFor(2, stage), overflow: 'hidden' }}>
              <i style={{ left: 8, bottom: 0, width: 42, height: 62, background: 'var(--color-neutral-200)' }} />
              <i style={{ left: 8, bottom: 20, width: 42, height: 2, background: 'var(--color-neutral-400)' }} />
              <i style={{ left: 8, bottom: 41, width: 42, height: 2, background: 'var(--color-neutral-400)' }} />
              <i
                style={{
                  left: 12,
                  bottom: 45,
                  width: 34,
                  height: 12,
                  background: 'var(--color-neutral-400)',
                  animation: at(2) ? 'sn-drawer 1100ms ease-out infinite' : 'none',
                }}
              >
                <i style={{ right: 6, top: 4, width: 10, height: 3, background: 'var(--color-neutral-100)' }} />
              </i>
            </div>
          </div>

          {/* 04 — scales */}
          <div className="prop-cell">
            <div className="prop" style={{ height: 66, opacity: opacityFor(3, stage) }}>
              <i style={{ left: 30, bottom: 0, width: 5, height: 44, background: 'var(--color-neutral-700)' }} />
              <i style={{ left: 14, bottom: 0, width: 37, height: 4, background: 'var(--color-text)' }} />
              <i
                style={{
                  left: 8,
                  bottom: 42,
                  width: 50,
                  height: 4,
                  background: 'var(--color-text)',
                  transformOrigin: '50% 50%',
                  animation: at(3) ? 'sn-weigh 1200ms ease-in-out infinite' : 'none',
                }}
              >
                <i style={{ left: -2, top: 4, width: 14, height: 4, background: 'var(--color-neutral-600)' }} />
                <i style={{ right: -2, top: 4, width: 14, height: 4, background: 'var(--color-neutral-600)' }} />
              </i>
            </div>
          </div>

          {/* 05 — stamp block */}
          <div className="prop-cell">
            <div className="prop" style={{ height: 70, opacity: opacityFor(4, stage) }}>
              <i style={{ left: 6, bottom: 0, width: 44, height: 56, background: 'var(--color-neutral-100)', boxShadow: 'var(--shadow-sm)' }} />
              <i style={{ left: 12, bottom: 44, width: 26, height: 3, background: 'var(--color-neutral-400)' }} />
              <i style={{ left: 12, bottom: 36, width: 32, height: 3, background: 'var(--color-neutral-300)' }} />
              <i
                style={{
                  left: 9,
                  bottom: 8,
                  width: 38,
                  height: 38,
                  border: '3px solid var(--color-accent-2)',
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  opacity: stamp ? 1 : 0,
                  animation: stamp ? 'sn-ink 420ms ease-out' : 'none',
                }}
              >
                <span
                  style={{
                    fontSize: 9,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--color-accent-2-700)',
                    fontFamily: 'var(--font-heading)',
                    fontWeight: 700,
                  }}
                >
                  {stamp}
                </span>
              </i>
            </div>
          </div>

          <Lawyer stage={stage} running={running} />
        </div>

        <div className="floor-line" />

        <div className="labels">
          {STAGE_COPY.map((s, i) => {
            const st = states[i] || 'idle';
            return (
              <div className="label-cell" key={s.name}>
                <span className="label-num">{`0${i + 1}`}</span>
                <span
                  className={`label-verb ${stage === i && running ? 'is-active' : ''} ${
                    st === 'done' ? 'is-done' : ''
                  }`}
                >
                  {s.verb}
                </span>
                <span
                  className={`label-state ${
                    st === 'active' ? 'is-working' : st === 'done' ? 'is-done' : st === 'error' ? 'is-error' : ''
                  }`}
                >
                  {st === 'active' ? 'working' : st}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="now-playing">
        <span className="kicker-sm">{nowStage}</span>
        <span className="detail">{nowDetail}</span>
      </div>

      <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
        <span className="kicker-sm">Execution log</span>
        <div className="log-list">
          {(log.length ? log : [{ ts: '', text: 'no runs yet · the floor is waiting on a claim' }]).map((l, i) => (
            <div className="log-row" key={`${l.ts}-${i}`}>
              <span className="ts">{l.ts}</span>
              <span className="txt">{l.text}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="ledger">
        <div className="ledger-head">
          <span className="kicker-sm">Usage ledger · metered per run</span>
          <span style={{ fontSize: 12, color: 'var(--color-neutral-700)' }}>{usageBilling}</span>
        </div>
        {usage.length === 0 && (
          <div className="ledger-row">
            <span className="ts" />
            <span>no metered events yet</span>
            <span className="calls" />
          </div>
        )}
        {usage.map((u) => (
          <div className="ledger-row" key={u.event_id}>
            <span className="ts">{u.ts}</span>
            <span>{u.event}</span>
            <span className="calls">{u.calls}</span>
          </div>
        ))}
      </div>
      <PipelineDef />
    </section>
  );
}
