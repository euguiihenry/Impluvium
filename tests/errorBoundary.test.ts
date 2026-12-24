import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { getObservabilitySnapshot, resetObservability } from '../src/lib/observability';

describe('ErrorBoundary (error capture, observability & reset)', () => {
  beforeEach(() => {
    resetObservability();
  });

  it('derives error state and records caught errors in observability', () => {
    const err = new Error('Falha simulada no módulo Ratio');
    const nextState = ErrorBoundary.getDerivedStateFromError(err);
    expect(nextState).toEqual({ error: err });

    const boundary = new ErrorBoundary({
      children: null,
      scope: 'module:priority',
      resetKey: 'priority',
    });
    boundary.componentDidCatch(err, {
      componentStack: '\n    at PriorityModule\n    at Suspense',
    });

    const snap = getObservabilitySnapshot();
    expect(snap.errorsCount).toBe(1);
    expect(snap.recentErrors[0].source).toBe('module:priority');
    expect(snap.recentErrors[0].message).toBe('Falha simulada no módulo Ratio');
    expect(snap.recentErrors[0].tags?.componentStack).toBe('at PriorityModule');
  });

  it('clears error state automatically when resetKey changes', () => {
    const boundary = new ErrorBoundary({
      children: null,
      scope: 'module:priority',
      resetKey: 'calendar',
    });
    const setStateCalls: Array<{ error: Error | null }> = [];
    boundary.state = { error: new Error('Boom') };
    boundary.setState = ((partial: { error: Error | null }) => {
      setStateCalls.push(partial);
    }) as typeof boundary.setState;

    boundary.componentDidUpdate({
      children: null,
      scope: 'module:priority',
      resetKey: 'priority',
    });

    expect(setStateCalls).toEqual([{ error: null }]);
  });
});
