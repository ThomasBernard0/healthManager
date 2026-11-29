import { describe, expect, it } from 'vitest'
import type { RecordLiftDto } from '../../../api/generated/model'
import { attemptBody, newAttempt, tapTimer, timerState, warmupFinished } from './localAttempt'

const bench: RecordLiftDto = {
  id: 'r1',
  exerciseId: 'x1',
  exerciseName: 'Développé couché',
  equipment: 'barbell',
  targetKg: 100,
  bestKg: 95,
  lastAttemptAt: null,
}
const t0 = new Date('2026-11-29T17:00:00Z')
const start = newAttempt(bench, 'a1', t0)
const ms = t0.getTime()

describe('record attempt timer', () => {
  it('idle at the start on the rest that follows the first set (1:00)', () => {
    expect(timerState(start, ms)).toEqual({ kind: 'idle', seconds: 60 })
  })

  it('a tap ticks the current set and starts its rest; at 0 it is idle on the next rest', () => {
    const a = tapTimer(start, ms)
    expect(a.warmupDone).toBe(1)
    expect(timerState(a, ms + 500)).toEqual({ kind: 'running', seconds: 60 })
    expect(timerState(a, ms + 48_000)).toEqual({ kind: 'running', seconds: 12 })
    expect(timerState(a, ms + 60_000)).toEqual({ kind: 'idle', seconds: 90 })
  })

  it('a tap during a countdown does nothing: same attempt, warmupDone and restEndsAt unchanged', () => {
    const a = tapTimer(start, ms)
    const tapped = tapTimer(a, ms + 10_000)
    expect(tapped).toBe(a)
    expect(tapped.warmupDone).toBe(1)
    expect(tapped.restEndsAt).toBe(ms + 60_000)
  })

  it('a tap once the rest is over ticks the next set and starts its rest', () => {
    const a = tapTimer(tapTimer(start, ms), ms + 60_000)
    expect(a.warmupDone).toBe(2)
    expect(a.restEndsAt).toBe(ms + 60_000 + 90_000)
    expect(timerState(a, ms + 60_000)).toEqual({ kind: 'running', seconds: 90 })
  })

  it('the end is a timestamp: the countdown goes on from the same end after a reload', () => {
    const a = tapTimer(start, ms)
    const reloaded = JSON.parse(JSON.stringify(a)) as typeof a
    expect(timerState(reloaded, ms + 30_000)).toEqual({ kind: 'running', seconds: 30 })
  })

  it('every set ticked and the last rest over → over; a tap then does nothing', () => {
    // Each set tapped when the previous rest ends.
    let a = start
    let t = ms
    for (let i = 0; i < 5; i++) {
      a = tapTimer(a, t)
      t = a.restEndsAt!
    }
    expect(warmupFinished(a)).toBe(true)
    const lastStart = t - 300_000
    expect(timerState(a, lastStart + 1000)).toEqual({ kind: 'running', seconds: 299 })
    expect(timerState(a, t)).toEqual({ kind: 'over', seconds: 0 })
    expect(tapTimer(a, t + 100_000)).toBe(a)
  })
})

describe('attemptBody', () => {
  it('sends the ticked count and the result', () => {
    const a = { ...tapTimer(tapTimer(start, ms), ms + 60_000), result: 'success' as const }
    expect(attemptBody(a, new Date('2026-11-29T17:20:00Z'))).toEqual({
      id: 'a1',
      targetKg: 100,
      success: true,
      warmupDone: 2,
      startedAt: '2026-11-29T17:00:00.000Z',
      finishedAt: '2026-11-29T17:20:00.000Z',
    })
    expect(attemptBody({ ...a, result: 'fail' }, t0).success).toBe(false)
  })
})
