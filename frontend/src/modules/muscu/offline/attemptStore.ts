import { useSyncExternalStore } from 'react'
import { idbDelete, idbGet, idbSet } from './idb'
import type { LocalAttempt } from './localAttempt'

// One record attempt in progress per device, next to the session in progress.
const ATTEMPT_KEY = 'recordAttempt'

/** undefined: not read from the device yet; null: no attempt in progress here. */
let current: LocalAttempt | null | undefined
let reading: Promise<LocalAttempt | null> | null = null
const listeners = new Set<() => void>()

function publish(attempt: LocalAttempt | null) {
  current = attempt
  for (const listener of listeners) listener()
}

/** The local attempt, read from IndexedDB once. */
export function readLocalAttempt(): Promise<LocalAttempt | null> {
  if (current !== undefined) return Promise.resolve(current)
  reading ??= idbGet<LocalAttempt>(ATTEMPT_KEY)
    .catch(() => undefined)
    .then((stored) => {
      if (current === undefined) publish(stored ?? null)
      return current ?? null
    })
  return reading
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  void readLocalAttempt()
  return () => listeners.delete(listener)
}

/** The record attempt in progress on this device (undefined while it is read). */
export function useLocalAttempt(): LocalAttempt | null | undefined {
  return useSyncExternalStore(subscribe, () => current)
}

/** Every change is written to the device before it is shown. */
export async function saveLocalAttempt(attempt: LocalAttempt): Promise<void> {
  await idbSet(ATTEMPT_KEY, attempt)
  publish(attempt)
}

/** After Terminé (sent) or Abandonner: nothing left on the device. */
export async function clearLocalAttempt(): Promise<void> {
  await idbDelete(ATTEMPT_KEY)
  publish(null)
}

/** Tests: forget what was read (the next read goes to IndexedDB again). */
export function resetLocalAttemptCache(): void {
  current = undefined
  reading = null
}
