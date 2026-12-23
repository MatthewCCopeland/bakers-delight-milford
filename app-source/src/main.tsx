import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from '@/App'
import { start } from '@/lib/google'
import { startList } from '@/lib/orders'
import './index.css'

if (window.top !== window.self) {
  // Never run inside another site's page, where taps could be tricked. GitHub Pages can't send the header that forbids it.
  document.body.textContent = 'Open the order board in its own tab.'
} else if (start()) {
  startList()
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
}
