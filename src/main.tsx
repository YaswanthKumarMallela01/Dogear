import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { registerServiceWorker } from './lib/pwa';
import { applyTheme, getStoredTheme } from './lib/theme';
import App from './App';

applyTheme(getStoredTheme());
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
