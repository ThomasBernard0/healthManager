import { attemptTonnage, parisToday, setTonnage, weekStart } from '@healthmanager/shared';
import { Injectable } from '@nestjs/common';
import { num } from '../common/decimal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TonnageDto } from './dto/tonnage.dto.js';

@Injectable()
export class TonnageService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Every non-bodyweight exercise, or only `exerciseId`: done sets of finished sessions, plus finished record
   * attempts (ticked warm-up sets, and the final bar if it went up). The week is the one of `now`.
   */
  async summary(exerciseId?: string, now = new Date()): Promise<TonnageDto> {
    const exercise = { ...(exerciseId ? { id: exerciseId } : {}), equipment: { not: 'bodyweight' as const } };
    const [sets, attempts] = await Promise.all([
      this.prisma.sessionSet.findMany({
        where: {
          done: true,
          weight: { not: null },
          reps: { not: null },
          sessionExercise: {
            ...(exerciseId ? { exerciseId } : {}),
            exercise: { equipment: { not: 'bodyweight' } },
            session: { finishedAt: { not: null } },
          },
        },
        select: {
          weight: true,
          reps: true,
          sessionExercise: { select: { exercise: { select: { equipment: true } }, session: { select: { finishedAt: true } } } },
        },
      }),
      this.prisma.recordAttempt.findMany({
        where: { recordLift: { exercise } },
        select: {
          targetKg: true,
          warmupDone: true,
          success: true,
          finishedAt: true,
          recordLift: { select: { exercise: { select: { equipment: true } } } },
        },
      }),
    ]);
    const monday = weekStart(parisToday(now));
    let totalKg = 0;
    let weekKg = 0;
    const add = (kg: number, finishedAt: Date) => {
      totalKg += kg;
      if (parisToday(finishedAt) >= monday) weekKg += kg;
    };
    for (const s of sets) {
      add(setTonnage(num(s.weight!), s.reps!, s.sessionExercise.exercise.equipment), s.sessionExercise.session.finishedAt!);
    }
    for (const a of attempts) {
      const attempt = { targetKg: num(a.targetKg), warmupDone: a.warmupDone, success: a.success };
      add(attemptTonnage(attempt, a.recordLift.exercise.equipment), a.finishedAt);
    }
    return { totalKg, weekKg };
  }
}
