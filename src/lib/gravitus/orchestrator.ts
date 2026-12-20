import { evaluateGravitus } from './engine';
import type { EvaluateGravitusInput, GravitusEvaluationResult } from './engineTypes';

export const LIGHT_DEBOUNCE_MS = 5_000;
export const STRUCTURAL_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const IDLE_THRESHOLD_MS = 50;

function scheduleLowPriority(task: () => void): void {
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    (window as Window & { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback(
      task,
    );
  } else {
    setTimeout(task, 0);
  }
}

export class GravitusOrchestrator {
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastStructuralRunAt = 0;
  private lastElapsedMs = 0;

  scheduleLightEvaluation(
    getInput: () => Omit<EvaluateGravitusInput, 'runStructural'>,
    onResult: (result: GravitusEvaluationResult) => void,
    debounceMs = LIGHT_DEBOUNCE_MS,
  ): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      const execute = () => {
        const result = evaluateGravitus({ ...getInput(), runStructural: false });
        this.lastElapsedMs = result.elapsedMs;
        onResult(result);
      };
      if (this.lastElapsedMs > IDLE_THRESHOLD_MS) {
        scheduleLowPriority(execute);
      } else {
        execute();
      }
    }, debounceMs);
  }

  runStructuralIfDue(
    input: Omit<EvaluateGravitusInput, 'runStructural'>,
    force = false,
  ): GravitusEvaluationResult | null {
    if (!force && input.now - this.lastStructuralRunAt < STRUCTURAL_INTERVAL_MS) {
      return null;
    }
    const result = evaluateGravitus({ ...input, runStructural: true });
    this.lastStructuralRunAt = input.now;
    this.lastElapsedMs = result.elapsedMs;
    return result;
  }

  dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }
}
