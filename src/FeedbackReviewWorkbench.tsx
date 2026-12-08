import { useEffect, useRef, useState } from 'react'
import type { EditableFeedbackContent } from './feedbackContracts'
import { latestSelectedFeedbackCheckpoint, resolveSelectedFeedbackOriginal, selectedFeedbackFinalizationEligibility, type ResearchSession, type Evaluation, type RejectionReasonCode } from './researchContracts'
import type { createFeedbackReviewWorkflow } from './feedbackReviewWorkflow'
import type { AnnotatedStudentSegment, ScopedStudentContent } from './studentFeedbackProjection'
import FeedbackRubricGuidance from './FeedbackRubricGuidance'
import { canonicalJson } from './ratingValidation'
import baselineQuestionnaire from '../questionnaires/g1.1/feedback-baseline-1.0.0.json'
import finalQuestionnaire from '../questionnaires/g1.1/feedback-final-1.0.0.json'

type ReviewWorkflow = ReturnType<typeof createFeedbackReviewWorkflow>
type ReviewDisclosure = Awaited<ReturnType<ReviewWorkflow['informedReviewDisclosure']>>
type ComparisonDisclosure = Awaited<ReturnType<ReviewWorkflow['comparisonDisclosure']>>
type BaselineDisclosure = Awaited<ReturnType<ReviewWorkflow['baselineDisclosure']>>
type EvaluationResponses = NonNullable<Evaluation['responses']>
type FeedbackCategory = keyof EditableFeedbackContent['feedback']

interface FeedbackReviewWorkbenchProps {
  session: ResearchSession
  workflow: ReviewWorkflow
  writable: boolean
  consent: boolean
  onClose(): void
  onEmergencyExport(): void
  onRegisterFlush(callback: (action: () => Promise<void>) => Promise<void>): void
}

const categoryLabels: Record<FeedbackCategory, string> = {
  strengths: 'Stärken',
  weaknesses: 'Entwicklungspunkte',
  suggestions: 'Vorschläge',
}

const dimensionLabels = { SW: 'SW', UA: 'UA', HA: 'HA' } as const
const reasonOptions: Array<{ code: RejectionReasonCode; label: string }> = [
  { code: 'CONTENT_ERROR', label: 'Inhaltlich fehlerhaft' },
  { code: 'REFLECTION_REFERENCE', label: 'Unzureichender Bezug zur Reflexion' },
  { code: 'PEDAGOGICAL_FIT', label: 'Pädagogisch nicht angemessen' },
  { code: 'TOO_GENERAL', label: 'Zu allgemein oder wenig hilfreich' },
  { code: 'REVISION_EFFORT', label: 'Zu hoher Überarbeitungsaufwand' },
  { code: 'OTHER', label: 'Sonstiges' },
]
const prerequisiteLabels = {
  modern_review_required: 'Öffnen Sie eine geeignete Rückmeldungsprüfung.',
  baseline_required: 'Schließen Sie die Ausgangsbewertung ab.',
  checkpoint_required: 'Speichern Sie die aktuelle Fassung als Prüfstand.',
  assessment_outcome_required: 'Wählen Sie ein Ergebnis für die Bewertung.',
  feedback_outcome_required: 'Wählen Sie ein Ergebnis für die qualitative Rückmeldung.',
  final_questionnaire_required: 'Reichen Sie den Abschlussfragebogen ein oder überspringen Sie ihn ausdrücklich.',
  nonblank_feedback_required: 'Für die Freigabe müssen alle Rückmeldungseinträge ausgefüllt sein.',
  rejection_reasons_required: 'Wählen Sie mindestens einen Ablehnungsgrund.',
  rejection_explanation_required: 'Begründen Sie die Auswahl „Sonstiges“.',
} as const

function isResolvedEvaluation(value: Evaluation | undefined): value is Evaluation {
  return Boolean(value && (value.status === 'submitted' || value.status === 'skipped'))
}

function getQuestionnaireEvaluation(session: ResearchSession, questionnaireId: 'feedback_baseline' | 'feedback_final') {
  const review = session.feedback?.format === 'paired_document_generation' ? session.feedback.review : undefined
  if (!review?.selection || !review.selected_review) return undefined
  const artifact = questionnaireId === 'feedback_baseline'
    ? feedbackReference(session, 0)
    : latestSelectedFeedbackCheckpoint(session).artifact
  return session.evaluations.find(item => item.questionnaire_id === questionnaireId
    && canonicalJson(item.artifact) === canonicalJson(artifact))
}

function feedbackReference(session: ResearchSession, revision: number): Evaluation['artifact'] {
  const review = session.feedback
  if (review?.format !== 'paired_document_generation' || !review.review?.selection) {
    throw new Error('Eine dauerhafte Auswahl ist für diesen Fragebogen erforderlich.')
  }
  return {
    type: 'feedback',
    condition: review.review.selection.condition,
    generation_run_id: review.review.selection.generation_run_id,
    revision,
  }
}

function updateItem<T>(items: T[], index: number, update: (item: T) => T): T[] {
  return items.map((item, current) => current === index ? update(item) : item)
}

export default function FeedbackReviewWorkbench({
  session: sessionProp,
  workflow,
  writable,
  consent,
  onClose,
  onEmergencyExport,
  onRegisterFlush,
}: FeedbackReviewWorkbenchProps) {
  const [session, setSession] = useState(sessionProp)
  const sessionRef = useRef(sessionProp)
  const revisionRef = useRef(sessionProp.revision)
  const operationRef = useRef<Promise<void>>(Promise.resolve())
  const pendingOperations = useRef(0)
  const blockingOperations = useRef(0)
  const [busy, setBusy] = useState(false)
  const [blockingBusy, setBlockingBusy] = useState(false)
  const [error, setError] = useState('')
  const [disclosureEpoch, setDisclosureEpoch] = useState(0)
  const [comparison, setComparison] = useState<ComparisonDisclosure | null>(null)
  const [baseline, setBaseline] = useState<BaselineDisclosure | null>(null)
  const [informed, setInformed] = useState<ReviewDisclosure | null>(null)
  const [content, setContent] = useState<EditableFeedbackContent | null>(null)
  const contentRef = useRef<EditableFeedbackContent | null>(null)
  const contentDirty = useRef(false)
  const contentVersion = useRef(0)
  const contentTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [contentMode, setContentMode] = useState<'current' | 'original'>('current')
  const [questionnaireResponses, setQuestionnaireResponses] = useState<EvaluationResponses>({})
  const questionnaireRef = useRef(questionnaireResponses)
  const questionnaireDirty = useRef(false)
  const questionnaireVersion = useRef(0)
  const questionnaireArtifactRef = useRef('')
  const questionnaireTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [questionnaireKind, setQuestionnaireKind] = useState<'baseline' | 'final' | null>(null)
  const questionnaireKindRef = useRef<'baseline' | 'final' | null>(null)
  const [tab, setTab] = useState<'feedback' | 'assessment' | 'synthesis' | 'finalization'>('feedback')
  const [preview, setPreview] = useState<Awaited<ReturnType<ReviewWorkflow['previewFinalization']>> | null>(null)
  const [approvedContent, setApprovedContent] = useState<ScopedStudentContent | null>(null)
  const [rejectionReasons, setRejectionReasons] = useState<RejectionReasonCode[]>([])
  const [rejectionExplanation, setRejectionExplanation] = useState('')
  const [pairedDraft, setPairedDraft] = useState(() => {
    const review = sessionProp.feedback?.format === 'paired_document_generation' ? sessionProp.feedback.review : undefined
    const draft = review?.paired_evaluation?.status === 'draft' ? review.paired_evaluation : undefined
    return {
      release_readiness: { ...(draft?.release_readiness ?? {}) },
      ...(draft?.preference ? { preference: draft.preference } : {}),
      comments: { ...(draft?.comments ?? {}) },
    } as {
      release_readiness: Partial<Record<'A' | 'B', 'ready' | 'edit' | 'reject'>>
      preference?: 'A' | 'B' | 'tie'
      comments: Partial<Record<'A' | 'B' | 'general', string>>
    }
  })
  const pairedDraftRef = useRef(pairedDraft)
  const pairedDirty = useRef(false)
  const pairedVersion = useRef(0)
  const pairedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flushRef = useRef<() => Promise<void>>(async () => {})
  const navigationActive = useRef(false)
  const [navigating, setNavigating] = useState(false)
  const pendingTab = useRef<'feedback' | 'assessment' | 'synthesis' | 'finalization' | null>(null)

  const review = session.feedback?.format === 'paired_document_generation' ? session.feedback.review : undefined
  const selectedReview = review?.selected_review
  const baselineEvaluation = getQuestionnaireEvaluation(session, 'feedback_baseline')
  const finalEvaluation = getQuestionnaireEvaluation(session, 'feedback_final')
  const questionnaireArtifact = review?.selection && selectedReview
    ? canonicalJson(latestSelectedFeedbackCheckpoint(session).artifact)
    : ''
  const finalQuestionnaireLocked = finalEvaluation?.status === 'skipped'
  const baselineResolved = isResolvedEvaluation(baselineEvaluation)
    && Boolean(selectedReview?.baseline_reference
      && canonicalJson(baselineEvaluation.artifact) === canonicalJson(selectedReview.baseline_reference))
  const disabled = !writable || !consent || busy || navigating
  const inputDisabled = !writable || !consent || navigating || (workflow.hasPendingRecovery && !busy)
  const isTerminal = session.stage === 'approved' || session.stage === 'feedback_rejected'
  const approvalEligibility = selectedFeedbackFinalizationEligibility(session)
  const rejectionEligibility = selectedFeedbackFinalizationEligibility(session, {
    reasons: rejectionReasons,
    explanation: rejectionExplanation,
  })

  useEffect(() => {
    if (pendingOperations.current || workflow.hasPendingRecovery) return
    if (sessionProp.revision < revisionRef.current) return
    setSession(sessionProp)
    sessionRef.current = sessionProp
    revisionRef.current = sessionProp.revision
  }, [sessionProp, workflow])

  useEffect(() => {
    if (questionnaireDirty.current) return
    const responses = getQuestionnaireEvaluation(session, baselineResolved ? 'feedback_final' : 'feedback_baseline')?.responses ?? {}
    questionnaireRef.current = responses
    questionnaireArtifactRef.current = questionnaireArtifact
    setQuestionnaireResponses(responses)
  }, [session.session_id, baselineResolved, questionnaireArtifact])

  useEffect(() => {
    setComparison(null)
    setBaseline(null)
    setInformed(null)
    if (!review || !consent || !writable || isTerminal) {
      if (!consent || !writable) setError('')
      return
    }
    let active = true
    const load = async () => {
      try {
        if (review.selection && baselineResolved) {
          const value = await workflow.informedReviewDisclosure(session.session_id)
          if (!active) return
          setInformed(value)
          if (!contentDirty.current) {
            contentRef.current = value.editable_content
            setContent(value.editable_content)
          }
        } else if (review.selection) {
          const value = await workflow.baselineDisclosure(session.session_id)
          if (active) setBaseline(value)
        } else {
          const value = await workflow.comparisonDisclosure(session.session_id)
          if (active) setComparison(value)
        }
        if (active) setError('')
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Die Ansicht konnte nicht sicher geladen werden.')
      }
    }
    void load()
    return () => { active = false }
  }, [session.session_id, workflow, Boolean(review), review?.selection?.label, baselineResolved, consent, writable, disclosureEpoch, isTerminal])

  useEffect(() => {
    if (session.stage !== 'approved' || !consent || !writable) return
    let active = true
    void workflow.approvedStudentContent(session.session_id).then(value => {
      if (active) setApprovedContent(value)
    }).catch(caught => {
      if (active) setError(caught instanceof Error ? caught.message : 'Der freigegebene Inhalt konnte nicht geladen werden.')
    })
    return () => { active = false }
  }, [session.session_id, session.stage, workflow, consent, writable])

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (contentDirty.current || questionnaireDirty.current || pairedDirty.current
        || pendingOperations.current > 0 || navigationActive.current || workflow.hasPendingRecovery) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [workflow])

  async function transition(
    action: (revision: number) => Promise<ResearchSession>,
    allowNavigation = false,
  ): Promise<ResearchSession | undefined> {
    pendingOperations.current++
    if (!allowNavigation) {
      blockingOperations.current++
      setBlockingBusy(true)
    }
    setBusy(true)
    const operation = operationRef.current.then(async () => {
      setError('')
      try {
        const next = await action(revisionRef.current)
        revisionRef.current = next.revision
        sessionRef.current = next
        setSession(next)
        return next
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Die Änderung konnte nicht gespeichert werden.')
        return undefined
      }
    })
    operationRef.current = operation.then(() => {})
    try {
      return await operation
    } finally {
      pendingOperations.current--
      if (!allowNavigation) {
        blockingOperations.current--
        if (!blockingOperations.current) setBlockingBusy(false)
      }
      if (!pendingOperations.current) setBusy(false)
    }
  }

  async function retryExactCandidate() {
    await operationRef.current
    setBusy(true)
    setBlockingBusy(true)
    setError('')
    try {
      const recovered = await workflow.retry()
      if (recovered) {
        revisionRef.current = recovered.revision
        sessionRef.current = recovered
        setSession(recovered)
        if (pendingTab.current) {
          const target = pendingTab.current
          await withNavigation(async () => { setTab(target) })
          pendingTab.current = null
        }
        setDisclosureEpoch(value => value + 1)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Die exakte Änderung konnte nicht wiederhergestellt werden.')
    } finally {
      setBusy(false)
      setBlockingBusy(false)
    }
  }

  async function persistPairedDraft() {
    if (!review) return true
    if (!pairedDirty.current && review.paired_evaluation?.status === 'draft') return true
    if (!pairedDirty.current && review.paired_evaluation?.status !== 'draft') return true
    if (pairedTimer.current) clearTimeout(pairedTimer.current)
    const version = pairedVersion.current
    const draft = structuredClone(pairedDraftRef.current)
    const next = await transition(revision =>
      workflow.updatePairedDraft(session.session_id, revision, draft))
    if (!next) return false
    if (version === pairedVersion.current) pairedDirty.current = false
    if (pairedDirty.current) return persistPairedDraft()
    return true
  }

  async function persistContent(checkpoint: boolean) {
    if (!contentDirty.current || !contentRef.current) {
      if (checkpoint && selectedReview) {
        const next = await transition(revision => workflow.checkpoint(session.session_id, revision, 'field_blur'), true)
        return Boolean(next)
      }
      return true
    }
    if (contentTimer.current) clearTimeout(contentTimer.current)
    let version = contentVersion.current
    const next = await transition(revision => {
      if (!contentRef.current) throw new Error('Der Rückmeldungsentwurf ist nicht verfügbar.')
      version = contentVersion.current
      return workflow.updateSelectedDraft(session.session_id, revision, structuredClone(contentRef.current))
    }, true)
    if (!next) return false
    if (version === contentVersion.current) contentDirty.current = false
    if (contentDirty.current) return persistContent(checkpoint)
    if (checkpoint) {
      const saved = await transition(revision => workflow.checkpoint(session.session_id, revision, 'field_blur'), true)
      if (!saved) return false
    }
    return true
  }

  async function persistQuestionnaire(kind: 'baseline' | 'final', status: 'draft' | 'submitted' | 'skipped', synchronizeContent = true) {
    if (kind === 'final' && synchronizeContent) {
      const previousArtifact = canonicalJson(latestSelectedFeedbackCheckpoint(sessionRef.current).artifact)
      if (questionnaireDirty.current && !(await persistQuestionnaire(kind, 'draft', false))) return false
      if (!(await persistContent(true))) return false
      if (previousArtifact !== canonicalJson(latestSelectedFeedbackCheckpoint(sessionRef.current).artifact)) {
        const responses = getQuestionnaireEvaluation(sessionRef.current, 'feedback_final')?.responses ?? {}
        questionnaireRef.current = responses
        setQuestionnaireResponses(responses)
        setError('Die Fassung wurde geändert. Prüfen Sie den Abschlussfragebogen für den neuen Prüfstand erneut.')
        return false
      }
    }
    const current = sessionRef.current
    const revision = kind === 'baseline' ? 0 : (current.feedback?.format === 'paired_document_generation'
      ? current.feedback.review?.selected_review?.revisions.at(-1)?.revision ?? 0 : 0)
    const artifact = feedbackReference(current, revision)
    if (questionnaireDirty.current && kind === 'final'
      && questionnaireArtifactRef.current !== canonicalJson(artifact)) {
      setError('Der Fragebogenentwurf gehört zu einem anderen Prüfstand. Stellen Sie den vorherigen Stand wieder her, bevor Sie fortfahren.')
      return false
    }
    const previous = current.evaluations.find(item => item.questionnaire_id === (kind === 'baseline' ? 'feedback_baseline' : 'feedback_final')
      && canonicalJson(item.artifact) === canonicalJson(artifact))
    if (kind === 'final' && previous?.status === 'skipped') {
      setError('Ein ausdrücklich übersprungener Abschlussfragebogen kann nicht nachträglich geändert werden.')
      return false
    }
    const eventStatus = kind === 'final' && previous?.status === 'submitted' && status !== 'skipped'
      ? 'updated' as const
      : status
    const version = questionnaireVersion.current
    const evaluation: Evaluation = {
      questionnaire_id: kind === 'baseline' ? 'feedback_baseline' : 'feedback_final',
      questionnaire_version: '1.0.0',
      status: eventStatus === 'skipped' ? 'skipped' : eventStatus === 'draft' ? 'draft' : 'submitted',
      artifact,
      timestamp: new Date().toISOString(),
      ...(eventStatus === 'skipped' ? {} : { responses: structuredClone(questionnaireRef.current) }),
    }
    const next = await transition(revision => {
      if (kind === 'final'
        && canonicalJson(latestSelectedFeedbackCheckpoint(sessionRef.current).artifact) !== canonicalJson(artifact)) {
        throw new Error('Der Prüfstand hat sich geändert. Der Fragebogen wurde nicht gespeichert.')
      }
      return workflow.recordQuestionnaire(current.session_id, revision, evaluation, evaluation.timestamp, eventStatus)
    })
    if (!next) return false
    if (version === questionnaireVersion.current) {
      questionnaireDirty.current = false
      questionnaireKindRef.current = null
      setQuestionnaireKind(null)
    }
    return true
  }

  async function flushForNavigation() {
    if (contentTimer.current) clearTimeout(contentTimer.current)
    if (pairedTimer.current) clearTimeout(pairedTimer.current)
    if (questionnaireTimer.current) clearTimeout(questionnaireTimer.current)
    await operationRef.current
    if (workflow.hasPendingRecovery) {
      throw new Error('Eine exakte Änderung wartet auf Wiederherstellung. Stellen Sie sie vor dem Verlassen zuerst wieder her.')
    }
    if (pairedDirty.current && !(await persistPairedDraft())) throw new Error('Der Vergleichsentwurf konnte nicht sicher gespeichert werden.')
    if (questionnaireTimer.current) clearTimeout(questionnaireTimer.current)
    while (questionnaireDirty.current && questionnaireKindRef.current) {
      const saved = await persistQuestionnaire(questionnaireKindRef.current, 'draft', false)
      if (!saved) throw new Error('Der Fragebogenentwurf konnte nicht sicher gespeichert werden.')
    }
    const current = sessionRef.current
    const currentReview = current.feedback?.format === 'paired_document_generation'
      ? current.feedback.review?.selected_review : undefined
    if (current.stage === 'feedback_review' && currentReview?.baseline_reference && !(await persistContent(true))) {
      throw new Error('Die Rückmeldung konnte vor dem Verlassen nicht sicher gespeichert werden.')
    }
  }
  flushRef.current = flushForNavigation

  async function withNavigation(action: () => Promise<void>) {
    if (navigationActive.current) throw new Error('Ein Wechsel wird bereits vorbereitet.')
    navigationActive.current = true
    setNavigating(true)
    try {
      await flushRef.current()
      await action()
    } finally {
      navigationActive.current = false
      setNavigating(false)
    }
  }

  useEffect(() => {
    const register = () => onRegisterFlush(action => withNavigation(action))
    register()
    return () => onRegisterFlush(async action => action())
  }, [onRegisterFlush])

  function setPairedField(update: (value: typeof pairedDraft) => typeof pairedDraft) {
    if (navigationActive.current) return
    const next = update(pairedDraftRef.current)
    pairedDraftRef.current = next
    setPairedDraft(next)
    pairedDirty.current = true
    pairedVersion.current++
    if (pairedTimer.current) clearTimeout(pairedTimer.current)
    pairedTimer.current = setTimeout(() => { void persistPairedDraft() }, 500)
  }

  function changeContent(next: EditableFeedbackContent, checkpoint = false) {
    if (navigationActive.current) return
    contentRef.current = next
    setContent(next)
    contentDirty.current = true
    contentVersion.current++
    if (contentTimer.current) clearTimeout(contentTimer.current)
    contentTimer.current = setTimeout(() => { void persistContent(checkpoint) }, 500)
  }

  function changeQuestionnaire(kind: 'baseline' | 'final', update: (value: EvaluationResponses) => EvaluationResponses) {
    if (navigationActive.current) return
    if (kind === 'final') {
      const currentArtifact = canonicalJson(latestSelectedFeedbackCheckpoint(sessionRef.current).artifact)
      if (currentArtifact !== questionnaireArtifact || (questionnaireDirty.current && questionnaireArtifactRef.current !== currentArtifact)) {
        setError('Der Prüfstand hat sich geändert. Bitte prüfen Sie den aktuellen Fragebogen erneut.')
        return
      }
      questionnaireArtifactRef.current = currentArtifact
    }
    const next = update(questionnaireRef.current)
    questionnaireRef.current = next
    setQuestionnaireResponses(next)
    questionnaireKindRef.current = kind
    setQuestionnaireKind(kind)
    questionnaireDirty.current = true
    questionnaireVersion.current++
    if (questionnaireTimer.current) clearTimeout(questionnaireTimer.current)
    questionnaireTimer.current = setTimeout(() => {
      if (questionnaireDirty.current) void persistQuestionnaire(kind, 'draft')
    }, 500)
  }

  async function resolvePaired() {
    if (!review?.paired_evaluation && !pairedDirty.current) {
      pairedDirty.current = true
    }
    if (!(await persistPairedDraft())) return
    if (!window.confirm('Die unabhängige Vergleichsbewertung wird dauerhaft abgeschlossen und kann nicht mehr geändert werden. Fortfahren?')) return
    await transition(revision => workflow.resolvePaired(session.session_id, revision))
  }

  async function skipPaired() {
    if (!window.confirm('Die gesamte Vergleichsbewertung ausdrücklich überspringen? Diese Entscheidung kann nicht rückgängig gemacht werden.')) return
    if (!(await persistPairedDraft())) return
    await transition(revision => workflow.skipPaired(session.session_id, revision))
  }

  async function discardPaired() {
    if (!window.confirm('Den unvollständigen Vergleichsentwurf dauerhaft verwerfen?')) return
    if (!(await persistPairedDraft())) return
    await transition(revision => workflow.discardPairedDraft(session.session_id, revision, true))
  }

  async function chooseCandidate(label: 'A' | 'B') {
    if (!window.confirm(`Kandidat ${label} dauerhaft auswählen? Die Auswahl kann danach nicht geändert werden.`)) return
    await transition(revision => workflow.select(session.session_id, revision, label))
  }

  async function resolveBaseline(status: 'submitted' | 'skipped') {
    if (status === 'skipped' && !window.confirm('Die optionale Ausgangsbewertung ausdrücklich überspringen?')) return
    if (questionnaireTimer.current) clearTimeout(questionnaireTimer.current)
    if (questionnaireDirty.current && questionnaireKind === 'baseline') {
      if (!(await persistQuestionnaire('baseline', 'draft'))) return
    }
    await persistQuestionnaire('baseline', status)
  }

  async function saveFinalQuestionnaire(status: 'submitted' | 'skipped') {
    if (status === 'skipped' && !window.confirm('Den abschließenden Fragebogen ausdrücklich überspringen?')) return
    if (questionnaireTimer.current) clearTimeout(questionnaireTimer.current)
    if (questionnaireDirty.current && questionnaireKind === 'final') {
      if (!(await persistQuestionnaire('final', 'draft'))) return
    }
    await persistQuestionnaire('final', status)
  }

  async function resetComponent(component: 'assessment' | 'feedback') {
    if (!window.confirm(`${component === 'assessment' ? 'Die Bewertung' : 'Die qualitative Rückmeldung'} auf das unveränderte Original zurücksetzen?`)) return
    if (!(await persistContent(true))) return
    const version = contentVersion.current
    const before = contentRef.current && structuredClone(contentRef.current)
    await transition(async revision => {
      const next = await workflow.resetSelectedComponent(session.session_id, revision, component)
      const reset = next.feedback?.format === 'paired_document_generation'
        ? next.feedback.review?.selected_review?.draft : undefined
      if (reset && before && contentRef.current) {
        const current = contentRef.current
        const merged = version === contentVersion.current
          ? reset
          : canonicalJson(current[component]) === canonicalJson(before[component])
            ? { ...current, [component]: reset[component] }
            : current
        contentRef.current = merged
        setContent(merged)
        if (version === contentVersion.current) contentDirty.current = false
      }
      return next
    })
  }

  async function showPreview() {
    try {
      if (!(await persistContent(true))) return
      const result = await workflow.previewFinalization(session.session_id)
      setPreview(result)
      setTab('finalization')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Die Vorschau konnte nicht sicher erstellt werden.')
    }
  }

  async function saveOutcome(
    kind: 'assessment' | 'feedback',
    outcome: 'agree' | 'time_constraint' | 'other' | null,
    explanation?: string | null,
  ) {
    try {
      if (!(await persistContent(true))) return
      await transition(revision => workflow.recordOutcome(session.session_id, revision, kind, outcome, explanation))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Die Abschlussbewertung konnte nicht gespeichert werden.')
    }
  }

  async function commitTerminal(status: 'approved' | 'rejected') {
    try {
      await flushForNavigation()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Der Entwurf konnte nicht sicher gespeichert werden.')
      return
    }
    const prepared = await transition(revision => workflow.prepareFinalization(session.session_id, revision))
    if (!prepared) return
    let exactPreview: Awaited<ReturnType<ReviewWorkflow['previewFinalization']>>
    try {
      exactPreview = await workflow.previewFinalization(session.session_id)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Die exakte Vorschau konnte nicht geprüft werden.')
      return
    }
    setPreview(exactPreview)
    if (!preview || canonicalJson(preview.artifact) !== canonicalJson(exactPreview.artifact)) {
      setError('Die exakte Vorschau wurde aktualisiert. Prüfen Sie den angezeigten Inhalt und bestätigen Sie die Entscheidung erneut.')
      return
    }
    const confirmed = status === 'approved'
      ? window.confirm('Die aktuell angezeigte annotierte Rückmeldung einschließlich Reflexionssegmenten und Quellenverweisen als student-facing Inhalt freigeben?')
      : window.confirm('Die aktuelle Rückmeldung mit den ausgewählten Gründen dauerhaft ablehnen?')
    if (!confirmed) return
    const decision = status === 'approved'
      ? { status: 'approved' as const }
      : { status: 'rejected' as const, reasons: rejectionReasons, ...(rejectionExplanation ? { explanation: rejectionExplanation } : {}) }
    const committed = await transition(revision =>
      workflow.commitDecision(session.session_id, revision, exactPreview.artifact, decision))
    if (committed && status === 'approved') {
      try {
        setApprovedContent(await workflow.approvedStudentContent(session.session_id))
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Der dauerhaft freigegebene Inhalt konnte nicht geladen werden.')
      }
    }
  }

  const renderSegments = (segments: AnnotatedStudentSegment[], context: 'lecturer' | 'preview' = 'lecturer') => <div className="feedback-review-segments" aria-label="Annotierte Reflexion">
    {segments.map(segment => <article id={`feedback-review-${context}-${segment.display_id}`} tabIndex={-1} key={segment.display_id} className="feedback-review-segment">
      <header>
        <strong>{segment.display_id}</strong>
        <span>{segment.scope === 'in_scope' ? 'Im Fokus' : segment.scope === 'out_of_scope' ? 'Außerhalb des Fokus' : 'Fokus ungewiss'}</span>
        {segment.scope_confidence === 'uncertain' && <span>Fokus-Zuordnung ungewiss</span>}
        {segment.boundary_uncertain && <span>Segmentgrenze ungewiss</span>}
        {segment.process_labels.map(item => <span key={item.label}>{item.label}{item.confidence === 'uncertain' ? ' · ungewiss' : ''}</span>)}
      </header>
      <p>{segment.text}</p>
    </article>)}
  </div>

  const renderReferences = (references: string[], context: 'lecturer' | 'preview' = 'lecturer') => references.length > 0
    ? <span className="feedback-review-references">Belege:{' '}
      {references.map(reference => <button
        type="button"
        key={reference}
        onClick={() => {
          const target = document.getElementById(`feedback-review-${context}-${reference}`)
          target?.focus({ preventScroll: true })
          target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }}
      >{reference}</button>)}
    </span>
    : <span>Keine Quellenverweise</span>

  const renderSection = (section: { category: string; items: Array<{ message: string; references: string[] }> }, context: 'lecturer' | 'preview' = 'lecturer') => <section key={section.category}>
    <h4>{categoryLabels[section.category as FeedbackCategory] ?? section.category}</h4>
    {section.items.length
      ? <ul>{section.items.map((item, index) => <li key={`${section.category}-${index}`}>
        <p>{item.message}</p>{renderReferences(item.references, context)}
      </li>)}</ul>
      : <p>Keine Einträge.</p>}
  </section>

  if (!consent || !writable) {
    return <section className="feedback-review-workbench" aria-labelledby="feedback-review-title">
      <h2 id="feedback-review-title">Rückmeldungen prüfen</h2>
      <p role="status">{!writable ? 'Der Arbeitsbereich ist schreibgeschützt. Aktivieren Sie die Bearbeitung, bevor Sie Inhalte öffnen.' : 'Erteilen Sie die Sitzungseinwilligung, bevor Sie Rückmeldungen offenlegen.'}</p>
      <button type="button" onClick={async () => {
        try {
          await withNavigation(async () => { onClose() })
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Der Entwurf konnte nicht gespeichert werden.')
        }
      }}>Zurück zur Generierung</button>
      {error && <p role="alert">{error}</p>}
    </section>
  }

  return <section className="feedback-review-workbench" aria-labelledby="feedback-review-title">
    <header className="feedback-review-heading">
      <div>
        <h2 id="feedback-review-title">Rückmeldungen prüfen</h2>
        <p>Bewertung, Auswahl und Änderungen werden im bestehenden Arbeitsbereich dauerhaft gespeichert.</p>
      </div>
      <button type="button" disabled={busy} onClick={async () => {
        try {
          await withNavigation(async () => { onClose() })
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Der Entwurf konnte nicht gespeichert werden.')
        }
      }}>Zur Generierung</button>
    </header>
    {error && <div className="feedback-review-error" role="alert">
      <p>{error}</p>
      {workflow.hasPendingRecovery && <button type="button" disabled={busy} onClick={() => void retryExactCandidate()}>
        Exakte nicht gespeicherte Änderung wiederherstellen
      </button>}
      {workflow.hasPendingRecovery && <>
        <p>Der Notexport enthält den letzten wiederherstellbaren Arbeitsstand; noch nicht gespeicherte Eingaben bleiben in dieser Ansicht.</p>
        <button type="button" disabled={busy} onClick={onEmergencyExport}>Notexport herunterladen</button>
      </>}
    </div>}
    <p role="status" aria-live="polite"><span style={{ visibility: busy ? 'visible' : 'hidden' }}>
      Änderung wird dauerhaft gespeichert …
    </span></p>
    {!review && <div className="feedback-review-step">
      <h3>Vergleich vorbereiten</h3>
      <p>Die Kandidaten werden erst nach dauerhafter, verblindeter Zuordnung angezeigt. Vor der Zuordnung bleiben beide Rückmeldungen verborgen.</p>
      <button type="button" disabled={disabled || session.stage !== 'feedback_review'} onClick={() => void transition(revision => workflow.assign(session.session_id, revision))}>
        Verblindeten Vergleich dauerhaft starten
      </button>
    </div>}
    {review && !review.selection && !isTerminal && <div className="feedback-review-step">
      <ol className="feedback-review-progress" aria-label="Fortschritt der Rückmeldungsprüfung">
        <li aria-current={review.paired_evaluation?.status ? 'step' : undefined}>Verblindeter Vergleich</li>
        <li>Ursprüngliche Rückmeldung</li><li>Informierte Prüfung</li><li>Freigabe</li>
      </ol>
      {comparison && <aside className="feedback-review-reference-panel"><h4>Reflexion</h4>{renderSegments(comparison.reflection_segments)}</aside>}
      {review.paired_evaluation?.status === 'submitted' || review.paired_evaluation?.status === 'skipped'
        ? <section>
          <h3>Vergleichsbewertung abgeschlossen</h3>
          <p>Keine Kandidatenpräferenz wird vorausgewählt. Wählen Sie ausdrücklich genau eine Rückmeldung für die anschließende Prüfung.</p>
          {comparison?.candidates.map(candidate => <article className="feedback-review-candidate" key={candidate.label}>
            <h4>Kandidat {candidate.label}</h4>
            {candidate.qualitative_feedback.map(section => renderSection(section))}
            <button type="button" disabled={disabled} onClick={() => void chooseCandidate(candidate.label)}>Kandidat {candidate.label} auswählen</button>
          </article>)}
          {!comparison && <p role="status">Die verblindeten Kandidaten werden aus dem dauerhaft gespeicherten Stand geladen.</p>}
        </section>
        : <section>
          <h3>Verblindeter Vergleich</h3>
          <p>Bewerten Sie beide Rückmeldungen unabhängig voneinander. Die Zuordnung und technische Herkunft bleiben verborgen.</p>
          {comparison ? <>
            <div className="feedback-review-candidates">
              {comparison.candidates.map(candidate => <article className="feedback-review-candidate" key={candidate.label}>
                <h4>Kandidat {candidate.label}</h4>
                {candidate.qualitative_feedback.map(section => renderSection(section))}
                <label>Freigabebereitschaft
                  <select
                    value={pairedDraft.release_readiness[candidate.label] ?? ''}
                    disabled={inputDisabled}
                    onChange={event => setPairedField(value => ({
                      ...value,
                      release_readiness: { ...value.release_readiness, [candidate.label]: event.target.value as 'ready' | 'edit' | 'reject' },
                    }))}
                  >
                    <option value="">Bitte unabhängig beurteilen</option>
                    <option value="ready">Bereit</option><option value="edit">Überarbeitung erforderlich</option><option value="reject">Nicht freigabefähig</option>
                  </select>
                </label>
                <label>Kommentar zu Kandidat {candidate.label}
                  <textarea maxLength={5000} value={pairedDraft.comments[candidate.label] ?? ''} disabled={inputDisabled}
                    onChange={event => setPairedField(value => ({ ...value, comments: { ...value.comments, [candidate.label]: event.target.value } }))} />
                </label>
              </article>)}
            </div>
            <fieldset>
              <legend>Welche Rückmeldung bevorzugen Sie?</legend>
              {(['A', 'B', 'tie'] as const).map(value => <label className="feedback-review-choice" key={value}>
                <input type="radio" name="feedback-preference" value={value}
                  checked={pairedDraft.preference === value} disabled={inputDisabled}
                  onChange={() => setPairedField(previous => ({ ...previous, preference: value }))} />
                {value === 'tie' ? 'Keine Präferenz / gleichwertig' : `Kandidat ${value}`}
              </label>)}
            </fieldset>
            <label>Allgemeiner Kommentar
              <textarea maxLength={5000} value={pairedDraft.comments.general ?? ''} disabled={inputDisabled}
                onChange={event => setPairedField(value => ({ ...value, comments: { ...value.comments, general: event.target.value } }))} />
            </label>
            <div className="feedback-review-actions">
              <button type="button" disabled={disabled || !pairedDraft.release_readiness.A || !pairedDraft.release_readiness.B || !pairedDraft.preference}
                onClick={() => void resolvePaired()}>Vergleichsbewertung dauerhaft einreichen</button>
              <button type="button" disabled={disabled} onClick={() => void skipPaired()}>Gesamte Bewertung ausdrücklich überspringen</button>
              {review.paired_evaluation?.status === 'draft' && <button type="button" disabled={disabled} onClick={() => void discardPaired()}>Unvollständigen Entwurf verwerfen</button>}
            </div>
          </> : <p role="status">Die verblindete Ansicht wird aus dem dauerhaft gespeicherten Stand geladen.</p>}
        </section>}
    </div>}
    {review?.selection && baselineResolved && !isTerminal && <div className="feedback-review-step">
      {informed ? <>
        <ol className="feedback-review-progress" aria-label="Fortschritt der Rückmeldungsprüfung">
          <li>Verblindeter Vergleich</li><li>Ursprüngliche Rückmeldung</li><li aria-current="step">Informierte Prüfung</li><li>Freigabe</li>
        </ol>
        <div className="feedback-review-tabs" role="tablist" aria-label="Ansichten der informierten Prüfung">
          {([
            ['feedback', 'Qualitative Rückmeldung'],
            ['assessment', 'Bewertung'],
            ['synthesis', 'Evidenzsynthese'],
            ['finalization', 'Vorschau und Abschluss'],
          ] as const).map(([value, label]) => <button type="button" key={value} role="tab"
            aria-selected={tab === value} disabled={!writable || !consent || navigating || blockingBusy || (workflow.hasPendingRecovery && !busy)} onClick={() => {
              if (navigationActive.current || pendingTab.current) return
              pendingTab.current = value
              void withNavigation(async () => { setTab(value) }).then(() => { pendingTab.current = null })
                .catch(caught => {
                  if (!workflow.hasPendingRecovery) pendingTab.current = null
                  setError(caught instanceof Error ? caught.message : 'Der Entwurf konnte nicht sicher gespeichert werden.')
                })
            }}>{label}</button>)}
        </div>
        <div className="feedback-review-layout">
        <aside className="feedback-review-reference-panel">
          <h3>Annotierte Reflexion</h3>
          {renderSegments(informed.reflection_segments)}
        </aside>
        <div className="feedback-review-editor">
          {tab === 'feedback' && content && <>
            <h3>Qualitative Rückmeldung</h3>
            {contentMode === 'original' ? <>
              <p>Unverändertes Original (schreibgeschützt)</p>
              {Object.entries(informed.original_content.feedback).map(([category, items]) => <section key={category}>
                <h4>{categoryLabels[category as FeedbackCategory]}</h4>
                <ul>{(items ?? []).map((item, index) => <li key={index}>
                  <p>{item.message}</p>{renderReferences(informed.reference_options
                    .filter(option => item.evidence_segment_ids?.includes(option.reference_id))
                    .map(option => option.display_id))}
                </li>)}</ul>
              </section>)}
              <button type="button" onClick={() => setContentMode('current')}>Zur aktuellen Fassung</button>
            </> : <>
              {(['strengths', 'weaknesses', 'suggestions'] as const).map(category => {
                const items = content.feedback[category] ?? []
                return <section key={category}>
                  <h4>{categoryLabels[category]}</h4>
                  {items.map((item, index) => <div className="feedback-review-item" key={`${category}-${index}`}>
                    <label>{categoryLabels[category]} {index + 1}
                      <textarea value={item.message} disabled={inputDisabled}
                        onChange={event => changeContent({
                          ...content,
                          feedback: { ...content.feedback, [category]: updateItem(items, index, current => ({ ...current, message: event.target.value })) },
                        })}
                        onBlur={() => void persistContent(true)} />
                    </label>
                    <div className="feedback-review-item-actions">
                      <label>Eintrag verschieben
                        <select disabled={disabled} value={category} onChange={event => {
                          const target = event.target.value as FeedbackCategory
                          if (target === category) return
                          const moved = { ...content.feedback }
                          moved[category] = items.filter((_, current) => current !== index)
                          moved[target] = [...(moved[target] ?? []), item]
                          changeContent({ ...content, feedback: moved }, true)
                        }}>
                          {Object.entries(categoryLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                        </select>
                      </label>
                      <button type="button" disabled={disabled || index === 0} onClick={() => {
                        const nextItems = [...items]
                        ;[nextItems[index - 1], nextItems[index]] = [nextItems[index], nextItems[index - 1]]
                        changeContent({ ...content, feedback: { ...content.feedback, [category]: nextItems } }, true)
                      }}>Nach oben</button>
                      <button type="button" disabled={disabled || index === items.length - 1} onClick={() => {
                        const nextItems = [...items]
                        ;[nextItems[index], nextItems[index + 1]] = [nextItems[index + 1], nextItems[index]]
                        changeContent({ ...content, feedback: { ...content.feedback, [category]: nextItems } }, true)
                      }}>Nach unten</button>
                      <button type="button" disabled={disabled} onClick={() => {
                        changeContent({ ...content, feedback: { ...content.feedback, [category]: items.filter((_, current) => current !== index) } }, true)
                      }}>Eintrag entfernen</button>
                    </div>
                    <fieldset>
                      <legend>Belegstellen für {categoryLabels[category]} {index + 1}</legend>
                      {informed.reference_options.map(option => <label className="feedback-review-choice" key={option.display_id}>
                        <input type="checkbox" checked={Boolean(item.evidence_segment_ids?.includes(option.reference_id))} disabled={disabled}
                          onChange={event => {
                            const references = new Set(item.evidence_segment_ids ?? [])
                            if (event.target.checked) references.add(option.reference_id)
                            else references.delete(option.reference_id)
                            changeContent({
                              ...content,
                              feedback: { ...content.feedback, [category]: updateItem(items, index, current => ({
                                ...current,
                                evidence_segment_ids: [...references],
                              })) },
                            })
                          }} />
                        {option.display_id}
                      </label>)}
                      {renderReferences(informed.reference_options.filter(option => item.evidence_segment_ids?.includes(option.reference_id)).map(option => option.display_id))}
                    </fieldset>
                  </div>)}
                  <button type="button" disabled={disabled} onClick={() => changeContent({
                    ...content,
                    feedback: { ...content.feedback, [category]: [...items, { message: '', evidence_segment_ids: [] }] },
                  }, true)}>Eintrag hinzufügen</button>
                </section>
              })}
              <button type="button" disabled={disabled} onClick={() => setContentMode('original')}>Original und aktuelle Fassung vergleichen</button>
              {canonicalJson(content.feedback) !== canonicalJson(informed.original_content.feedback)
                && <button type="button" disabled={disabled} onClick={() => void resetComponent('feedback')}>Qualitative Rückmeldung auf Original zurücksetzen</button>}
              {canonicalJson(content.assessment) !== canonicalJson(informed.original_content.assessment)
                && <button type="button" disabled={disabled} onClick={() => void resetComponent('assessment')}>Bewertung auf Original zurücksetzen</button>}
              <details><summary>Nicht ausgewähltes Original ansehen</summary>
                <p>Kandidat {informed.unselected_original.label} (schreibgeschützt)</p>
                {informed.unselected_original.qualitative_feedback.map(section => renderSection(section))}
              </details>
            </>}
          </>}
          {tab === 'assessment' && content && <>
            <h3>Assessment</h3>
            <FeedbackRubricGuidance provenance={resolveSelectedFeedbackOriginal(session).provenance} />
            {contentMode === 'original' ? <>
              <p>Unverändertes Original (schreibgeschützt)</p>
              {informed.original_content.assessment.component_assessments.map(item => <article key={item.dimension_id}>
                <h4>{dimensionLabels[item.dimension_id]}</h4><p>Band: {item.band}</p><p>{item.justification}</p>
                <p>{item.intermediate_score_explanation}</p>
                {renderReferences(informed.reference_options.filter(option => item.evidence_segment_ids.includes(option.reference_id)).map(option => option.display_id))}
              </article>)}
              <button type="button" onClick={() => setContentMode('current')}>Zur aktuellen Fassung</button>
            </> : <>
              {content.assessment.component_assessments.map((item, index) => <fieldset key={item.dimension_id}>
                <legend>{dimensionLabels[item.dimension_id]}</legend>
                <label>Band (0 bis 3 in halben Schritten)
                  <input type="number" min={0} max={3} step={0.5} value={item.band} disabled={inputDisabled}
                    onChange={event => {
                      const band = Number(event.target.value)
                      if (Number.isFinite(band) && band >= 0 && band <= 3 && Number.isInteger(band * 2)) {
                        changeContent({ ...content, assessment: { component_assessments: updateItem(content.assessment.component_assessments, index, current => ({ ...current, band })) } })
                      }
                    }} onBlur={() => void persistContent(true)} />
                </label>
                {item.band !== informed.original_content.assessment.component_assessments
                  .find(original => original.dimension_id === item.dimension_id)?.band
                  && <p role="status">Die Bewertungsstufe wurde geändert. Prüfen Sie bitte, ob Begründung, Zwischenwert-Erklärung und Belegstellen weiterhin passen.</p>}
                <label>Begründung
                  <textarea value={item.justification} disabled={inputDisabled}
                    onChange={event => changeContent({ ...content, assessment: { component_assessments: updateItem(content.assessment.component_assessments, index, current => ({ ...current, justification: event.target.value })) } })}
                    onBlur={() => void persistContent(true)} />
                </label>
                <label>Erklärung des Zwischenwerts
                  <textarea value={item.intermediate_score_explanation ?? ''} disabled={inputDisabled}
                    onChange={event => changeContent({ ...content, assessment: { component_assessments: updateItem(content.assessment.component_assessments, index, current => ({ ...current, intermediate_score_explanation: event.target.value })) } })}
                    onBlur={() => void persistContent(true)} />
                </label>
                <fieldset><legend>Belegstellen</legend>
                  {informed.reference_options.map(option => <label className="feedback-review-choice" key={option.display_id}>
                    <input type="checkbox" checked={item.evidence_segment_ids.includes(option.reference_id)} disabled={disabled}
                      onChange={event => {
                        const references = new Set(item.evidence_segment_ids)
                        if (event.target.checked) references.add(option.reference_id)
                        else references.delete(option.reference_id)
                        changeContent({ ...content, assessment: { component_assessments: updateItem(content.assessment.component_assessments, index, current => ({ ...current, evidence_segment_ids: [...references] })) } }, true)
                      }} />
                    {option.display_id}
                  </label>)}
                  {renderReferences(informed.reference_options.filter(option => item.evidence_segment_ids.includes(option.reference_id)).map(option => option.display_id))}
                </fieldset>
              </fieldset>)}
              <button type="button" disabled={disabled} onClick={() => setContentMode('original')}>Original und aktuelle Fassung vergleichen</button>
              {canonicalJson(content.assessment) !== canonicalJson(informed.original_content.assessment)
                && <button type="button" disabled={disabled} onClick={() => void resetComponent('assessment')}>Assessment auf Original zurücksetzen</button>}
            </>}
          </>}
          {tab === 'synthesis' && <section>
            <h3>Ursprüngliche Evidenzsynthese</h3>
            <p>Die Synthese ist schreibgeschützt; Unsicherheiten und Einschränkungen bleiben erhalten.</p>
            {informed.evidence_synthesis.map((entry, index) => <article key={index}>
              <h4>{String(entry.dimension_id ?? 'Dimension')}</h4>
              {(['demonstrated_depth', 'development', 'integrative_coherence', 'limitations', 'uncertainty'] as const).map(key => {
                const values = entry[key]
                if (!Array.isArray(values)) return null
                return <section key={key}><h5>{key === 'demonstrated_depth' ? 'Beobachtete Tiefe'
                  : key === 'development' ? 'Entwicklung' : key === 'integrative_coherence' ? 'Integrative Kohärenz'
                    : key === 'limitations' ? 'Einschränkungen' : 'Ungewissheit'}</h5>
                  {values.map((value, valueIndex) => {
                    if (!value || typeof value !== 'object') return null
                    const item = value as { interpretation?: unknown; evidence_refs?: unknown }
                    return <p key={valueIndex}>{String(item.interpretation ?? '')}{Array.isArray(item.evidence_refs)
                      ? <> · {renderReferences(item.evidence_refs.filter((reference): reference is string => typeof reference === 'string'))}</>
                      : null}</p>
                  })}
                </section>
              })}
            </article>)}
          </section>}
          {tab === 'finalization' && content && <section>
            <h3>Abschließende Frage und Freigabe</h3>
            <p>Die Vorschau enthält den vollständigen annotierten Reflexionstext und alle aktuellen qualitativen Rückmeldungen mit den auflösbaren Belegstellen.</p>
            <label>{finalQuestionnaire.items[0].label}
            <select value={questionnaireResponses.overall_quality ?? ''} disabled={disabled || inputDisabled || finalQuestionnaireLocked}
                onChange={event => changeQuestionnaire('final', value => ({ ...value, overall_quality: event.target.value ? Number(event.target.value) : null }))}>
                <option value="">Nicht beantwortet</option>{Object.entries(finalQuestionnaire.items[0].scale!.labels).map(([value, label]) => <option key={value} value={value}>{value} – {label}</option>)}
              </select>
            </label>
            <label>{finalQuestionnaire.items[1].label}
              <select value={questionnaireResponses.satisfaction ?? ''} disabled={disabled || inputDisabled || finalQuestionnaireLocked}
                onChange={event => changeQuestionnaire('final', value => ({ ...value, satisfaction: event.target.value ? Number(event.target.value) : null }))}>
                <option value="">Nicht beantwortet</option>{Object.entries(finalQuestionnaire.items[1].scale!.labels).map(([value, label]) => <option key={value} value={value}>{value} – {label}</option>)}
              </select>
            </label>
            <label>{finalQuestionnaire.items[2].label}
              <textarea maxLength={5000} value={questionnaireResponses.comment ?? ''} disabled={disabled || inputDisabled || finalQuestionnaireLocked}
                onChange={event => changeQuestionnaire('final', value => ({ ...value, comment: event.target.value }))} />
            </label>
            <div className="feedback-review-actions">
              <button type="button" disabled={disabled || finalQuestionnaireLocked} onClick={() => void persistQuestionnaire('final', 'draft')}>Fragebogenentwurf speichern</button>
              <button type="button" disabled={disabled || finalQuestionnaireLocked} onClick={() => void saveFinalQuestionnaire('submitted')}>Abschließenden Fragebogen einreichen</button>
              <button type="button" disabled={disabled || finalQuestionnaireLocked || finalEvaluation?.status === 'submitted'} onClick={() => void saveFinalQuestionnaire('skipped')}>Fragebogen ausdrücklich überspringen</button>
              <button type="button" disabled={disabled} onClick={() => void showPreview()}>Exakte Vorschau laden</button>
            </div>
            <h4>Unabhängige Abschlussbewertung</h4>
            {(['assessment', 'feedback'] as const).map(kind => {
              const existing = selectedReview?.finalization?.[kind]
              return <fieldset key={kind}>
                <legend>{kind === 'assessment' ? 'Assessment' : 'Qualitative Rückmeldung'}</legend>
                {(['agree', 'time_constraint', 'other'] as const).map(value => <label className="feedback-review-choice" key={value}>
                  <input type="radio" name={`outcome-${kind}`} checked={existing?.outcome === value} disabled={disabled}
                    onChange={() => void saveOutcome(kind, value, existing?.explanation)} />
                  {value === 'agree' ? 'Ich stimme der aktuellen Fassung zu.' : value === 'time_constraint' ? 'Aus Zeitgründen nicht weiter geprüft oder überarbeitet.' : 'Aus anderen Gründen nicht weiter geprüft oder überarbeitet.'}
                </label>)}
                <label>Begründung (optional)
                  <textarea maxLength={5000} defaultValue={existing?.explanation ?? ''} disabled={disabled}
                    onBlur={event => void saveOutcome(kind, existing?.outcome ?? null, event.target.value || null)} />
                </label>
              </fieldset>
            })}
            {preview && <section className="feedback-review-preview">
              <h4>Exakte student-facing Vorschau</h4>
              {preview.content.scope === 'annotated_reflection_and_feedback' && <>
                {renderSegments(preview.content.segments, 'preview')}
                {preview.content.sections.map(section => renderSection({
                  category: section.category,
                  items: section.items,
                }, 'preview'))}
              </>}
            </section>}
            <fieldset>
              <legend>Gründe für eine Ablehnung</legend>
              {reasonOptions.map(option => <label className="feedback-review-choice" key={option.code}>
                <input type="checkbox" checked={rejectionReasons.includes(option.code)} disabled={disabled}
                  onChange={event => setRejectionReasons(previous => event.target.checked
                    ? [...previous, option.code] : previous.filter(item => item !== option.code))} />
                {option.label}
              </label>)}
              {rejectionReasons.includes('OTHER') && <label>Begründung für Sonstiges
                <textarea maxLength={5000} value={rejectionExplanation} disabled={disabled} onChange={event => setRejectionExplanation(event.target.value)} />
              </label>}
            </fieldset>
            <div className="feedback-review-actions">
              <button type="button" disabled={disabled || !preview || approvalEligibility.common.length > 0 || approvalEligibility.approval.length > 0}
                onClick={() => void commitTerminal('approved')}>Annotierte Rückmeldung freigeben</button>
              <button type="button" disabled={disabled || !preview || rejectionEligibility.common.length > 0 || rejectionEligibility.rejection.length > 0}
                onClick={() => void commitTerminal('rejected')}>Rückmeldung mit Begründung ablehnen</button>
            </div>
            {(!preview || approvalEligibility.common.length > 0 || approvalEligibility.approval.length > 0) && <div role="status">
              <p>Für die Freigabe noch erforderlich:</p>
              <ul>
                {!preview && <li>Öffnen und prüfen Sie die exakte Vorschau.</li>}
                {[...approvalEligibility.common, ...approvalEligibility.approval].map(item => <li key={item}>{prerequisiteLabels[item]}</li>)}
              </ul>
            </div>}
            {rejectionEligibility.rejection.length > 0 && <div role="status">
              <p>Für die Ablehnung noch erforderlich:</p>
              <ul>{rejectionEligibility.rejection.map(item => <li key={item}>{prerequisiteLabels[item]}</li>)}</ul>
            </div>}
          </section>}
        </div>
        </div>
      </> : <p role="status">Die informierte Prüfung wird aus dem dauerhaft gespeicherten Stand geladen.</p>}
    </div>}
    {review?.selection && !baselineResolved && !isTerminal && <div className="feedback-review-step">
      <ol className="feedback-review-progress" aria-label="Fortschritt der Rückmeldungsprüfung">
        <li>Verblindeter Vergleich</li><li aria-current="step">Ursprüngliche Rückmeldung</li><li>Informierte Prüfung</li><li>Freigabe</li>
      </ol>
      <h3>Ausgangsbewertung der ausgewählten Originalfassung</h3>
      <p>Ausgewählter Kandidat {baseline?.display_label ?? review.selection.label}. Diese Ausgangsbewertung ist optional und nach Einreichung unveränderlich.</p>
      {baseline ? <>
        <div className="feedback-review-layout">
          <aside className="feedback-review-reference-panel"><h4>Reflexion</h4>{renderSegments(baseline.reflection_segments)}</aside>
          <section><h4>Ursprüngliche Rückmeldung</h4>{baseline.qualitative_feedback.map(section => renderSection(section))}</section>
        </div>
      </> : <p role="status">Die ausgewählte Originalfassung wird geladen.</p>}
      <label>{baselineQuestionnaire.items[0].label}
        <select value={questionnaireResponses.overall_quality ?? ''} disabled={inputDisabled || !baseline}
          onChange={event => changeQuestionnaire('baseline', value => ({ ...value, overall_quality: event.target.value ? Number(event.target.value) : null }))}>
          <option value="">Nicht beantwortet</option>{Object.entries(baselineQuestionnaire.items[0].scale!.labels).map(([value, label]) => <option key={value} value={value}>{value} – {label}</option>)}
        </select>
      </label>
      <label>{baselineQuestionnaire.items[1].label}
        <textarea maxLength={5000} value={questionnaireResponses.comment ?? ''} disabled={inputDisabled || !baseline}
          onChange={event => changeQuestionnaire('baseline', value => ({ ...value, comment: event.target.value }))} />
      </label>
      <div className="feedback-review-actions">
        <button type="button" disabled={disabled || !baseline} onClick={() => void persistQuestionnaire('baseline', 'draft')}>Ausgangsbewertung als Entwurf speichern</button>
        <button type="button" disabled={disabled || !baseline} onClick={() => void resolveBaseline('submitted')}>Ausgangsbewertung einreichen</button>
        <button type="button" disabled={disabled || !baseline} onClick={() => void resolveBaseline('skipped')}>Ausgangsbewertung ausdrücklich überspringen</button>
      </div>
    </div>}
    {isTerminal && <div className="feedback-review-step" role="status">
      <h3>{session.stage === 'approved' ? 'Rückmeldung freigegeben' : 'Rückmeldung abgelehnt'}</h3>
      {session.stage === 'approved'
        ? <>{approvedContent?.scope === 'annotated_reflection_and_feedback'
          ? <>{renderSegments(approvedContent.segments, 'preview')}{approvedContent.sections.map(section => renderSection({
            category: section.category,
            items: section.items,
          }, 'preview'))}</>
          : approvedContent?.scope === 'feedback_only'
            ? approvedContent.sections.map(section => <section key={section.category}>
              <h4>{categoryLabels[section.category]}</h4>
              <ul>{section.messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
            </section>)
          : <p>Die dauerhaft freigegebenen Inhalte werden geladen.</p>}</>
        : <p>Die Ablehnung ist dauerhaft gespeichert. Die student-facing Freigabe wurde nicht erteilt.</p>}
    </div>}
  </section>
}
