import { Navigate, Route, Routes, useLocation, type Location } from 'react-router-dom'
import { AccessGate } from './core/access/AccessGate'
import { launchPath } from './core/modules'
import { ModalFrame } from './core/ui/ModalFrame'
import { ToastProvider } from './core/ui/Toast'
import { fr } from './i18n/fr'
import DayPage from './modules/food/pages/DayPage'
import GoalPage from './modules/food/pages/GoalPage'
import MealEditorPage from './modules/food/pages/MealEditorPage'
import MealsPage from './modules/food/pages/MealsPage'
import WeekPage from './modules/food/pages/WeekPage'
import { GOAL_PATH, MEALS_PATH } from './modules/food/routes'
import FinanceLineSheet from './modules/finance/components/FinanceLineSheet'
import MonMoisPage from './modules/finance/pages/MonMoisPage'
import { FINANCE_PATH, NEW_FINANCE_LINE_PATH } from './modules/finance/routes'
import ExerciseEditPage from './modules/muscu/pages/ExerciseEditPage'
import ExercisePage from './modules/muscu/pages/ExercisePage'
import ExercisesPage from './modules/muscu/pages/ExercisesPage'
import HomePage from './modules/muscu/pages/HomePage'
import ProgramPage from './modules/muscu/pages/ProgramPage'
import RecordPage from './modules/muscu/pages/RecordPage'
import SessionExercisePage from './modules/muscu/pages/SessionExercisePage'
import SessionPage from './modules/muscu/pages/SessionPage'
import SessionSupersetPage from './modules/muscu/pages/SessionSupersetPage'
import WorkoutEditPage from './modules/muscu/pages/WorkoutEditPage'
import { EXERCISES_PATH, MUSCU_PATH, NEW_EXERCISE_PATH, NEW_WORKOUT_PATH } from './modules/muscu/routes'

export default function App() {
  const location = useLocation()
  // Opened with state.background: render that page underneath and this route as a dialog.
  const background = (location.state as { background?: Location } | null)?.background

  return (
    <AccessGate>
      <ToastProvider>
        <Routes location={background ?? location}>
          <Route path="/jour" element={<DayPage />} />
          <Route path="/jour/:date" element={<DayPage />} />
          <Route path="/semaine" element={<WeekPage />} />
          <Route path="/semaine/:monday" element={<WeekPage />} />
          <Route path={GOAL_PATH} element={<GoalPage />} />
          <Route path={MEALS_PATH} element={<MealsPage />} />
          <Route path={`${MEALS_PATH}/nouveau`} element={<MealEditorPage />} />
          <Route path={`${MEALS_PATH}/:id`} element={<MealEditorPage />} />
          <Route path={MUSCU_PATH} element={<HomePage />} />
          <Route path={EXERCISES_PATH} element={<ExercisesPage />} />
          <Route path={NEW_EXERCISE_PATH} element={<ExerciseEditPage />} />
          <Route path={`${EXERCISES_PATH}/:id`} element={<ExercisePage />} />
          <Route path={`${EXERCISES_PATH}/:id/modifier`} element={<ExerciseEditPage />} />
          <Route path={NEW_WORKOUT_PATH} element={<WorkoutEditPage />} />
          <Route path="/muscu/seances/:id" element={<WorkoutEditPage />} />
          <Route path="/muscu/programmes/:id" element={<ProgramPage />} />
          <Route path="/muscu/seance/:sessionId" element={<SessionPage />} />
          <Route path="/muscu/seance/:sessionId/:entryId" element={<SessionExercisePage />} />
          <Route path="/muscu/seance/:sessionId/superset/:entryId" element={<SessionSupersetPage />} />
          <Route path="/muscu/records/:recordId" element={<RecordPage />} />
          <Route path={FINANCE_PATH} element={<MonMoisPage />} />
          <Route path={NEW_FINANCE_LINE_PATH} element={<FinanceLineSheet />} />
          <Route path={`${FINANCE_PATH}/:id`} element={<FinanceLineSheet />} />
          <Route path="*" element={<Navigate to={launchPath()} replace />} />
        </Routes>
        {background && (
          <Routes>
            <Route
              path={GOAL_PATH}
              element={
                <ModalFrame label={fr.goal.title}>
                  <GoalPage />
                </ModalFrame>
              }
            />
            <Route
              path={`${MEALS_PATH}/nouveau`}
              element={
                <ModalFrame label={fr.meal.newTitle}>
                  <MealEditorPage />
                </ModalFrame>
              }
            />
            <Route
              path={MEALS_PATH}
              element={
                <ModalFrame label={fr.add.myMeals}>
                  <MealsPage />
                </ModalFrame>
              }
            />
            <Route
              path={`${MEALS_PATH}/:id`}
              element={
                <ModalFrame label={fr.meal.editTitle}>
                  <MealEditorPage />
                </ModalFrame>
              }
            />
            <Route
              path={NEW_FINANCE_LINE_PATH}
              element={
                <ModalFrame label={fr.finance.addTitle}>
                  <FinanceLineSheet />
                </ModalFrame>
              }
            />
            <Route
              path={`${FINANCE_PATH}/:id`}
              element={
                <ModalFrame label={fr.finance.editTitle}>
                  <FinanceLineSheet />
                </ModalFrame>
              }
            />
            <Route path="*" element={null} />
          </Routes>
        )}
      </ToastProvider>
    </AccessGate>
  )
}
