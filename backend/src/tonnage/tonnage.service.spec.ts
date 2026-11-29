import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TonnageService } from './tonnage.service.js';

const row = (weight: number, reps: number, equipment: string, finishedAt: string) => ({
  weight: new Prisma.Decimal(weight),
  reps,
  sessionExercise: { exercise: { equipment }, session: { finishedAt: new Date(finishedAt) } },
});

const attempt = (targetKg: number, warmupDone: number, success: boolean, finishedAt: string) => ({
  targetKg: new Prisma.Decimal(targetKg),
  warmupDone,
  success,
  finishedAt: new Date(finishedAt),
  recordLift: { exercise: { equipment: 'barbell' } },
});

describe('TonnageService.summary', () => {
  // Wednesday 28 October 2026: the week started on Monday 26 (Europe/Paris).
  const now = new Date('2026-10-28T12:00:00Z');
  const rows = [
    // Barbell 60 × 10·10·10·8 last week → 2 280 kg.
    ...[10, 10, 10, 8].map((reps) => row(60, reps, 'barbell', '2026-10-20T18:00:00Z')),
    // Dumbbells 14 × 10·10·9·9 this week → 2 × 14 × 38 = 1 064 kg.
    ...[10, 10, 9, 9].map((reps) => row(14, reps, 'dumbbell', '2026-10-27T18:00:00Z')),
    // Sunday 23:30 UTC is already Monday in Paris: this week.
    row(100, 1, 'machine', '2026-10-25T23:30:00Z'),
  ];
  let attempts: ReturnType<typeof attempt>[] = [];
  let where: unknown;
  let attemptWhere: unknown;
  const prisma = {
    sessionSet: {
      findMany: (args: { where: unknown }) => {
        where = args.where;
        return Promise.resolve(rows);
      },
    },
    recordAttempt: {
      findMany: (args: { where: unknown }) => {
        attemptWhere = args.where;
        return Promise.resolve(attempts);
      },
    },
  };
  const service = new TonnageService(prisma as unknown as PrismaService);
  beforeEach(() => {
    attempts = [];
  });

  it('all time and this week, × 2 for dumbbells', async () => {
    expect(await service.summary(undefined, now)).toEqual({ totalKg: 2280 + 1064 + 100, weekKg: 1064 + 100 });
  });

  it('done sets of finished sessions only, bodyweight exercises ignored, one exercise when asked', async () => {
    await service.summary('x1', now);
    expect(where).toMatchObject({
      done: true,
      sessionExercise: {
        exerciseId: 'x1',
        exercise: { equipment: { not: 'bodyweight' } },
        session: { finishedAt: { not: null } },
      },
    });
    expect(attemptWhere).toEqual({ recordLift: { exercise: { id: 'x1', equipment: { not: 'bodyweight' } } } });
  });

  it('record attempts count: 100 kg, 5 warm-ups, Réussi = 930 kg (this week); Raté = 830 kg (last week)', async () => {
    attempts = [attempt(100, 5, true, '2026-10-27T18:00:00Z'), attempt(100, 5, false, '2026-10-21T18:00:00Z')];
    expect(await service.summary(undefined, now)).toEqual({
      totalKg: 2280 + 1064 + 100 + 930 + 830,
      weekKg: 1064 + 100 + 930,
    });
  });
});
