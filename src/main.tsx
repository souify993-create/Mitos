import React from 'react';
import ReactDOM from 'react-dom/client';
import { Buffer } from 'buffer';
import './index.css';

// Meteora/Solana SDKs expect the Node Buffer global in browser environments.
// Install it before loading the app bundle so SDK modules see it during evaluation.
(globalThis as typeof globalThis & { Buffer: typeof Buffer }).Buffer = Buffer;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration is non-blocking on unsupported browsers
    });
  });
}

void import('./App').then(({ default: App }) => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
});
