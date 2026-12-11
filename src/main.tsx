import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { preparePresentationDemo, isPresentationDemo, DEMO_PREFIX } from './utils/presentationDemoSession';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';
import { installMobileViewport } from './utils/mobileViewport';
const disposeViewport = installMobileViewport();
if (import.meta.hot) import.meta.hot.dispose(disposeViewport);

async function mount() {
  await preparePresentationDemo();
  const root = createRoot(document.getElementById('root')!);
  let ended = false;
  if (isPresentationDemo()) window.addEventListener('presentation-demo-ended', () => {
    ended = true;
    root.unmount();
    document.getElementById('root')!.textContent = 'Deneme sona erdi. Geçici hesaplar ve içerikler silindi.';
  }, {once: true});
  const {default: App} = await import('./App.tsx');
  if (ended) return;
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <BrowserRouter basename={isPresentationDemo() ? DEMO_PREFIX : undefined}>
          <App />
        </BrowserRouter>
      </ErrorBoundary>
    </StrictMode>,
  );
}
void mount().catch(() => {
  document.getElementById('root')!.textContent = isPresentationDemo()
    ? 'Deneme kapalı veya sona erdi. Ana siteye dönmek için kapsapp.online adresini aç.'
    : 'KapsApp yüklenemedi. Lütfen sayfayı yenile.';
});
