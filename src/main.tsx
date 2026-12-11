import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import { App, firstPage } from './App';
import { initBack } from './lib/back';
import { preload } from './lib/live';
import { initPwa } from './lib/pwa';
import './styles.css';

initPwa();
initBack();

// a few milliseconds of reading first means the first frame already shows the real balance
void Promise.all([preload(), firstPage()]).finally(() =>
  createRoot(document.getElementById('root')!).render(
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <App />
    </BrowserRouter>,
  ),
);
