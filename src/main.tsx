import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { connect, disconnect, googleSheets, isConnected, pickSheet, prepare } from './store/google'
import { App } from './ui/App'
import './ui/styles.css'

prepare().catch(() => {}) // connect() tries again and reports the problem

const google = { api: googleSheets(), connect, disconnect, isConnected, pickSheet }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App {...google} />
    </HashRouter>
  </StrictMode>,
)
