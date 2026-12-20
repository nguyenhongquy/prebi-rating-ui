import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import './AppShell.css'

function ProjectLogo({ className = '' }: { className?: string }) {
  return <img className={`project-logo ${className}`} src={`${import.meta.env.BASE_URL}PReBi_Logo.png`} alt="PReBi" width={1758} height={864} />
}

export function AppShell({ workflow, context, children, onNavigate, workspaceSection, onWorkspaceSectionChange }: {
  workflow: string
  context?: ReactNode
  children: ReactNode
  onNavigate?: (href: string) => boolean
  workspaceSection?: 'analysis' | 'feedback' | 'export'
  onWorkspaceSectionChange?: (section: 'analysis' | 'feedback' | 'export') => void
}) {
  const preparation = workflow === 'G1.1 preparation'
  const g11 = workflow === 'G1.1 workspace'
  const title = preparation ? 'Reflexionen vorbereiten'
    : workspaceSection === 'feedback' ? 'Rückmeldungen'
      : workspaceSection === 'export' ? 'Export'
        : 'Reflexionsanalyse'

  function handleNavigation(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (!onNavigate || event.defaultPrevented || event.button !== 0
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!onNavigate(event.currentTarget.href)) event.preventDefault()
  }

  function handleSectionNavigation(event: ReactMouseEvent<HTMLAnchorElement>, section: 'analysis' | 'feedback' | 'export') {
    if (g11 && onWorkspaceSectionChange && !event.metaKey && !event.ctrlKey
      && !event.shiftKey && !event.altKey && event.button === 0) {
      event.preventDefault()
      onWorkspaceSectionChange(section)
    } else {
      handleNavigation(event)
    }
  }

  return <div className="rating-shell">
    <header className="app-header">
      <div className="app-identity">
        <img className="institution-logo" src={`${import.meta.env.BASE_URL}ph-ludwigsburg-logo.png`} alt="Pädagogische Hochschule Ludwigsburg" />
        <div className="app-name"><ProjectLogo /></div>
      </div>
      <div className="app-context">
        <div className="app-context-summary"><strong>{title}</strong>{context}</div>
        <div className="application-navigation">
          <nav className="workflow-navigation" aria-label="Dozierenden-Arbeitsbereich">
            <a href="?workflow=preparation" onClick={handleNavigation} aria-current={preparation ? 'page' : undefined}>Vorbereitung</a>
            <a href="?workflow=g1.1&view=analysis" onClick={event => handleSectionNavigation(event, 'analysis')} aria-current={g11 && workspaceSection === 'analysis' ? 'page' : undefined}>Analyse</a>
            <a href="?workflow=g1.1&view=feedback" onClick={event => handleSectionNavigation(event, 'feedback')} aria-current={g11 && workspaceSection === 'feedback' ? 'page' : undefined}>Feedback</a>
            <a href="?workflow=g1.1&view=export" onClick={event => handleSectionNavigation(event, 'export')} aria-current={g11 && workspaceSection === 'export' ? 'page' : undefined}>Export</a>
          </nav>
        </div>
      </div>
    </header>
    {children}
  </div>
}
