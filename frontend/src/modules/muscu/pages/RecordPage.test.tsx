import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { recordsAttempt, recordsList } from '../../../api/generated/endpoints/records/records'
import type { RecordLiftDto } from '../../../api/generated/model'
import { clearLocalAttempt, readLocalAttempt, resetLocalAttemptCache, saveLocalAttempt } from '../offline/attemptStore'
import { newAttempt } from '../offline/localAttempt'
import { clearLocalSession, saveLocalSession } from '../offline/store'
import RecordPage from './RecordPage'

vi.mock('../../../api/generated/endpoints/records/records', () => ({ recordsAttempt: vi.fn(), recordsList: vi.fn() }))

const BENCH: RecordLiftDto = {
  id: 'r1',
  exerciseId: 'x1',
  exerciseName: 'Développé couché',
  equipment: 'barbell',
  targetKg: 100,
  bestKg: 95,
  lastAttemptAt: null,
}

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>
}

/** Opened from Accueil, which passes the record it shows. */
function renderRecord(state: unknown = { record: BENCH }) {
  return render(
    <MemoryRouter initialEntries={['/muscu', { pathname: '/muscu/records/r1', state }]} initialIndex={1}>
      <Routes>
        <Route path="/muscu" element={<Where />} />
        <Route path="/muscu/records/:recordId" element={<RecordPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const rows = () => within(screen.getByRole('region', { name: 'Échauffement' })).getAllByRole('listitem')
const timer = () => screen.getByRole('button', { name: /Série faite, lancer le repos|Échauffement terminé/ })

beforeEach(async () => {
  vi.resetAllMocks()
  await Promise.all([clearLocalAttempt(), clearLocalSession()])
})

describe('Record session', () => {
  it('starts with the warm-up, the timer idle on 1:00 and Terminé disabled; nothing stored yet', async () => {
    renderRecord()
    expect(await screen.findByRole('heading', { name: 'Développé couché' })).toBeInTheDocument()
    expect(screen.getByText('Record actuel 95 kg')).toBeInTheDocument()
    expect(rows().map((r) => r.textContent)).toEqual(['20 kg× 10', '50 kg× 5', '70 kg× 3', '80 kg× 1', '90 kg× 1'])
    expect(timer()).toHaveTextContent('1:00')
    expect(screen.getByRole('region', { name: 'Barre finale' })).toHaveTextContent('100 kg× 1')
    expect(screen.getByRole('button', { name: 'Terminé' })).toBeDisabled()
    expect(await readLocalAttempt()).toBeNull()
    expect(recordsList).not.toHaveBeenCalled()
  })

  it('a tap ticks the set to do and starts its rest: the timer is the only focus, a tap during it does nothing', async () => {
    const user = userEvent.setup()
    renderRecord()
    expect((await screen.findAllByRole('listitem'))[0].className).toMatch(/current/)
    await user.click(screen.getByRole('button', { name: 'Série faite, lancer le repos' }))
    await waitFor(() => expect(within(rows()[0]).getByRole('img', { name: 'Fait' })).toBeInTheDocument())
    expect(timer()).toHaveTextContent(/^1:00|0:59$/)
    // During the rest no row is highlighted.
    expect(rows().filter((r) => /current/.test(r.className))).toHaveLength(0)
    expect(rows()[1].className).toMatch(/upcoming/)
    const stored = await readLocalAttempt()
    await user.click(timer())
    expect(within(rows()[1]).queryByRole('img', { name: 'Fait' })).toBeNull()
    expect(await readLocalAttempt()).toEqual(stored)
    expect(stored).toMatchObject({ recordId: 'r1', warmupDone: 1, targetKg: 100, result: null })
    expect(stored!.restEndsAt! - Date.now()).toBeGreaterThan(55_000)
  })

  it('at the end of the rest: back to the set to do, the timer idle on its rest', async () => {
    await saveLocalAttempt({ ...newAttempt(BENCH, 'a1', new Date()), warmupDone: 2, restEndsAt: Date.now() - 1000 })
    renderRecord()
    await screen.findByRole('heading', { name: 'Développé couché' })
    expect(rows()[2].className).toMatch(/current/)
    expect(timer()).toHaveTextContent('2:30')
  })

  it('reopened during a rest: same ticked sets, the countdown from the same end', async () => {
    await saveLocalAttempt({ ...newAttempt(BENCH, 'a1', new Date()), warmupDone: 2, restEndsAt: Date.now() + 72_000 })
    resetLocalAttemptCache()
    renderRecord(null)
    await screen.findByRole('heading', { name: 'Développé couché' })
    expect(rows().filter((r) => within(r).queryByRole('img', { name: 'Fait' }))).toHaveLength(2)
    expect(timer()).toHaveTextContent(/1:12|1:11/)
  })

  it('warm-up all ticked and rested: timer over, the final card ready; Réussi → Nouveau record, Terminé sends it', async () => {
    await saveLocalAttempt({ ...newAttempt(BENCH, 'a1', new Date('2026-11-29T17:00:00Z')), warmupDone: 5 })
    vi.mocked(recordsAttempt).mockResolvedValue({ ...BENCH, targetKg: 105, bestKg: 100 })
    const user = userEvent.setup()
    renderRecord()
    expect(await screen.findByRole('button', { name: 'Échauffement terminé' })).toBeDisabled()
    expect(timer()).toHaveTextContent('0:00')
    await user.click(screen.getByRole('button', { name: 'Réussi' }))
    const strip = await screen.findByRole('status')
    expect(strip).toHaveTextContent('Nouveau recordProchain objectif 105 kg')
    expect(screen.queryByRole('button', { name: 'Raté' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Terminé' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/muscu'))
    expect(recordsAttempt).toHaveBeenCalledWith('r1', {
      id: 'a1',
      targetKg: 100,
      success: true,
      warmupDone: 5,
      startedAt: '2026-11-29T17:00:00.000Z',
      finishedAt: expect.any(String),
    })
    expect(await readLocalAttempt()).toBeNull()
  })

  it('Raté (warm-up skipped) → Objectif maintenu; no connection at Terminé → "Pas de connexion", everything kept', async () => {
    vi.mocked(recordsAttempt).mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'))
    const user = userEvent.setup()
    renderRecord()
    await user.click(await screen.findByRole('button', { name: 'Raté' }))
    expect(await screen.findByRole('status')).toHaveTextContent('RatéObjectif maintenu à 100 kg')
    await user.click(screen.getByRole('button', { name: 'Terminé' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Pas de connexion')
    expect(await readLocalAttempt()).toMatchObject({ result: 'fail', warmupDone: 0 })
  })

  it('offline: Terminé is disabled', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false)
    await saveLocalAttempt({ ...newAttempt(BENCH, 'a1', new Date()), result: 'success' })
    renderRecord()
    expect(await screen.findByRole('button', { name: 'Terminé, connexion requise' })).toBeDisabled()
    vi.restoreAllMocks()
  })

  it('✕ → Abandonner la séance ? Continuer closes it; Abandonner deletes the local attempt, nothing sent', async () => {
    await saveLocalAttempt({ ...newAttempt(BENCH, 'a1', new Date()), warmupDone: 3 })
    const user = userEvent.setup()
    renderRecord()
    await user.click(await screen.findByRole('button', { name: 'Abandonner la séance' }))
    const sheet = await screen.findByRole('dialog', { name: 'Abandonner la séance ?' })
    await user.click(within(sheet).getByRole('button', { name: 'Continuer' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Abandonner la séance' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Abandonner' }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/muscu'))
    expect(await readLocalAttempt()).toBeNull()
    expect(recordsAttempt).not.toHaveBeenCalled()
  })

  it('opened without Accueil: the record comes from the API', async () => {
    vi.mocked(recordsList).mockResolvedValue([BENCH])
    renderRecord(null)
    expect(await screen.findByRole('heading', { name: 'Développé couché' })).toBeInTheDocument()
  })

  it('a séance in progress on this device: back to Accueil', async () => {
    await saveLocalSession({ id: 's5', workoutId: 'pull', workoutName: 'Pull', startedAt: '2026-10-10T08:00:00.000Z', exercises: [] })
    renderRecord()
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/muscu'))
  })
})
