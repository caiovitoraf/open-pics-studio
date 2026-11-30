import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { getIOSVersion, isBelowIOS164, pushDiagnostic } from './engine/iosDiagnostics';
import './index.css';
import { flushSessionNow, markReloadReason } from './store/sessionPersistence';

window.addEventListener('error', (event) => {
  const msg = event.message || (event.error instanceof Error ? event.error.message : 'Erro inesperado');
  pushDiagnostic('erro-js', msg);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const msg =
    reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : 'Promessa rejeitada';
  pushDiagnostic('erro-async', msg);
});

function hasWebGL2Support(): boolean {
  if (typeof document === 'undefined') return true;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  try {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function renderUnsupportedFallback(title: string, description: string, detail?: string): void {
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  createRoot(rootEl).render(
    <main className="flex min-h-[100dvh] w-full items-center justify-center bg-[#0b0b0c] p-6 text-[#f5f6fa]">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141416] p-6 text-center">
        <h1 className="text-lg font-semibold text-[#f5f6fa]">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#b4b6be]">{description}</p>
        {detail && <p className="mt-3 text-xs text-[#8a8d98]">{detail}</p>}
      </div>
    </main>
  );
}

/**
 * Reload for an app update WITHOUT losing work: the current recipe is saved first and the
 * photo is already in IndexedDB, so the next boot restores the session and tells the user why.
 */
let reloading = false;
function reloadPreservingSession() {
  if (reloading) return;
  reloading = true;
  markReloadReason('update');
  const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, 800));
  void Promise.race([flushSessionNow(), timeout]).finally(() => window.location.reload());
}

// Recover cleanly from stale lazy chunk loads after a new PWA deploy
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadPreservingSession();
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
    reloadPreservingSession();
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

if (isBelowIOS164()) {
  const ver = getIOSVersion();
  const detail = ver ? `Versão detectada: iOS ${ver[0]}.${ver[1]}.` : undefined;
  pushDiagnostic('compat', `iOS abaixo de 16.4 (${ver ? `${ver[0]}.${ver[1]}` : 'desconhecido'})`);
  renderUnsupportedFallback(
    'Atualize o iOS para usar o OpenPics',
    'O OpenPics Studio precisa do iOS 16.4 ou mais recente para editar e exportar suas fotos com segurança no navegador.',
    detail
  );
} else if (!hasWebGL2Support()) {
  pushDiagnostic('compat', 'WebGL2 indisponível no boot');
  renderUnsupportedFallback(
    'WebGL2 indisponível neste navegador',
    'O OpenPics Studio precisa de WebGL2 para processar imagens localmente. Atualize seu navegador ou ative a aceleração gráfica.'
  );
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}
