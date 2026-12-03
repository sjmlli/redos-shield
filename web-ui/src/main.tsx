import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import init from './wasm-pkg/redos_shield_core';
import './index.css';
import App from './App.tsx';

init()
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>
    );
  })
  .catch((err) => {
    document.getElementById('root')!.innerHTML = `<pre style="color:#f43f5e;padding:24px;font-family:monospace;">Wasm Init Error:\n${err}</pre>`;
    console.error(err);
  });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
