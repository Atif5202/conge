import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initTheme } from './shared/theme';

initTheme();

window.addEventListener('vite:preloadError', (event) => {
  const key = 'conge_chunk_reload_attempted';
  try {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      event.preventDefault();
      window.location.reload();
    }
  } catch {
    // Ignore storage errors and let ErrorBoundary handle recovery.
  }
});

createRoot(document.getElementById('root')!).render(<App />);

