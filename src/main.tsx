import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import './index.css'

const RatingWorkbench = lazy(() => import('./RatingWorkbench'))
const ReviewWorkbench = lazy(() => import('./ReviewWorkbench'))
const PairwiseEvaluationWorkbench = lazy(() => import('./PairwiseEvaluationWorkbench'))
const LecturerWorkbench = lazy(() => import('./LecturerWorkbench'))
const G1Workbench = lazy(() => import('./G1Workbench'))
const AdjudicationWorkbench = lazy(() => import('./AdjudicationWorkbench'))
const workflow = new URLSearchParams(window.location.search).get('workflow')
const g1Mode = workflow === 'g1'
const lecturerMode = workflow === 'lecturer'
const lecturerApiMode = lecturerMode && new URLSearchParams(window.location.search).get('source') === 'api'
const reviewMode = workflow === 'review'
const adjudicationMode = workflow === 'adjudication'
const pairwiseMode = workflow !== 'evaluation' && !reviewMode && !adjudicationMode
document.title = g1Mode ? 'PReBi · G1 Feedback' : lecturerMode ? lecturerApiMode ? 'PReBi · Lokale API-Integration' : 'PReBi · Dozierenden-Demo' : reviewMode ? 'PReBi · Feedbackprüfung' : adjudicationMode ? 'PReBi · Expertenadjudikation' : pairwiseMode ? 'PReBi · Expertenevaluation' : 'PReBi · Expertenbewertung'
createRoot(document.getElementById('root')!).render(g1Mode ? <Suspense fallback={<main><p role="status">G1-Workflow wird geladen …</p></main>}><G1Workbench /></Suspense> : lecturerMode ? <Suspense fallback={<main><p role="status">Dozierenden-Workflow wird geladen …</p></main>}><LecturerWorkbench apiMode={lecturerApiMode} /></Suspense> : reviewMode ? <Suspense fallback={<main><p role="status">Feedbackprüfung wird geladen …</p></main>}><ReviewWorkbench /></Suspense> : adjudicationMode
  ? <Suspense fallback={<main><p role="status">Adjudikationsworkflow wird geladen …</p></main>}><AdjudicationWorkbench /></Suspense> : pairwiseMode
  ? <Suspense fallback={<main className="evaluation-start"><p className="start-description">Expertenevaluation wird geladen …</p></main>}><PairwiseEvaluationWorkbench /></Suspense>
  : <Suspense fallback={<main><p role="status">Expertenbewertung wird geladen …</p></main>}><RatingWorkbench /></Suspense>)