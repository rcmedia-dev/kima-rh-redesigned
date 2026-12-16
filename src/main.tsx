import React from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from 'sonner'
import App from './App.tsx'
import { PwaUpdateBar } from './components/PwaUpdateBar.tsx'
import '@fortawesome/fontawesome-free/css/all.min.css'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    <PwaUpdateBar />
    <Toaster
      position="top-right"
      closeButton
      offset={20}
      gap={12}
      visibleToasts={4}
      toastOptions={{ classNames: { toast: 'kima-toast' } }}
    />
  </React.StrictMode>,
)
