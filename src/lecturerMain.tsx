import { createRoot } from 'react-dom/client'
import G11Workbench from './G11Workbench'
import PreparationWorkbench from './PreparationWorkbench'
import { resolveLecturerPilotRoute } from './lecturerRoutes'
import './index.css'

const route = resolveLecturerPilotRoute(window.location.search)
if (window.location.search !== route.search) {
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${route.search}${window.location.hash}`)
}

document.title = route.workflow === 'preparation'
  ? 'PReBi · Reflexionen vorbereiten'
  : route.view === 'feedback'
    ? 'PReBi · Rückmeldungen'
    : route.view === 'export'
      ? 'PReBi · Export'
      : 'PReBi · Reflexionsanalyse'

createRoot(document.getElementById('root')!).render(route.workflow === 'preparation'
  ? <PreparationWorkbench />
  : <G11Workbench />)
