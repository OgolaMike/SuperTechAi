import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthGate } from '@/components/AuthGate';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import './index.css';

const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <AppErrorBoundary>
        <AuthGate />
      </AppErrorBoundary>
    </StrictMode>,
  );
} else {
  document.body.innerHTML = '<main style="min-height:100vh;display:grid;place-items:center;background:#03070f;color:#ecfeff;font:16px system-ui;padding:24px;text-align:center"><div><h1>SuperTech AI</h1><p>The app could not start. Please refresh the page.</p></div></main>';
}

// Keep installed Appwrite PWAs on the current production shell after releases.
// A newly activated worker claims open tabs; reload once when control changes so
// the React bundle and HTML are upgraded together instead of leaving a stale UI
// running under the new service worker.
if ('serviceWorker' in navigator) {
  let refreshingForWorkerUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshingForWorkerUpdate) return;
    refreshingForWorkerUpdate = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((registration) => {
      void registration.update().catch(() => {
        /* A failed update check must not block app startup. */
      });
    }).catch(() => {
      /* PWA installation is optional; the web app must still start. */
    });
  });
}
