'use strict';

if (globalThis.__agyZhBootstrapped) {
  return;
}
globalThis.__agyZhBootstrapped = true;

const { createTranslator } = require('./dom-translator');
const { createUsagePanel } = require('./usage-panel');
const { createComposerEnhance } = require('./composer-enhance');

function boot() {
  let translator = null;
  let usagePanel = null;
  let composerEnhance = null;

  try {
    translator = createTranslator();
    translator.start();
  } catch (err) {
    console.error('[agy-zh] translator init failed:', err);
  }

  try {
    composerEnhance = createComposerEnhance({
      onOpenUsage: () => {
        if (usagePanel) usagePanel.openModal();
      },
    });
    composerEnhance.start();
  } catch (err) {
    console.error('[agy-zh] composer enhance init failed:', err);
  }

  try {
    usagePanel = createUsagePanel(translator, composerEnhance);
    usagePanel.start();
  } catch (err) {
    console.error('[agy-zh] usage panel init failed:', err);
  }

  globalThis.__agyZh = {
    translator,
    usagePanel,
    composerEnhance,
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && !e.altKey) {
        const key = (e.key || '').toUpperCase();
        if (key === 'U' && usagePanel) {
          e.preventDefault();
          usagePanel.toggleModal();
        } else if (key === 'L' && translator) {
          e.preventDefault();
          translator.toggleLanguage();
        }
      } else if (e.key === 'Escape' && usagePanel) {
        usagePanel.closeModal();
      }
    });
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
