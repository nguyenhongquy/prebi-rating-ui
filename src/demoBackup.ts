import { parseWorkspaceExport, type WorkspaceExport } from './g11Workspace'
import { isDemoReflection } from './demoFixtures'

export function createDemoBackup(workspace: WorkspaceExport) {
  return { kind: 'prebi_demo_backup', version: '0.1', warning: 'SYNTHETISCH - KEINE FORSCHUNGSDATEN', workspace }
}

export function parseDemoBackup(value: unknown): WorkspaceExport {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Ungültige Demo-Sicherung.')
  const record = value as Record<string, unknown>
  if (record.kind !== 'prebi_demo_backup' || record.version !== '0.1'
    || record.warning !== 'SYNTHETISCH - KEINE FORSCHUNGSDATEN'
    || Object.keys(record).sort().join(',') !== 'kind,version,warning,workspace') {
    throw new Error('Nur kompatible Demo-Sicherungen können wiederhergestellt werden.')
  }
  const workspace = parseWorkspaceExport(record.workspace)
  if (workspace.lecturer_id !== 'demo-v0.1' || workspace.sessions.some(session =>
    !isDemoReflection(session.reflection_id, session.prepared_text)
    || (session.analytics && (session.analytics.source_model_version !== 'synthetic-demo-no-provider'
      || session.analytics.generation_backend_commit !== '0'.repeat(40)))
    || (session.feedback !== null && session.feedback.format !== 'paired_document_generation')
    || (session.feedback?.format === 'paired_document_generation'
      && Object.values(session.feedback.conditions).some(condition => condition.original
        && (condition.original.provenance.backend_commit !== '0'.repeat(40)
          || condition.original.provenance.model_name !== 'synthetic-fixture-model-no-provider'
          || condition.original.provenance.generation_parameters.fixture_mode !== 'synthetic-no-provider'))))) {
    throw new Error('Die Sicherung enthält keine unterstützten synthetischen Demo-Daten.')
  }
  return workspace
}
