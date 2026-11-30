import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import './index.css';

// Recover cleanly from stale lazy chunk loads after a new PWA deploy
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  window.location.reload();
});

// Keep installed PWAs up-to-date automatically without ever getting stuck on a waiting SW
if ('serviceWorker' in navigator) {
  const bootTime = performance.now();
  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only auto-reload once right after opening the app so active edits are never interrupted
    if (!hadController || performance.now() - bootTime > 12_000) return;
    try {
      if (sessionStorage.getItem('openpics-sw-reloaded') === '1') return;
      sessionStorage.setItem('openpics-sw-reloaded', '1');
    } catch {
      // ignore storage restrictions
    }
    window.location.reload();
  });

  // Check for SW updates whenever the user returns to the app/PWA
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg) return;
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        return reg.update();
      })
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
