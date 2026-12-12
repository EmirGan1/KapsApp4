import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';
import { installMobileViewport } from './utils/mobileViewport';
const disposeViewport = installMobileViewport();
if (import.meta.hot) import.meta.hot.dispose(disposeViewport);

async function mount() {
  const root = createRoot(document.getElementById('root')!);
  const {default: App} = await import('./App.tsx');
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ErrorBoundary>
    </StrictMode>,
  );
}
void mount().catch(error => {
  console.error('[KapsApp startup]', error);
  const root = document.getElementById('root')!;
  root.replaceChildren();
  const message = document.createElement('div');
  message.style.cssText = 'min-height:100dvh;display:grid;place-content:center;gap:16px;padding:24px;background:#020617;color:#e2e8f0;font:16px system-ui;text-align:center';
  const text = document.createElement('p');
  text.textContent = 'KapsApp yüklenemedi. Lütfen sayfayı yenile.';
  const retry = document.createElement('button');
  retry.textContent = 'Yeniden dene';
  retry.style.cssText = 'padding:12px 20px;border:0;border-radius:12px;background:#2563eb;color:white;font:inherit;cursor:pointer';
  retry.onclick = () => window.location.reload();
  message.append(text, retry); root.append(message);
});
