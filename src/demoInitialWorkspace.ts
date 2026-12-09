import { defaultFeedbackLetterConfiguration } from './feedbackLetterConfiguration'
import { generateDemoAnalytics } from './demoGeneration'
import { demoBundle } from './demoFixtures'
import { beginAnalyticsRequest, brandId, confirmAnalytics, createResearchSession, finishAnalyticsRequest, parseReflectionBundle, parseWorkspaceExport, type LecturerId } from './researchContracts'

export async function createDemoInitialWorkspace() {
  const bundle = parseReflectionBundle(demoBundle)
  const now = new Date().toISOString()
  const lecturerId = brandId<LecturerId>('demo-v0.1')
  const sessions = []
  for (const [index, reflection] of bundle.reflections.entries()) {
    let session = createResearchSession(lecturerId, bundle.bundle_id, reflection, crypto.randomUUID(), now, index)
    if (index > 0) {
      const generated = await generateDemoAnalytics(reflection.reflection_id, reflection.prepared_text)
      const attempt = `demo-initial-${index}`
      session = beginAnalyticsRequest(session, attempt, now)
      session = finishAnalyticsRequest(session, attempt, 'succeeded', now, {
        original: generated.artifact, reviewed: null, confirmed_at: null, locked_at: null, rejection: null,
        source_schema_version: '1.0.0', source_model_version: 'synthetic-demo-no-provider',
        generation_backend_commit: generated.generationBackendCommit,
      })
      if (index === 1) session = confirmAnalytics(session, now)
    }
    sessions.push(session)
  }
  return parseWorkspaceExport({
    kind: 'prebi_workspace_export', schema_version: '1.5.0', exported_at: now,
    lecturer_id: lecturerId, application_version: 'demo-v0.1',
    letter_configuration: defaultFeedbackLetterConfiguration(), sessions,
  })
}
