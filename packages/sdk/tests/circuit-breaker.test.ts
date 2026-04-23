import { FrameworkCircuitBreaker, Framework } from '../src/circuit-breaker';
import { TrustplaneConfigSchema } from '../src/schemas';

describe('FrameworkCircuitBreaker', () => {
  let breaker: FrameworkCircuitBreaker;

  beforeEach(() => {
    breaker = new FrameworkCircuitBreaker(30_000);
  });

  describe('initial state', () => {
    it('reports all frameworks as closed (not open)', () => {
      const frameworks = TrustplaneConfigSchema.shape.framework.removeDefault().options as Framework[];
      for (const fw of frameworks) {
        expect(breaker.isOpen(fw)).toBe(false);
      }
    });

    it('returns undefined state for un-tripped framework', () => {
      expect(breaker.getState('langchain')).toBeUndefined();
    });

    it('returns empty array from getAllStates', () => {
      expect(breaker.getAllStates()).toEqual([]);
    });
  });

  describe('trip', () => {
    it('opens the circuit for the specified framework', () => {
      breaker.trip('langchain', 'CVE-2026-9999 zero-day');
      expect(breaker.isOpen('langchain')).toBe(true);
    });

    it('records reason and timestamps', () => {
      const before = new Date();
      breaker.trip('langchain', 'advisory triage');
      const state = breaker.getState('langchain');

      expect(state).toBeDefined();
      expect(state!.reason).toBe('advisory triage');
      expect(state!.openedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(state!.drainDeadline).toBeDefined();
    });

    it('sets drain deadline to now + maxDrainDurationMs', () => {
      const before = Date.now();
      breaker.trip('langchain', 'test');
      const state = breaker.getState('langchain')!;
      const deadline = state.drainDeadline!.getTime();

      // Drain deadline should be ~30s from now (within 100ms tolerance)
      expect(deadline).toBeGreaterThanOrEqual(before + 30_000 - 100);
      expect(deadline).toBeLessThanOrEqual(before + 30_000 + 100);
    });
  });

  describe('framework isolation', () => {
    it('tripping langchain does NOT affect mcp or a2a', () => {
      breaker.trip('langchain', 'test');

      expect(breaker.isOpen('langchain')).toBe(true);
      expect(breaker.isOpen('mcp')).toBe(false);
      expect(breaker.isOpen('a2a')).toBe(false);
      expect(breaker.isOpen('autogen')).toBe(false);
    });

    it('can trip multiple frameworks independently', () => {
      breaker.trip('langchain', 'reason-a');
      breaker.trip('crewai', 'reason-b');

      expect(breaker.isOpen('langchain')).toBe(true);
      expect(breaker.isOpen('crewai')).toBe(true);
      expect(breaker.isOpen('mcp')).toBe(false);

      expect(breaker.getAllStates()).toHaveLength(2);
    });
  });

  describe('reset', () => {
    it('closes the circuit for the specified framework', () => {
      breaker.trip('langchain', 'test');
      expect(breaker.isOpen('langchain')).toBe(true);

      breaker.reset('langchain');
      expect(breaker.isOpen('langchain')).toBe(false);
    });

    it('removes state entirely after reset', () => {
      breaker.trip('langchain', 'test');
      breaker.reset('langchain');
      expect(breaker.getState('langchain')).toBeUndefined();
    });

    it('resetting an already-closed framework is a no-op', () => {
      breaker.reset('mcp');
      expect(breaker.isOpen('mcp')).toBe(false);
    });

    it('reset of one framework does not affect others', () => {
      breaker.trip('langchain', 'a');
      breaker.trip('mcp', 'b');
      breaker.reset('langchain');

      expect(breaker.isOpen('langchain')).toBe(false);
      expect(breaker.isOpen('mcp')).toBe(true);
    });
  });

  describe('drain timeout', () => {
    it('drain deadline is configurable via constructor', () => {
      const shortBreaker = new FrameworkCircuitBreaker(5_000);
      const before = Date.now();
      shortBreaker.trip('a2a', 'test');
      const deadline = shortBreaker.getState('a2a')!.drainDeadline!.getTime();

      expect(deadline).toBeGreaterThanOrEqual(before + 5_000 - 100);
      expect(deadline).toBeLessThanOrEqual(before + 5_000 + 100);
    });

    it('rejects zero drain duration', () => {
      expect(() => new FrameworkCircuitBreaker(0)).toThrow(/positive finite number/);
    });

    it('can detect when drain deadline has passed', () => {
      // Use 1ms drain to simulate near-immediate expiry
      const instantBreaker = new FrameworkCircuitBreaker(1);
      instantBreaker.trip('langchain', 'immediate');
      const state = instantBreaker.getState('langchain')!;

      // Deadline should be at or very near now
      expect(state.drainDeadline!.getTime()).toBeLessThanOrEqual(Date.now() + 50);
    });
  });

  describe('getAllStates', () => {
    it('returns snapshot of all tripped frameworks', () => {
      breaker.trip('langchain', 'a');
      breaker.trip('mcp', 'b');
      breaker.trip('a2a', 'c');

      const states = breaker.getAllStates();
      expect(states).toHaveLength(3);

      const frameworks = states.map((s) => s.framework).sort();
      expect(frameworks).toEqual(['a2a', 'langchain', 'mcp']);
    });
  });
});
