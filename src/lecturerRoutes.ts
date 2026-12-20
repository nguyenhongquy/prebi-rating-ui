export type LecturerPilotView = 'analysis' | 'feedback' | 'export'

export type LecturerPilotRoute =
  | { workflow: 'preparation'; view: null; search: '?workflow=preparation' }
  | { workflow: 'g1.1'; view: LecturerPilotView; search: string }

const lecturerViews = new Set<LecturerPilotView>(['analysis', 'feedback', 'export'])

export function resolveLecturerPilotRoute(search: string): LecturerPilotRoute {
  const params = new URLSearchParams(search)
  const workflows = params.getAll('workflow')

  if (workflows.length === 1 && workflows[0] === 'g1.1') {
    const requestedView = params.getAll('view')
    if (requestedView.length > 1
      || (requestedView.length === 1 && !lecturerViews.has(requestedView[0] as LecturerPilotView))) {
      return { workflow: 'preparation', view: null, search: '?workflow=preparation' }
    }
    const view = requestedView[0] as LecturerPilotView | undefined ?? 'analysis'
    const searchParams = new URLSearchParams({ workflow: 'g1.1', view })
    if (params.get('preparationComplete') === '1') searchParams.set('preparationComplete', '1')
    return { workflow: 'g1.1', view, search: `?${searchParams.toString()}` }
  }

  return { workflow: 'preparation', view: null, search: '?workflow=preparation' }
}
