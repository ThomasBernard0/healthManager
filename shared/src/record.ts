import { setTonnage, type Equipment } from './muscu.js';

/** A record target moves by 5 kg (and warm-up weights are rounded to 5 kg). */
export const RECORD_STEP = 5;

/** Weight of the empty bar: the first warm-up set. */
export const EMPTY_BAR_KG = 20;

/** One warm-up set of a record attempt: shown, not logged (only ticked). */
export interface WarmupSet {
  weight: number;
  reps: number;
  /** Rest after this set, in seconds. */
  restSec: number;
}

// Empty bar, then percentages of the target.
const WARMUP: { percent: number | null; reps: number; restSec: number }[] = [
  { percent: null, reps: 10, restSec: 60 },
  { percent: 50, reps: 5, restSec: 90 },
  { percent: 70, reps: 3, restSec: 150 },
  { percent: 80, reps: 1, restSec: 180 },
  { percent: 90, reps: 1, restSec: 300 },
];

/**
 * The fixed warm-up before the final bar: 20 kg × 10, then 50 % × 5, 70 % × 3, 80 % × 1, 90 % × 1 of the target,
 * rounded to the nearest 5 kg (half up). A step at ≤ 20 kg, at or above the target, or at the previous step's
 * weight is dropped (only happens for very low targets).
 */
export function recordWarmup(targetKg: number): WarmupSet[] {
  const sets: WarmupSet[] = [];
  for (const step of WARMUP) {
    if (step.percent === null) {
      if (EMPTY_BAR_KG < targetKg) sets.push({ weight: EMPTY_BAR_KG, reps: step.reps, restSec: step.restSec });
      continue;
    }
    // Integer percent first, so 105 × 50 % is exactly 52,5 (→ 55).
    const weight = Math.round((targetKg * step.percent) / 100 / RECORD_STEP) * RECORD_STEP;
    const previous = sets.at(-1)?.weight;
    if (weight <= EMPTY_BAR_KG || weight >= targetKg || weight === previous) continue;
    sets.push({ weight, reps: step.reps, restSec: step.restSec });
  }
  return sets;
}

export interface RecordState {
  targetKg: number;
  /** Best successful attempt; null: none. */
  bestKg: number | null;
}

/** Réussi: the target becomes the record and goes up 5 kg. Raté: nothing changes (the target never goes down). */
export function nextRecordTarget(record: RecordState, success: boolean): RecordState {
  if (!success) return record;
  return {
    targetKg: record.targetKg + RECORD_STEP,
    bestKg: Math.max(record.bestKg ?? record.targetKg, record.targetKg),
  };
}

export interface FinishedAttempt {
  targetKg: number;
  /** Warm-up sets ticked, in order. */
  warmupDone: number;
  success: boolean;
}

/** Tonnage of a finished attempt: the ticked warm-up sets, plus the final bar (× 1) if it went up. */
export function attemptTonnage(attempt: FinishedAttempt, equipment: Equipment): number {
  const warmup = recordWarmup(attempt.targetKg).slice(0, attempt.warmupDone);
  const sets = [...warmup, ...(attempt.success ? [{ weight: attempt.targetKg, reps: 1 }] : [])];
  return sets.reduce((sum, s) => sum + setTonnage(s.weight, s.reps, equipment), 0);
}
