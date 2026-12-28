import '@fontsource-variable/archivo'
import { createRoot } from 'react-dom/client'
import { log } from './net/log'
import { androidVersion, browser, os } from './net/permissions'
import { App } from './ui/App'
import './ui/style.css'

void androidVersion().then(version => log(`${os} ${version ?? ''}, ${browser}`))
document.addEventListener('visibilitychange', () =>
  log(document.visibilityState === 'visible' ? 'Pagina di nuovo visibile' : 'Pagina in secondo piano'),
)

createRoot(document.getElementById('app')!).render(<App />)
