import { anyLayerOpen, subscribeLayers } from '../components/overlay';
import { isNative } from './native';

/**
 * The Back button and back gesture close what's on top (a sheet, a dialog) before leaving the page, and a
 * sheet with unsaved input asks first. Sheets and dialogs already treat Escape that way, so Back sends one.
 */
const closeTop = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

/**
 * In a browser, Back can't be intercepted, only spent: while something is open there is one extra history
 * entry on top of the page for it to use up.
 */
const onGuard = () => !!(history.state as { khataGuard?: boolean } | null)?.khataGuard;
const addGuard = () => !onGuard() && history.pushState({ ...history.state, khataGuard: true }, '');

function webBack() {
  let guarded = onGuard();
  subscribeLayers(() => {
    if (anyLayerOpen()) addGuard();
    guarded = onGuard();
  });
  window.addEventListener('popstate', () => {
    const left = guarded && !onGuard();
    guarded = onGuard();
    if (anyLayerOpen()) {
      closeTop();
      // still open (it asked to keep editing, or another layer was underneath): be ready for the next Back
      window.setTimeout(() => anyLayerOpen() && (addGuard(), (guarded = true)), 400);
    } else if (left) history.back(); // a spent guard left behind by a closed sheet; carry on to the real page
  });
}

async function nativeBack() {
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => {
    if (anyLayerOpen()) closeTop();
    else if (canGoBack) history.back();
    else void App.minimizeApp();
  });
}

export const initBack = () => (isNative() ? void nativeBack() : webBack());
