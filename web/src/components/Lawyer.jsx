const ARM_BY_STAGE = ['-14deg', '-64deg', '-40deg', '-24deg', '-14deg'];

/**
 * The figure's position is `stage * 100%` of one column — driven by the same
 * backend stage events as the props and labels, so it stands at whichever
 * station is genuinely executing.
 */
export default function Lawyer({ stage, running }) {
  const idx = Math.max(0, Math.min(stage, 4));
  const walkAnim = (name) => (running ? `${name} 460ms ease-in-out infinite` : 'none');

  return (
    <div className="lawyer" style={{ transform: `translateX(${idx * 100}%)` }} aria-hidden="true">
      <div className="figure" style={{ animation: walkAnim('sn-bob') }}>
        {/* head */}
        <i style={{ left: 11, top: 0, width: 13, height: 13, borderRadius: '50%', background: 'var(--color-text)' }} />
        {/* torso */}
        <i style={{ left: 9, top: 14, width: 17, height: 23, borderRadius: '3px 3px 1px 1px', background: 'var(--color-text)' }} />
        {/* tie */}
        <i style={{ left: 16, top: 17, width: 3, height: 12, background: 'var(--color-accent)' }} />
        {/* legs, counter-phase */}
        <i
          style={{
            left: 11,
            top: 36,
            width: 4,
            height: 19,
            background: 'var(--color-neutral-900)',
            transformOrigin: '50% 0',
            animation: walkAnim('sn-legA'),
          }}
        />
        <i
          style={{
            left: 19,
            top: 36,
            width: 4,
            height: 19,
            background: 'var(--color-neutral-800)',
            transformOrigin: '50% 0',
            animation: walkAnim('sn-legB'),
          }}
        />
        {/* arm — angle per station, swings on the stamp */}
        <i
          style={{
            left: 24,
            top: 16,
            width: 4,
            height: 17,
            background: 'var(--color-neutral-900)',
            transformOrigin: '50% 0',
            rotate: ARM_BY_STAGE[idx],
            animation: running && stage === 4 ? 'sn-stamp 900ms ease-in-out infinite' : 'none',
            transition: 'rotate 300ms ease',
          }}
        />
        {/* briefcase — carried only to the first two stations */}
        <i
          style={{
            left: 2,
            top: 30,
            width: 11,
            height: 8,
            background: 'var(--color-neutral-700)',
            opacity: running && stage < 2 ? 1 : 0,
            transition: 'opacity 300ms ease',
          }}
        />
      </div>
    </div>
  );
}
