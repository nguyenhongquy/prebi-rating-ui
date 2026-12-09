import { useRef, type ChangeEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { Download, Trash2, Upload } from 'lucide-react'
import { isDemoBuild } from './demoMode'
import './AppShell.css'

function ProjectLogo({ className = '' }: { className?: string }) {
  return <img className={`project-logo ${className}`} src={`${import.meta.env.BASE_URL}PReBi_Logo.png`} alt="PReBi" width={1758} height={864} />
}

export type DemoSection = 'preparation' | 'analysis' | 'feedback' | 'export'

export function AppShell({ workflow, context, children, onNavigate, workspaceSection, onWorkspaceSectionChange, demoSection, onDemoSectionChange }: {
  workflow: string
  context?: ReactNode
  children: ReactNode
  onNavigate?: (href: string) => boolean
  workspaceSection?: 'analysis' | 'export'
  onWorkspaceSectionChange?: (section: 'analysis' | 'export') => void
  demoSection?: DemoSection
  onDemoSectionChange?: (section: DemoSection) => void
}) {
  const lecturer = workflow === 'Lecturer generation' || workflow === 'Lecturer API'
  const lecturerApi = workflow === 'Lecturer API'
  const g1 = workflow === 'G1 generation'
  const g11 = workflow === 'G1.1 workspace'
  const preparation = workflow === 'G1.1 preparation'
  const lecturerArea = lecturer || g1 || g11 || preparation || workflow === 'Lecturer review'
  const expertEvaluation = workflow === 'Pairwise evaluation' || workflow === 'Expert evaluation'
  const title = preparation ? 'Reflexionen vorbereiten'
    : g11 ? isDemoBuild ? 'Reflexionsanalyse und Feedback' : 'Reflexionsanalyse'
      : g1 ? 'G1 Feedback erstellen'
        : lecturer ? lecturerApi ? 'Lokale API-Integration' : 'Dozierenden-Demo'
          : workflow === 'Pairwise evaluation' ? 'PReBi Expertenevaluation'
            : workflow === 'Expert evaluation' ? 'Expertenbewertung'
              : 'Feedbackprüfung'
  function handleNavigation(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (!onNavigate || event.defaultPrevented || event.button !== 0
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!onNavigate(event.currentTarget.href)) event.preventDefault()
  }
  return <div className="rating-shell">
    <header className="app-header">
      <div className="app-identity">
        <img className="institution-logo" src={`${import.meta.env.BASE_URL}ph-ludwigsburg-logo.png`} alt="Pädagogische Hochschule Ludwigsburg" />
        <div className="app-name"><ProjectLogo /></div>
      </div>
      <div className="app-context">
        <div className="app-context-summary"><strong>{title}</strong>{isDemoBuild && <span className="app-demo-indicator">Demo v0.1</span>}{context}</div>
        <div className="application-navigation">
          {!isDemoBuild && <nav className="user-area-navigation" aria-label="Benutzerbereich">
            <a href="?workflow=pairwise" onClick={handleNavigation} aria-current={!lecturerArea ? 'page' : undefined}>Experten</a>
            <a href="?workflow=preparation" onClick={handleNavigation} aria-current={lecturerArea ? 'page' : undefined}>Dozierende</a>
          </nav>}
          <nav className={`workflow-navigation${isDemoBuild && g11 ? ' demo-workflow-navigation' : ''}`} aria-label={lecturerArea ? 'Dozierenden-Arbeitsbereich' : 'Experten-Arbeitsbereich'}>
            {isDemoBuild && g11
              ? ([
                ['preparation', 'Vorbereitung'], ['analysis', 'Analyse'],
                ['feedback', 'Feedback'], ['export', 'Export'],
              ] as const).map(([section, label]) => <button
                key={section}
                type="button"
                aria-current={demoSection === section ? 'page' : undefined}
                onClick={() => onDemoSectionChange?.(section)}
              >{label}</button>)
              : lecturerArea
              ? <>
                {!isDemoBuild && <a href="?workflow=preparation" onClick={handleNavigation} aria-current={preparation ? 'page' : undefined}>Vorbereitung</a>}
                <a href="?workflow=g1.1" onClick={event => {
                  if (g11 && onWorkspaceSectionChange && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
                    event.preventDefault()
                    onWorkspaceSectionChange('analysis')
                  } else handleNavigation(event)
                }} aria-current={g11 && workspaceSection !== 'export' ? 'page' : undefined}>Analyse</a>
                <button type="button" disabled title="Wird mit M7 verfügbar">Feedback <small>in Entwicklung</small></button>
                <a href="?workflow=g1.1&view=export" onClick={event => {
                  if (g11 && onWorkspaceSectionChange && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
                    event.preventDefault()
                    onWorkspaceSectionChange('export')
                  } else handleNavigation(event)
                }} aria-current={g11 && workspaceSection === 'export' ? 'page' : undefined}>Export</a>
              </>
              : <a href="?workflow=pairwise" onClick={handleNavigation} aria-current={expertEvaluation ? 'page' : undefined}>Expertenevaluation</a>}
          </nav>
        </div>
      </div>
    </header>
    {children}
  </div>
}

export function PacketFileButton({ onImport, primary = false }: {
  onImport: (event: ChangeEvent<HTMLInputElement>) => void
  primary?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return <>
    <input ref={inputRef} className="packet-file-input" type="file" accept="application/json,.json" onChange={onImport} tabIndex={-1} aria-label="Bewertungspaket als JSON-Datei" />
    <button className={primary ? 'submit-button open-packet-button' : 'icon-button'} onClick={() => inputRef.current?.click()} title="Bewertungspaket als JSON-Datei öffnen">
      <Upload size={18} /><span>{primary ? 'Bewertungspaket öffnen' : 'Anderes Paket öffnen'}</span>
    </button>
  </>
}

export function EvaluationStart({ evaluatorId, onEvaluatorChange, onImport, savedCount, onExportSaved, onClear }: {
  evaluatorId: string
  onEvaluatorChange: (value: string) => void
  onImport: (event: ChangeEvent<HTMLInputElement>) => void
  savedCount: number
  onExportSaved: () => void
  onClear: () => void
}) {
  return <main className="evaluation-start">
    <section className="start-content" aria-labelledby="start-title">
      <h1 id="start-title">Expertenbewertung</h1>
      <p className="start-description">Bewerten Sie automatisch generierte Einschätzungen und Feedback zu studentischen Reflexionen. Informationen zum erzeugenden System sind ausgeblendet.</p>
      <label className="annotator-field start-annotator">Bewertungscode<input value={evaluatorId} onChange={(event) => onEvaluatorChange(event.target.value)} placeholder="Ihr zugewiesener Code" autoComplete="off" /></label>
      <PacketFileButton onImport={onImport} primary />
      <p className="local-storage-note">Bewertungen und Entwürfe werden lokal in diesem Browser gespeichert.</p>
      <details className="start-storage-actions">
        <summary>Gespeicherte Bewertungen</summary>
        <p>{savedCount} abgeschlossene Bewertungen für diesen Code.</p>
        <div className="rating-actions">
          <button className="icon-button" onClick={onExportSaved} disabled={!savedCount}><Download size={16} />Bewertungen exportieren</button>
          <button className="icon-button danger" onClick={onClear}><Trash2 size={16} />Lokale Daten löschen</button>
        </div>
      </details>
    </section>
  </main>
}