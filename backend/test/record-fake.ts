import { Prisma } from '../src/generated/prisma/client.js';

export const BENCH_RECORD = '00000000-0000-4000-8000-000000000501';
export const BENCH_EXERCISE = '00000000-0000-4000-8000-000000000003';

interface Attempt {
  id: string;
  recordLiftId: string;
  targetKg: Prisma.Decimal;
  success: boolean;
  warmupDone: number;
  startedAt: Date;
  finishedAt: Date;
}

/** In-memory RecordLift / RecordAttempt: the bench at 100 kg (record 95 kg). */
export function fakeRecordPrisma() {
  const exercise = { name: 'Développé couché', equipment: 'barbell' };
  const record = {
    id: BENCH_RECORD,
    exerciseId: BENCH_EXERCISE,
    targetKg: new Prisma.Decimal(100),
    bestKg: new Prisma.Decimal(95) as Prisma.Decimal | null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
  const attempts: Attempt[] = [];
  const withIncludes = () => {
    const last = [...attempts].sort((a, b) => b.finishedAt.getTime() - a.finishedAt.getTime())[0];
    return { ...record, exercise, attempts: last ? [{ finishedAt: last.finishedAt }] : [] };
  };
  const find = ({ where }: { where: { id: string } }) =>
    Promise.resolve(where.id === record.id ? withIncludes() : null);

  const prisma = {
    attempts,
    record,
    recordLift: {
      findMany: () => Promise.resolve([withIncludes()]),
      findUnique: find,
      findUniqueOrThrow: async (args: { where: { id: string } }) => (await find(args))!,
      update: ({ data }: { data: { targetKg: number; bestKg: number | null } }) => {
        record.targetKg = new Prisma.Decimal(data.targetKg);
        record.bestKg = data.bestKg === null ? null : new Prisma.Decimal(data.bestKg);
        return Promise.resolve(record);
      },
    },
    recordAttempt: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Promise.resolve(attempts.find((a) => a.id === where.id) ?? null),
      create: ({ data }: { data: Omit<Attempt, 'targetKg'> & { targetKg: number } }) => {
        const attempt = { ...data, targetKg: new Prisma.Decimal(data.targetKg) };
        attempts.push(attempt);
        return Promise.resolve(attempt);
      },
    },
    $transaction: <T>(run: (tx: unknown) => Promise<T>) => run(prisma),
  };
  return prisma;
}
