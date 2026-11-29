import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { RecordsService } from './records.service.js';

const record = {
  id: 'r1',
  exerciseId: 'x1',
  targetKg: new Prisma.Decimal(105),
  bestKg: new Prisma.Decimal(100),
  exercise: { name: 'Développé couché', equipment: 'barbell' },
  attempts: [{ finishedAt: new Date('2026-11-29T17:20:00Z') }],
};

const dto = {
  id: 'a1',
  targetKg: 100,
  success: true,
  warmupDone: 5,
  startedAt: '2026-11-29T17:00:00Z',
  finishedAt: '2026-11-29T17:20:00Z',
};

describe('RecordsService.attempt', () => {
  it('the same attempt stored meanwhile by a concurrent request (unique violation) → the record as it is now', async () => {
    const prisma = {
      $transaction: () => Promise.reject(Object.assign(new Error('unique'), { code: 'P2002' })),
      recordLift: { findUniqueOrThrow: () => Promise.resolve(record) },
    };
    const service = new RecordsService(prisma as unknown as PrismaService);
    expect(await service.attempt('r1', dto)).toEqual({
      id: 'r1',
      exerciseId: 'x1',
      exerciseName: 'Développé couché',
      equipment: 'barbell',
      targetKg: 105,
      bestKg: 100,
      lastAttemptAt: '2026-11-29T17:20:00.000Z',
    });
  });

  it('any other error is rethrown', async () => {
    const prisma = { $transaction: () => Promise.reject(new Error('down')) };
    const service = new RecordsService(prisma as unknown as PrismaService);
    await expect(service.attempt('r1', dto)).rejects.toThrow('down');
  });
});
