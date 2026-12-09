import { createRoot } from 'react-dom/client'
import G11Workbench from './G11Workbench'
import './index.css'

document.title = 'PReBi Demo v0.1'
createRoot(document.getElementById('root')!).render(<G11Workbench />)
