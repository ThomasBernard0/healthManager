import { nextRecordTarget, recordWarmup } from '@healthmanager/shared'
import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { recordsAttempt, recordsList } from '../../../api/generated/endpoints/records/records'
import type { RecordLiftDto } from '../../../api/generated/model'
import { isNetworkError } from '../../../api/http'
import { invalidateData } from '../../../core/dataVersion'
import { Check, Close, CloudOff, Timer, Trophy } from '../../../core/ui/icons'
import { Sheet } from '../../../core/ui/Sheet'
import form from '../../../core/ui/form.module.css'
import { useAsync } from '../../../core/useAsync'
import { useOnline } from '../../../core/useOnline'
import { fr } from '../../../i18n/fr'
import { MuscuLayout } from '../components/MuscuLayout'
import { formatRest, formatWeight } from '../format'
import { clearLocalAttempt, saveLocalAttempt, useLocalAttempt } from '../offline/attemptStore'
import { attemptBody, newAttempt, tapTimer, timerState, warmupFinished, type LocalAttempt } from '../offline/localAttempt'
import { useLocalSession } from '../offline/store'
import { MUSCU_PATH, recordPath } from '../routes'
import page from './page.module.css'
import styles from './RecordPage.module.css'

/** Accueil passes the record it shows, so starting needs no request. */
export interface RecordLocationState {
  record?: RecordLiftDto
}

const kg = (weight: number) => fr.muscu.record.kg(formatWeight(weight))

/**
 * Record session: a one-rep-max attempt, outside the rotation. Fixed warm-up (ticked with the timer), then the
 * final bar, Réussi or Raté. Runs on the device copy; only Terminé needs the connection.
 */
export default function RecordPage() {
  const { recordId = '' } = useParams()
  const attempt = useLocalAttempt()
  const session = useLocalSession()

  if (attempt === undefined || session === undefined) return null
  // A séance in progress: no record attempt alongside it.
  if (session) return <Navigate to={MUSCU_PATH} replace />
  // One attempt in progress at a time: that one comes first.
  if (attempt && attempt.recordId !== recordId) return <Navigate to={recordPath(attempt.recordId)} replace />
  return (
    <MuscuLayout>
      {attempt ? <RecordSession attempt={attempt} stored /> : <Start recordId={recordId} />}
    </MuscuLayout>
  )
}

/** Nothing on the device yet: the attempt starts here, written to the device at its first change. */
function Start({ recordId }: { recordId: string }) {
  const passed = (useLocation().state as RecordLocationState | null)?.record
  const known = passed?.id === recordId ? passed : undefined
  // Opened without Accueil (reload, link): the record comes from the API.
  const list = useAsync(() => (known ? Promise.resolve([known]) : recordsList()), `records#${recordId}#${!!known}`)
  const record = list.data?.find((r) => r.id === recordId)

  if (list.status === 'error' && !list.data) {
    return (
      <div className={page.alert} role="alert">
        <span className={form.error}>{fr.common.loadError}</span>
        <button type="button" className={form.secondary} onClick={list.reload}>
          {fr.common.retry}
        </button>
      </div>
    )
  }
  if (list.data && !record) return <Navigate to={MUSCU_PATH} replace />
  return record ? <Draft record={record} /> : null
}

function Draft({ record }: { record: RecordLiftDto }) {
  const [attempt] = useState(() => newAttempt(record, crypto.randomUUID(), new Date()))
  return <RecordSession attempt={attempt} stored={false} />
}

/**
 * The time, ticking: rests count down to their end timestamp, so a lock or a reload loses nothing.
 * `sync` sets it at once (a tap), so a new rest never shows a stale second.
 */
function useNow(): [number, (now: number) => void] {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  return [now, setNow]
}

function RecordSession({ attempt, stored }: { attempt: LocalAttempt; stored: boolean }) {
  const navigate = useNavigate()
  const online = useOnline()
  const [abandoning, setAbandoning] = useState(false)
  const [finishing, setFinishing] = useState<'idle' | 'busy' | 'error' | 'offline'>('idle')
  const warmup = recordWarmup(attempt.targetKg)
  const [now, syncNow] = useNow()
  const timer = timerState(attempt, now)
  const ready = warmupFinished(attempt)

  const change = (next: LocalAttempt) => void saveLocalAttempt(next)

  async function abandon() {
    if (stored) await clearLocalAttempt()
    navigate(MUSCU_PATH, { replace: true })
  }

  /** Terminé: the local copy is deleted only once the server stored the attempt. */
  async function finish() {
    setFinishing('busy')
    try {
      await recordsAttempt(attempt.recordId, attemptBody(attempt, new Date()))
    } catch (error) {
      setFinishing(isNetworkError(error) ? 'offline' : 'error')
      return
    }
    await clearLocalAttempt()
    invalidateData()
    navigate(MUSCU_PATH, { replace: true })
  }

  return (
    <>
      <header className={styles.header}>
        <button
          type="button"
          className={page.iconButton}
          aria-label={fr.muscu.record.abandonLabel}
          onClick={() => setAbandoning(true)}
        >
          <Close />
        </button>
        <span className={styles.kicker}>{fr.muscu.record.title}</span>
        {!online && (
          <span className={styles.offline} role="img" aria-label={fr.common.noConnection}>
            <CloudOff />
          </span>
        )}
      </header>

      <div className={styles.titleBlock}>
        <h1 className={styles.title}>{attempt.exerciseName}</h1>
        {attempt.bestKg !== null && <div className={styles.subtitle}>{fr.muscu.record.current(kg(attempt.bestKg))}</div>}
      </div>

      {warmup.length > 0 && (
        <section className={styles.warmup} aria-label={fr.muscu.record.warmup}>
          <h2 className={styles.label}>{fr.muscu.record.warmup}</h2>
          <ul className={styles.rows}>
            {warmup.map((set, i) => {
              // One focus at a time: the set to do, or (during a rest) the timer alone.
              const state =
                i < attempt.warmupDone
                  ? 'done'
                  : i === attempt.warmupDone && timer.kind !== 'running'
                    ? 'current'
                    : 'upcoming'
              return (
                <li key={i} className={styles[state]}>
                  <span className={styles.box} role="img" aria-label={state === 'done' ? fr.muscu.session.done : undefined}>
                    {state === 'done' && <Check size={14} strokeWidth={3} />}
                  </span>
                  <span className={styles.weight}>{kg(set.weight)}</span>
                  <span>{fr.muscu.record.reps(set.reps)}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {warmup.length > 0 && (
        <button
          type="button"
          className={styles[`timer_${timer.kind}`]}
          aria-label={timer.kind === 'over' ? fr.muscu.record.warmupOver : fr.muscu.record.startRest}
          disabled={ready}
          // During a countdown a tap does nothing (the rest can't be restarted or cut short).
          onClick={() => {
            const tappedAt = Date.now()
            const next = tapTimer(attempt, tappedAt)
            if (next === attempt) return
            syncNow(tappedAt)
            change(next)
          }}
        >
          <Timer size={28} />
          <span className={styles.timerValue}>{formatRest(timer.seconds)}</span>
        </button>
      )}

      <section className={ready ? styles.finalReady : styles.final} aria-label={fr.muscu.record.finalBar}>
        <div className={styles.finalTop}>
          <span>{fr.muscu.record.finalBar}</span>
          <Trophy size={18} />
        </div>
        <div className={styles.finalLoad}>
          <span className={styles.finalWeight}>{kg(attempt.targetKg)}</span>
          <span className={styles.finalReps}>{fr.muscu.record.reps(1)}</span>
        </div>
        {attempt.result === null ? (
          <div className={styles.results}>
            <button type="button" className={styles.fail} onClick={() => change({ ...attempt, result: 'fail' })}>
              {fr.muscu.record.fail}
            </button>
            <button type="button" className={styles.success} onClick={() => change({ ...attempt, result: 'success' })}>
              {fr.muscu.record.success}
            </button>
          </div>
        ) : attempt.result === 'success' ? (
          <div className={styles.stripSuccess} role="status">
            <span>{fr.muscu.record.newRecord}</span>
            <span className={styles.stripDetail}>
              {fr.muscu.record.nextTarget(kg(nextRecordTarget(attempt, true).targetKg))}
            </span>
          </div>
        ) : (
          <div className={styles.stripFail} role="status">
            <span>{fr.muscu.record.fail}</span>
            <span className={styles.stripDetail}>{fr.muscu.record.targetKept(kg(attempt.targetKg))}</span>
          </div>
        )}
      </section>

      {(finishing === 'error' || finishing === 'offline') && (
        <div className={form.error} role="alert">
          {finishing === 'offline' ? fr.common.noConnection : fr.common.saveError}
        </div>
      )}
      <button
        type="button"
        className={styles.finish}
        aria-label={online ? undefined : fr.muscu.record.finishOffline}
        disabled={attempt.result === null || !online || finishing === 'busy'}
        onClick={finish}
      >
        {!online && <CloudOff size={18} />}
        {fr.muscu.record.finish}
      </button>

      {abandoning && (
        <Sheet title={fr.muscu.record.confirmAbandon} onClose={() => setAbandoning(false)} focusFirst={false}>
          <div className={styles.sheetActions}>
            <button type="button" className={styles.abandon} onClick={() => void abandon()}>
              {fr.muscu.record.abandon}
            </button>
            <button type="button" className={styles.keepGoing} onClick={() => setAbandoning(false)}>
              {fr.muscu.record.keepGoing}
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
