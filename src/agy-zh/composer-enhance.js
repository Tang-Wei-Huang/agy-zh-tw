'use strict';

const STYLE_ID = 'agy-zh-composer-style';
const QUOTA_BAR_ID = 'agy-zh-quota-bar';
const BEAM_RING_CLASS = 'agy-beam-ring';

const KEY_BEAM_ENABLED = 'agy-zh:beam-enabled';
const KEY_BEAM_STYLE = 'agy-zh:beam-style';

const BEAM_STYLES = [
  { id: 'aurora', label: '全框極光' },
  { id: 'breathe', label: '極簡呼吸' },
  { id: 'twin', label: '雙軌細光' },
  { id: 'ice', label: '冰藍掃描' },
  { id: 'neon', label: '霓虹彩光' },
];

function isValidBeamStyle(id) {
  return BEAM_STYLES.some((s) => s.id === id);
}

function readBoolPref(key, defaultVal) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch (_err) {
    // Ignore storage errors
  }
  return defaultVal;
}

function writeBoolPref(key, val) {
  try {
    globalThis.localStorage?.setItem(key, String(Boolean(val)));
  } catch (_err) {
    // Ignore storage errors
  }
}

function readStrPref(key, defaultVal) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (typeof raw === 'string' && raw) return raw;
  } catch (_err) {
    // Ignore storage errors
  }
  return defaultVal;
}

function writeStrPref(key, val) {
  try {
    globalThis.localStorage?.setItem(key, String(val));
  } catch (_err) {
    // Ignore storage errors
  }
}

function ensureComposerStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    @property --agy-beam-angle {
      syntax: '<angle>';
      inherits: false;
      initial-value: 0deg;
    }
    @keyframes agy-beam-spin {
      from { --agy-beam-angle: 0deg; }
      to { --agy-beam-angle: 360deg; }
    }
    @keyframes agy-beam-breathe {
      0%, 100% { opacity: 0.35; }
      50% { opacity: 1; }
    }
    @keyframes agy-box-breathe {
      0%, 100% {
        box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.25), 0 0 10px rgba(59, 130, 246, 0.12);
      }
      50% {
        box-shadow: 0 0 0 1px rgba(99, 102, 241, 0.55), 0 0 22px rgba(99, 102, 241, 0.28);
      }
    }

    [data-agy-composer="1"] {
      transition: box-shadow 0.28s ease !important;
    }
    [data-agy-composer="1"] > .${BEAM_RING_CLASS} {
      position: absolute;
      inset: 0px;
      border-radius: inherit;
      padding: 1.5px;
      pointer-events: none;
      z-index: 4;
      opacity: 0;
      animation: none;
      transition: opacity 0.25s ease;
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
    }

    /* 1. 全框極光 (aurora) */
    [data-agy-composer="1"][data-agy-beam-style="aurora"] > .${BEAM_RING_CLASS} {
      padding: 1.5px;
      background: conic-gradient(
        from var(--agy-beam-angle),
        rgba(56, 189, 248, 0.55) 0deg,
        rgba(99, 102, 241, 0.85) 90deg,
        rgba(168, 85, 247, 0.75) 180deg,
        rgba(45, 212, 191, 0.8) 270deg,
        rgba(56, 189, 248, 0.55) 360deg
      );
    }
    [data-agy-composer="1"][data-agy-beam-style="aurora"][data-agy-working="1"] > .${BEAM_RING_CLASS},
    [data-agy-composer="1"][data-agy-beam-style="aurora"][data-agy-beam-preview="1"] > .${BEAM_RING_CLASS} {
      opacity: 0.95;
      animation: agy-beam-spin 4.2s linear infinite;
    }
    [data-agy-composer="1"][data-agy-beam-style="aurora"][data-agy-working="1"],
    [data-agy-composer="1"][data-agy-beam-style="aurora"][data-agy-beam-preview="1"] {
      box-shadow:
        0 0 0 1px rgba(99, 102, 241, 0.22),
        0 0 18px rgba(56, 189, 248, 0.16),
        0 0 28px rgba(168, 85, 247, 0.12) !important;
    }

    /* 2. 極簡呼吸 (breathe) */
    [data-agy-composer="1"][data-agy-beam-style="breathe"] > .${BEAM_RING_CLASS} {
      padding: 1.5px;
      background: linear-gradient(135deg, rgba(96, 165, 250, 0.9), rgba(129, 140, 248, 0.9));
    }
    [data-agy-composer="1"][data-agy-beam-style="breathe"][data-agy-working="1"] > .${BEAM_RING_CLASS},
    [data-agy-composer="1"][data-agy-beam-style="breathe"][data-agy-beam-preview="1"] > .${BEAM_RING_CLASS} {
      opacity: 1;
      animation: agy-beam-breathe 2.8s ease-in-out infinite;
    }
    [data-agy-composer="1"][data-agy-beam-style="breathe"][data-agy-working="1"],
    [data-agy-composer="1"][data-agy-beam-style="breathe"][data-agy-beam-preview="1"] {
      animation: agy-box-breathe 2.8s ease-in-out infinite !important;
    }

    /* 3. 雙軌細光 (twin) */
    [data-agy-composer="1"][data-agy-beam-style="twin"] > .${BEAM_RING_CLASS} {
      padding: 1.5px;
      background: conic-gradient(
        from var(--agy-beam-angle),
        transparent 0deg,
        rgba(56, 189, 248, 0.92) 32deg,
        transparent 72deg,
        transparent 180deg,
        rgba(168, 85, 247, 0.92) 212deg,
        transparent 252deg,
        transparent 360deg
      );
    }
    [data-agy-composer="1"][data-agy-beam-style="twin"][data-agy-working="1"] > .${BEAM_RING_CLASS},
    [data-agy-composer="1"][data-agy-beam-style="twin"][data-agy-beam-preview="1"] > .${BEAM_RING_CLASS} {
      opacity: 1;
      animation: agy-beam-spin 2.8s linear infinite;
    }
    [data-agy-composer="1"][data-agy-beam-style="twin"][data-agy-working="1"],
    [data-agy-composer="1"][data-agy-beam-style="twin"][data-agy-beam-preview="1"] {
      box-shadow: 0 0 14px rgba(56, 189, 248, 0.14), 0 0 14px rgba(168, 85, 247, 0.14) !important;
    }

    /* 4. 冰藍掃描 (ice) */
    [data-agy-composer="1"][data-agy-beam-style="ice"] > .${BEAM_RING_CLASS} {
      padding: 1.5px;
      background: conic-gradient(
        from var(--agy-beam-angle),
        transparent 0deg,
        transparent 265deg,
        rgba(125, 211, 252, 0.55) 300deg,
        rgba(224, 242, 254, 0.98) 338deg,
        rgba(186, 230, 253, 0.85) 352deg,
        transparent 360deg
      );
    }
    [data-agy-composer="1"][data-agy-beam-style="ice"][data-agy-working="1"] > .${BEAM_RING_CLASS},
    [data-agy-composer="1"][data-agy-beam-style="ice"][data-agy-beam-preview="1"] > .${BEAM_RING_CLASS} {
      opacity: 1;
      animation: agy-beam-spin 2.0s linear infinite;
    }
    [data-agy-composer="1"][data-agy-beam-style="ice"][data-agy-working="1"],
    [data-agy-composer="1"][data-agy-beam-style="ice"][data-agy-beam-preview="1"] {
      box-shadow: 0 0 0 1px rgba(125, 211, 252, 0.2), 0 0 14px rgba(186, 230, 253, 0.18) !important;
    }

    /* 5. 霓虹彩光 (neon) */
    [data-agy-composer="1"][data-agy-beam-style="neon"] > .${BEAM_RING_CLASS} {
      padding: 2px;
      background: conic-gradient(
        from var(--agy-beam-angle),
        #22d3ee 0deg,
        #3b82f6 72deg,
        #a855f7 144deg,
        #ec4899 216deg,
        #f59e0b 288deg,
        #22d3ee 360deg
      );
    }
    [data-agy-composer="1"][data-agy-beam-style="neon"][data-agy-working="1"] > .${BEAM_RING_CLASS},
    [data-agy-composer="1"][data-agy-beam-style="neon"][data-agy-beam-preview="1"] > .${BEAM_RING_CLASS} {
      opacity: 1;
      animation: agy-beam-spin 2.4s linear infinite;
    }
    [data-agy-composer="1"][data-agy-beam-style="neon"][data-agy-working="1"],
    [data-agy-composer="1"][data-agy-beam-style="neon"][data-agy-beam-preview="1"] {
      box-shadow:
        0 0 0 1px rgba(168, 85, 247, 0.35),
        0 0 24px rgba(236, 72, 153, 0.24),
        0 0 16px rgba(34, 211, 238, 0.22) !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function findComposerContainer() {
  const inputs = document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""]');
  let bestInput = null;
  let bestArea = 0;

  for (const inp of inputs) {
    if (inp.closest('#agy-zh-usage-modal')) continue;
    const r = inp.getBoundingClientRect();
    if (r.width < 200 || r.height < 16) continue;
    if (r.bottom < window.innerHeight * 0.35) continue;
    const area = r.width * r.height;
    if (area > bestArea) {
      bestArea = area;
      bestInput = inp;
    }
  }

  if (!bestInput) return null;

  let cur = bestInput.parentElement;
  let candidate = null;
  for (let depth = 0; depth < 7 && cur && cur !== document.body; depth++) {
    const r = cur.getBoundingClientRect();
    if (r.width >= 260 && r.width <= window.innerWidth * 0.96 && r.height >= 44 && r.height <= 480) {
      const cs = getComputedStyle(cur);
      const radius = parseFloat(cs.borderTopLeftRadius) || 0;
      const hasBorder = (parseFloat(cs.borderTopWidth) || 0) > 0 && cs.borderTopColor !== 'rgba(0, 0, 0, 0)';
      const hasBg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
      const hasShadow = cs.boxShadow && cs.boxShadow !== 'none';
      if (radius >= 8 && (hasBorder || hasBg || hasShadow)) {
        candidate = cur;
      }
    }
    cur = cur.parentElement;
  }

  return candidate || bestInput.parentElement;
}

function detectWorkingState(composerEl) {
  const scope = (composerEl && composerEl.parentElement) || composerEl || document.body;
  if (!scope) return false;

  const btns = scope.querySelectorAll('button, [role="button"]');
  for (const btn of btns) {
    if (btn.closest('#agy-zh-usage-modal')) continue;
    if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
    const r = btn.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;

    const label = [
      btn.innerText || btn.textContent || '',
      btn.getAttribute('aria-label') || '',
      btn.getAttribute('title') || '',
    ]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (
      /^(cancel(\s*\(ctrl\+d\))?|cancel generation|stop(\s+generating)?|取消(\s*\(ctrl\+d\))?|取消產生|停止(產生)?)$/i.test(
        label
      )
    ) {
      return true;
    }
  }

  const runningPerm = document.querySelector(
    '[aria-label*="Permissions cannot be changed while the agent is running"], [aria-label*="代理程式執行期間無法變更權限"]'
  );
  if (runningPerm) {
    const r = runningPerm.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
  }

  return false;
}

function createComposerEnhance() {
  let beamEnabled = readBoolPref(KEY_BEAM_ENABLED, true);
  let beamStyle = readStrPref(KEY_BEAM_STYLE, 'aurora');
  if (!isValidBeamStyle(beamStyle)) beamStyle = 'aurora';
  let lastWorking = false;
  let previewTimer = null;
  let previewActive = false;
  let observer = null;
  let syncTimer = null;

  function ensureComposerAttached() {
    ensureComposerStyles();

    const leftoverBar = document.getElementById(QUOTA_BAR_ID);
    if (leftoverBar) leftoverBar.remove();

    const composerEl = findComposerContainer();
    if (!composerEl) return;

    if (composerEl.getAttribute('data-agy-composer') !== '1') {
      composerEl.setAttribute('data-agy-composer', '1');
      if (getComputedStyle(composerEl).position === 'static') {
        composerEl.style.position = 'relative';
      }
    }
    composerEl.setAttribute('data-agy-beam-style', beamStyle);

    let ring = null;
    for (let i = 0; i < composerEl.children.length; i++) {
      if (composerEl.children[i].classList && composerEl.children[i].classList.contains(BEAM_RING_CLASS)) {
        ring = composerEl.children[i];
        break;
      }
    }
    if (!ring) {
      ring = document.createElement('div');
      ring.className = BEAM_RING_CLASS;
      ring.setAttribute('aria-hidden', 'true');
      composerEl.appendChild(ring);
    }

    lastWorking = detectWorkingState(composerEl);

    if (beamEnabled && lastWorking) {
      composerEl.setAttribute('data-agy-working', '1');
    } else {
      composerEl.removeAttribute('data-agy-working');
    }

    if (previewActive) {
      composerEl.setAttribute('data-agy-beam-preview', '1');
    } else {
      composerEl.removeAttribute('data-agy-beam-preview');
    }
  }

  function scheduleSync() {
    if (syncTimer) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      ensureComposerAttached();
    }, 150);
  }

  function start() {
    ensureComposerAttached();

    if (!observer && typeof MutationObserver !== 'undefined' && document.body) {
      observer = new MutationObserver(() => {
        scheduleSync();
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled', 'aria-disabled', 'aria-label'],
      });
    }
  }

  function isBeamEnabled() {
    return beamEnabled;
  }

  function toggleBeam() {
    beamEnabled = !beamEnabled;
    writeBoolPref(KEY_BEAM_ENABLED, beamEnabled);
    ensureComposerAttached();
    return beamEnabled;
  }

  function getBeamStyle() {
    return beamStyle;
  }

  function getBeamStyles() {
    return BEAM_STYLES.slice();
  }

  function setBeamStyle(id) {
    if (!isValidBeamStyle(id)) return beamStyle;
    beamStyle = id;
    writeStrPref(KEY_BEAM_STYLE, beamStyle);
    if (!beamEnabled) {
      beamEnabled = true;
      writeBoolPref(KEY_BEAM_ENABLED, true);
    }
    ensureComposerAttached();
    return beamStyle;
  }

  function previewBeam(ms = 5000) {
    if (previewTimer) clearTimeout(previewTimer);
    previewActive = true;
    ensureComposerAttached();
    previewTimer = setTimeout(() => {
      previewTimer = null;
      previewActive = false;
      ensureComposerAttached();
    }, ms);
  }

  return {
    start,
    isBeamEnabled,
    toggleBeam,
    getBeamStyle,
    getBeamStyles,
    setBeamStyle,
    previewBeam,
  };
}

module.exports = { createComposerEnhance };
