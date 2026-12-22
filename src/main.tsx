import React from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from 'sonner'
import { MotionConfig } from 'framer-motion'
import App from './App.tsx'
import { SwAutoUpdate } from './components/SwAutoUpdate.tsx'
import '@fortawesome/fontawesome-free/css/all.min.css'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
    <App />
    <SwAutoUpdate />
    <Toaster
      position="top-right"
      closeButton
      offset={20}
      gap={12}
      visibleToasts={4}
      toastOptions={{ classNames: { toast: 'kima-toast' } }}
    />
    </MotionConfig>
  </React.StrictMode>,
)
