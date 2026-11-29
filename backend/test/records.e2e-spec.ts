import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { RecordsController } from './../src/records/records.controller.js';
import { RecordsService } from './../src/records/records.service.js';
import { BENCH_EXERCISE, BENCH_RECORD, fakeRecordPrisma } from './record-fake.js';

const attemptId = (n: number) => `00000000-0000-4000-8000-${String(900 + n).padStart(12, '0')}`;
const body = (n: number, targetKg: number, success: boolean, warmupDone = 5) => ({
  id: attemptId(n),
  targetKg,
  success,
  warmupDone,
  startedAt: '2026-11-29T17:00:00.000Z',
  finishedAt: '2026-11-29T17:20:00.000Z',
});

describe('Records (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: ReturnType<typeof fakeRecordPrisma>;
  const http = () => request(app.getHttpServer());
  const post = (payload: object, id = BENCH_RECORD) => http().post(`/api/records/${id}/attempts`).send(payload);

  beforeEach(async () => {
    prisma = fakeRecordPrisma();
    const moduleRef = await Test.createTestingModule({
      controllers: [RecordsController],
      providers: [RecordsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterEach(() => app.close());

  it('lists the records', async () => {
    const res = await http().get('/api/records').expect(200);
    expect(res.body).toEqual([
      {
        id: BENCH_RECORD,
        exerciseId: BENCH_EXERCISE,
        exerciseName: 'Développé couché',
        equipment: 'barbell',
        targetKg: 100,
        bestKg: 95,
        lastAttemptAt: null,
      },
    ]);
  });

  it('Réussi at 100 (best 95) → 105 / 100; Raté at 105 → unchanged; Raté again → still 105', async () => {
    let res = await post(body(1, 100, true)).expect(200);
    expect(res.body).toMatchObject({ targetKg: 105, bestKg: 100, lastAttemptAt: '2026-11-29T17:20:00.000Z' });
    res = await post(body(2, 105, false)).expect(200);
    expect(res.body).toMatchObject({ targetKg: 105, bestKg: 100 });
    res = await post(body(3, 105, false)).expect(200);
    expect(res.body).toMatchObject({ targetKg: 105, bestKg: 100 });
    expect(prisma.attempts).toHaveLength(3);
  });

  it('the same attempt posted twice → 200 both times, the target raised once', async () => {
    await post(body(1, 100, true)).expect(200);
    const res = await post(body(1, 100, true)).expect(200);
    expect(res.body).toMatchObject({ targetKg: 105, bestKg: 100 });
    expect(prisma.attempts).toHaveLength(1);
  });

  it('a stale target → 409, nothing stored', async () => {
    await post(body(1, 100, true)).expect(200);
    await post(body(2, 100, true)).expect(409);
    expect(prisma.attempts).toHaveLength(1);
    expect(prisma.record.targetKg.toNumber()).toBe(105);
  });

  it('validation: warmupDone above the warm-up, bad ids, missing fields, unknown record', async () => {
    await post(body(1, 100, true, 6)).expect(400);
    await post(body(1, 100, true, -1)).expect(400);
    await post({ ...body(1, 100, true), id: 'x' }).expect(400);
    await post({ ...body(1, 100, true), finishedAt: '2026-11-29T16:00:00.000Z' }).expect(400);
    await post({ ...body(1, 100, true), extra: 1 }).expect(400);
    await post({ targetKg: 100 }).expect(400);
    await post(body(1, 100, true), 'x').expect(400);
    await post(body(1, 100, true), attemptId(77)).expect(404);
    expect(prisma.attempts).toHaveLength(0);
  });
});
