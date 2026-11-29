import { nextRecordTarget, recordWarmup } from '@healthmanager/shared';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { num } from '../common/decimal.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FinishAttemptDto } from './dto/finish-attempt.dto.js';
import { RecordLiftDto } from './dto/record-lift.dto.js';

const INCLUDE = {
  exercise: { select: { name: true, equipment: true } },
  attempts: { select: { finishedAt: true }, orderBy: { finishedAt: 'desc' }, take: 1 },
} satisfies Prisma.RecordLiftInclude;

type RecordRow = Prisma.RecordLiftGetPayload<{ include: typeof INCLUDE }>;

export function toRecordLiftDto(record: RecordRow): RecordLiftDto {
  return {
    id: record.id,
    exerciseId: record.exerciseId,
    exerciseName: record.exercise.name,
    equipment: record.exercise.equipment,
    targetKg: num(record.targetKg),
    bestKg: record.bestKg === null ? null : num(record.bestKg),
    lastAttemptAt: record.attempts[0]?.finishedAt.toISOString() ?? null,
  };
}

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

@Injectable()
export class RecordsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<RecordLiftDto[]> {
    const records = await this.prisma.recordLift.findMany({
      include: INCLUDE,
      orderBy: { exercise: { name: 'asc' } },
    });
    return records.map(toRecordLiftDto);
  }

  /**
   * Terminé, in one transaction: the attempt is stored and the record moves (Réussi: best = target, target + 5;
   * Raté: unchanged). An attempt already stored (a retry after a lost response) changes nothing.
   */
  async attempt(id: string, dto: FinishAttemptDto): Promise<RecordLiftDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const record = await tx.recordLift.findUnique({ where: { id } });
        if (!record) throw new NotFoundException('Record not found');
        const stored = await tx.recordAttempt.findUnique({ where: { id: dto.id } });
        if (stored) {
          if (stored.recordLiftId !== id) throw new ConflictException('This attempt belongs to another record');
          return this.get(tx, id);
        }
        const current = { targetKg: num(record.targetKg), bestKg: record.bestKg === null ? null : num(record.bestKg) };
        if (dto.targetKg !== current.targetKg) {
          throw new ConflictException(`The record's target is now ${current.targetKg} kg`);
        }
        if (dto.warmupDone > recordWarmup(dto.targetKg).length) {
          throw new BadRequestException('warmupDone is above the number of warm-up sets');
        }
        if (new Date(dto.finishedAt) < new Date(dto.startedAt)) {
          throw new BadRequestException('finishedAt is before startedAt');
        }
        await tx.recordAttempt.create({
          data: {
            id: dto.id,
            recordLiftId: id,
            targetKg: dto.targetKg,
            success: dto.success,
            warmupDone: dto.warmupDone,
            startedAt: new Date(dto.startedAt),
            finishedAt: new Date(dto.finishedAt),
          },
        });
        const next = nextRecordTarget(current, dto.success);
        await tx.recordLift.update({ where: { id }, data: { targetKg: next.targetKg, bestKg: next.bestKg } });
        return this.get(tx, id);
      });
    } catch (error) {
      // The same attempt sent twice at once: the other request stored it.
      if (!isUniqueViolation(error)) throw error;
      return this.get(this.prisma, id);
    }
  }

  private async get(db: Pick<Prisma.TransactionClient, 'recordLift'>, id: string): Promise<RecordLiftDto> {
    return toRecordLiftDto(await db.recordLift.findUniqueOrThrow({ where: { id }, include: INCLUDE }));
  }
}
