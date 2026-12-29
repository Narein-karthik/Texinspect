import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import { reportError } from './utils/errorMonitoring';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
// @ts-ignore: ignore missing CSS module declarations
import './index.css';
import { AuthProvider } from './features/auth/AuthProvider.tsx';

if (import.meta.env.MODE === 'staging') document.title = 'TexInspect — STAGING';

window.addEventListener('error', event => reportError('app.error', event.error));
window.addEventListener('unhandledrejection', event => reportError('app.promise', event.reason));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary><AuthProvider>
      <App />
    </AuthProvider></AppErrorBoundary>
  </StrictMode>,
);
