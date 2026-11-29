import { attemptTonnage, nextRecordTarget, recordWarmup } from './record.js';

const weights = (target: number) => recordWarmup(target).map((s) => s.weight);

describe('recordWarmup', () => {
  it('100 kg: 20 × 10, 50 × 5, 70 × 3, 80 × 1, 90 × 1 with rests 1:00 / 1:30 / 2:30 / 3:00 / 5:00', () => {
    expect(recordWarmup(100)).toEqual([
      { weight: 20, reps: 10, restSec: 60 },
      { weight: 50, reps: 5, restSec: 90 },
      { weight: 70, reps: 3, restSec: 150 },
      { weight: 80, reps: 1, restSec: 180 },
      { weight: 90, reps: 1, restSec: 300 },
    ]);
  });

  it('rounds to the nearest 5 kg, half up', () => {
    expect(weights(105)).toEqual([20, 55, 75, 85, 95]);
    expect(weights(110)).toEqual([20, 55, 75, 90, 100]);
  });

  it('drops steps at ≤ 20 kg, at or above the target, or equal to the previous one (with their rest)', () => {
    // 40: 20, 20 (≤ 20), 30, 30 (repeat), 35.
    expect(recordWarmup(40)).toEqual([
      { weight: 20, reps: 10, restSec: 60 },
      { weight: 30, reps: 3, restSec: 150 },
      { weight: 35, reps: 1, restSec: 300 },
    ]);
    expect(weights(20)).toEqual([]);
  });
});

describe('nextRecordTarget', () => {
  it('Réussi at 100 (best 95) → target 105, best 100; Raté at 105 → unchanged, again → still 105', () => {
    const afterSuccess = nextRecordTarget({ targetKg: 100, bestKg: 95 }, true);
    expect(afterSuccess).toEqual({ targetKg: 105, bestKg: 100 });
    const afterFail = nextRecordTarget(afterSuccess, false);
    expect(afterFail).toEqual({ targetKg: 105, bestKg: 100 });
    expect(nextRecordTarget(afterFail, false)).toEqual({ targetKg: 105, bestKg: 100 });
  });

  it('a first success with no record yet sets it', () => {
    expect(nextRecordTarget({ targetKg: 60, bestKg: null }, true)).toEqual({ targetKg: 65, bestKg: 60 });
  });

  it('never lowers the best', () => {
    expect(nextRecordTarget({ targetKg: 100, bestKg: 110 }, true)).toEqual({ targetKg: 105, bestKg: 110 });
  });
});

describe('attemptTonnage', () => {
  it('100 kg, 5 warm-ups, Réussi: 200 + 250 + 210 + 80 + 90 + 100 = 930 kg; Raté: 830 kg', () => {
    expect(attemptTonnage({ targetKg: 100, warmupDone: 5, success: true }, 'barbell')).toBe(930);
    expect(attemptTonnage({ targetKg: 100, warmupDone: 5, success: false }, 'barbell')).toBe(830);
  });

  it('only the ticked warm-up sets; × 2 for dumbbells; bodyweight 0', () => {
    expect(attemptTonnage({ targetKg: 100, warmupDone: 2, success: false }, 'barbell')).toBe(450);
    expect(attemptTonnage({ targetKg: 100, warmupDone: 0, success: true }, 'dumbbell')).toBe(200);
    expect(attemptTonnage({ targetKg: 100, warmupDone: 5, success: true }, 'bodyweight')).toBe(0);
  });
});
