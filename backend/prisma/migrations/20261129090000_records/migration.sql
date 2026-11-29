-- Records: one-rep-max attempts on one exercise, outside the rotation (the record itself is created by SQL for now).

-- CreateTable
CREATE TABLE "RecordLift" (
    "id" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "targetKg" DECIMAL(6,1) NOT NULL,
    "bestKg" DECIMAL(6,1),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecordLift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordAttempt" (
    "id" UUID NOT NULL,
    "recordLiftId" TEXT NOT NULL,
    "targetKg" DECIMAL(6,1) NOT NULL,
    "success" BOOLEAN NOT NULL,
    "warmupDone" INTEGER NOT NULL,
    "startedAt" TIMESTAMPTZ NOT NULL,
    "finishedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "RecordAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RecordLift_exerciseId_key" ON "RecordLift"("exerciseId");

-- CreateIndex
CREATE INDEX "RecordAttempt_recordLiftId_finishedAt_idx" ON "RecordAttempt"("recordLiftId", "finishedAt");

-- AddForeignKey
ALTER TABLE "RecordLift" ADD CONSTRAINT "RecordLift_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordAttempt" ADD CONSTRAINT "RecordAttempt_recordLiftId_fkey" FOREIGN KEY ("recordLiftId") REFERENCES "RecordLift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

