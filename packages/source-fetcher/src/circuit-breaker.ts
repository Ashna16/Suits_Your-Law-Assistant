import type {
  CircuitBreakerConfig,
  CircuitBreakerState,
  FetchMetrics,
  FetchLogger,
} from './contracts.js';

// ---------------------------------------------------------------------------
// Circuit Breaker — keyed by source identifier
// ---------------------------------------------------------------------------

interface CircuitState {
  state: CircuitBreakerState;
  failureCount: number;
  lastFailureAt: number;
  openedAt: number | null;
}

export class CircuitBreaker {
  private readonly circuits: Map<string, CircuitState> = new Map();
  private readonly config: Required<CircuitBreakerConfig>;
  private readonly metrics?: FetchMetrics;
  private readonly logger?: FetchLogger;
  private readonly nowFn: () => number;

  constructor(
    config: CircuitBreakerConfig,
    options?: {
      metrics?: FetchMetrics;
      logger?: FetchLogger;
      nowFn?: () => number;
    },
  ) {
    this.config = {
      failureThreshold: config.failureThreshold,
      resetIntervalMs: config.resetIntervalMs,
    };
    this.metrics = options?.metrics;
    this.logger = options?.logger;
    this.nowFn = options?.nowFn ?? Date.now;
  }

  /**
   * Returns the current state for a source. Auto-transitions from open → half_open
   * if the reset interval has elapsed.
   */
  getState(sourceKey: string): CircuitBreakerState {
    const circuit = this.getOrCreate(sourceKey);

    if (circuit.state === 'open' && circuit.openedAt !== null) {
      const elapsed = this.nowFn() - circuit.openedAt;
      if (elapsed >= this.config.resetIntervalMs) {
        this.transition(sourceKey, circuit, 'half_open');
      }
    }

    return circuit.state;
  }

  /**
   * Checks whether a fetch should be allowed for this source.
   * Returns true if the circuit is closed or half-open.
   */
  allowRequest(sourceKey: string): boolean {
    const state = this.getState(sourceKey);
    return state !== 'open';
  }

  /**
   * Records a successful fetch — resets the circuit to closed.
   */
  recordSuccess(sourceKey: string): void {
    const circuit = this.getOrCreate(sourceKey);
    if (circuit.state !== 'closed') {
      this.transition(sourceKey, circuit, 'closed');
    }
    circuit.failureCount = 0;
  }

  /**
   * Records a failed fetch — increments failure count and may open the circuit.
   */
  recordFailure(sourceKey: string): void {
    const circuit = this.getOrCreate(sourceKey);
    circuit.failureCount++;
    circuit.lastFailureAt = this.nowFn();

    if (circuit.state === 'half_open') {
      // A failure in half-open reopens the circuit
      this.transition(sourceKey, circuit, 'open');
      circuit.openedAt = this.nowFn();
    } else if (circuit.state === 'closed' && circuit.failureCount >= this.config.failureThreshold) {
      this.transition(sourceKey, circuit, 'open');
      circuit.openedAt = this.nowFn();
    }
  }

  /**
   * Manually resets a circuit to closed state (for operator recovery).
   */
  reset(sourceKey: string): void {
    const circuit = this.getOrCreate(sourceKey);
    this.transition(sourceKey, circuit, 'closed');
    circuit.failureCount = 0;
    circuit.openedAt = null;
  }

  /**
   * Returns a snapshot of all circuit states (for observability).
   */
  getSnapshot(): Map<string, { state: CircuitBreakerState; failureCount: number }> {
    const snapshot = new Map<string, { state: CircuitBreakerState; failureCount: number }>();
    for (const [key, circuit] of this.circuits) {
      // Trigger auto-transition check
      this.getState(key);
      snapshot.set(key, { state: circuit.state, failureCount: circuit.failureCount });
    }
    return snapshot;
  }

  private getOrCreate(sourceKey: string): CircuitState {
    let circuit = this.circuits.get(sourceKey);
    if (!circuit) {
      circuit = {
        state: 'closed',
        failureCount: 0,
        lastFailureAt: 0,
        openedAt: null,
      };
      this.circuits.set(sourceKey, circuit);
    }
    return circuit;
  }

  private transition(sourceKey: string, circuit: CircuitState, newState: CircuitBreakerState): void {
    const oldState = circuit.state;
    if (oldState === newState) return;

    circuit.state = newState;

    this.logger?.info('Circuit breaker state change', {
      sourceKey,
      fromState: oldState,
      toState: newState,
      failureCount: circuit.failureCount,
    });

    this.metrics?.recordCircuitBreakerStateChange(sourceKey, oldState, newState);
  }
}
