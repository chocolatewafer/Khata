import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import { App, firstPage } from './App';
import { initBack } from './lib/back';
import { prettyDate, toISO } from './lib/format';
import { preload } from './lib/live';
import { initSafety } from './lib/safety';
import { showToast } from './components/Toast';
import { initPwa } from './lib/pwa';
import './styles.css';

initPwa();
initBack();

// a lost ledger is put back before anything reads it
const restored = initSafety().catch(() => undefined);
void restored.then((at) => at !== undefined && showToast(`Your ledger was damaged. Khata restored it from its own copy of ${prettyDate(toISO(new Date(at)))}.`));

// a few milliseconds of reading first means the first frame already shows the real balance
void Promise.race([restored, new Promise((r) => setTimeout(r, 5000))]).then(() => Promise.all([preload(), firstPage()])).finally(() =>
  createRoot(document.getElementById('root')!).render(
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <App />
    </BrowserRouter>,
  ),
);
