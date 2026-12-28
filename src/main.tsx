import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/permanent-marker/400.css'
import '@fontsource/rubik-spray-paint/400.css'
import './index.css'
import './card-effects.css'
import './play.css'
import App from './App.tsx'

// Ensure dark mode is applied from the start
document.documentElement.classList.add('dark')

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
