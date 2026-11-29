import { recordWarmup } from '@healthmanager/shared'
import type { Equipment, FinishAttemptDto, RecordLiftDto } from '../../../api/generated/model'

/**
 * The record attempt in progress on the device: a snapshot of the record (so it runs and shows on Accueil
 * without the network) and what was done. Nothing reaches the server before Terminé.
 */
export interface LocalAttempt {
  /** Generated on the phone: sending it again at Terminé changes nothing. */
  id: string
  recordId: string
  exerciseName: string
  equipment: Equipment
  targetKg: number
  bestKg: number | null
  startedAt: string
  /** Warm-up sets ticked, in order. */
  warmupDone: number
  /** End of the rest that is running (ms since epoch, phone clock); null: none. */
  restEndsAt: number | null
  result: 'success' | 'fail' | null
}

export function newAttempt(record: RecordLiftDto, id: string, now: Date): LocalAttempt {
  return {
    id,
    recordId: record.id,
    exerciseName: record.exerciseName,
    equipment: record.equipment,
    targetKg: record.targetKg,
    bestKg: record.bestKg,
    startedAt: now.toISOString(),
    warmupDone: 0,
    restEndsAt: null,
    result: null,
  }
}

/**
 * The timer button: `running` (a rest counting down), `idle` (shows the rest that will follow the current set),
 * or `over` (every set ticked and the last rest over).
 */
export type TimerState = { kind: 'running' | 'idle'; seconds: number } | { kind: 'over'; seconds: 0 }

export function timerState(attempt: LocalAttempt, now: number): TimerState {
  if (attempt.restEndsAt !== null && now < attempt.restEndsAt) {
    return { kind: 'running', seconds: Math.ceil((attempt.restEndsAt - now) / 1000) }
  }
  const current = recordWarmup(attempt.targetKg)[attempt.warmupDone]
  return current ? { kind: 'idle', seconds: current.restSec } : { kind: 'over', seconds: 0 }
}

/**
 * Tap on the timer while idle: the current set is ticked and its rest starts. During a countdown it does nothing
 * (same attempt returned): a rest can't be restarted or cut short.
 */
export function tapTimer(attempt: LocalAttempt, now: number): LocalAttempt {
  if (attempt.restEndsAt !== null && attempt.restEndsAt > now) return attempt
  const current = recordWarmup(attempt.targetKg)[attempt.warmupDone]
  if (!current) return attempt
  return { ...attempt, warmupDone: attempt.warmupDone + 1, restEndsAt: now + current.restSec * 1000 }
}

/** The warm-up is all ticked: the final bar is next. */
export const warmupFinished = (attempt: LocalAttempt): boolean =>
  attempt.warmupDone >= recordWarmup(attempt.targetKg).length

/** Terminé: the attempt as the server stores it. */
export function attemptBody(attempt: LocalAttempt, finishedAt: Date): FinishAttemptDto {
  return {
    id: attempt.id,
    targetKg: attempt.targetKg,
    success: attempt.result === 'success',
    warmupDone: attempt.warmupDone,
    startedAt: attempt.startedAt,
    finishedAt: finishedAt.toISOString(),
  }
}
