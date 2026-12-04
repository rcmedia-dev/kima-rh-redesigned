import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import App from './App';
import '@fortawesome/fontawesome-free/css/all.min.css';
import './index.css';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
    <Toaster
      position="top-center"
      closeButton
      gap={10}
      visibleToasts={3}
      offset={{ top: 'calc(var(--ds-safe-top, 32px) + 10px)', left: 14, right: 14 }}
      mobileOffset={{ top: 'calc(var(--ds-safe-top, 32px) + 10px)', left: 14, right: 14 }}
      toastOptions={{ classNames: { toast: 'kima-toast' } }}
    />
  </StrictMode>
);
