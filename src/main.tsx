import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { getEnvConfig } from './lib/env';
import { registerServiceWorker } from './lib/pwa';
import { applyTheme, getStoredTheme } from './lib/theme';
import App from './App';

const env = getEnvConfig();
if (env.isConfigured && typeof document !== 'undefined') {
  try {
    const preconnect = document.createElement('link');
    preconnect.rel = 'preconnect';
    preconnect.href = new URL(env.supabaseUrl).origin;
    preconnect.crossOrigin = 'anonymous';
    document.head.appendChild(preconnect);
  } catch {
    // Ignore malformed URLs cleanly.
  }
}

applyTheme(getStoredTheme());
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
