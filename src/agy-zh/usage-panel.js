'use strict';

const { ipcRenderer } = require('electron');

const NAV_ROW_ID = 'agy-zh-usage-nav-row';
const NAV_BTN_ID = 'agy-zh-usage-nav-btn';
const MODAL_ID = 'agy-zh-usage-modal';
const STYLE_ID = 'agy-zh-usage-style';

function formatNumber(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('zh-TW');
}

function formatCompact(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000) return (num / 1_000_000).toFixed(2) + 'M';
  if (num >= 1_000) return (num / 1_000).toFixed(1) + 'K';
  return String(num);
}

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isDarkTheme() {
  try {
    const bg = getComputedStyle(document.body).backgroundColor;
    const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (!m) return true;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.5;
  } catch (_err) {
    return true;
  }
}

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #${NAV_ROW_ID} {
      display: block !important;
      width: 100% !important;
      flex: 0 0 auto !important;
      box-sizing: border-box !important;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    #${NAV_BTN_ID} {
      display: flex !important;
      align-items: center;
      gap: 8px;
      width: 100% !important;
      box-sizing: border-box !important;
      white-space: nowrap;
      overflow: hidden;
      padding: 6px 12px;
      margin: 2px 0;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 13px;
      line-height: 1.4;
      cursor: pointer;
      text-align: left;
      opacity: 0.88;
      transition: background-color 0.15s ease, opacity 0.15s ease;
    }
    #${NAV_BTN_ID}:hover {
      background: rgba(127, 127, 127, 0.14);
      opacity: 1;
    }
    #${MODAL_ID} {
      position: fixed;
      inset: 0;
      z-index: 2147483000;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.56);
      backdrop-filter: blur(6px);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei", sans-serif;
    }
    #${MODAL_ID}[data-theme="dark"] .agy-u-card {
      --bg: #16181d;
      --surface: #1e2128;
      --surface-2: #262a33;
      --border: rgba(255, 255, 255, 0.1);
      --text: #f3f4f6;
      --muted: #9ca3af;
      --accent: #3b82f6;
      --green: #10b981;
      --amber: #f59e0b;
      --purple: #a855f7;
      --hm-0: rgba(255, 255, 255, 0.06);
      --hm-1: rgba(16, 185, 129, 0.25);
      --hm-2: rgba(16, 185, 129, 0.48);
      --hm-3: rgba(16, 185, 129, 0.72);
      --hm-4: #10b981;
    }
    #${MODAL_ID}[data-theme="light"] .agy-u-card {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --border: rgba(15, 23, 42, 0.1);
      --text: #0f172a;
      --muted: #64748b;
      --accent: #2563eb;
      --green: #059669;
      --amber: #d97706;
      --purple: #9333ea;
      --hm-0: rgba(15, 23, 42, 0.07);
      --hm-1: rgba(5, 150, 105, 0.22);
      --hm-2: rgba(5, 150, 105, 0.45);
      --hm-3: rgba(5, 150, 105, 0.72);
      --hm-4: #059669;
    }
    .agy-u-card {
      width: min(1040px, 92vw);
      max-height: 88vh;
      display: flex;
      flex-direction: column;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
      overflow: hidden;
    }
    .agy-u-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 20px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .agy-u-title {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 16px;
      font-weight: 700;
    }
    .agy-u-meta {
      font-size: 11px;
      font-weight: 400;
      color: var(--muted);
    }
    .agy-u-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .agy-u-seg {
      display: inline-flex;
      align-items: center;
      padding: 3px;
      border-radius: 10px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      gap: 2px;
    }
    .agy-u-seg-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      padding: 5px 10px;
      border-radius: 7px;
      font-size: 12px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .agy-u-seg-btn:hover {
      color: var(--text);
    }
    .agy-u-seg-btn.active {
      background: var(--accent);
      color: #fff;
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
    }
    .agy-u-btn {
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      padding: 6px 11px;
      border-radius: 8px;
      font-size: 12px;
      cursor: pointer;
      transition: all 0.15s ease;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .agy-u-btn:hover {
      border-color: var(--accent);
    }
    .agy-u-btn.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
      font-weight: 600;
    }
    .agy-u-icon-btn {
      padding: 6px 9px;
      line-height: 1;
    }
    .agy-u-menu-wrap {
      position: relative;
      display: inline-flex;
    }
    .agy-u-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      min-width: 240px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.36);
      padding: 6px;
      z-index: 30;
      display: none;
      flex-direction: column;
      gap: 2px;
    }
    .agy-u-menu.open {
      display: flex;
    }
    .agy-u-menu-item {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--text);
      padding: 7px 10px;
      border-radius: 8px;
      font-size: 12px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      text-align: left;
    }
    .agy-u-menu-item:hover {
      background: var(--surface-2);
    }
    .agy-u-menu-badge {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--surface-2);
      color: var(--muted);
      border: 1px solid var(--border);
    }
    .agy-u-menu-sep {
      height: 1px;
      background: var(--border);
      margin: 4px 6px;
    }
    .agy-u-menu-foot {
      padding: 6px 10px 4px;
      font-size: 10px;
      color: var(--muted);
      word-break: break-all;
      line-height: 1.4;
    }
    .agy-u-menu-label {
      padding: 4px 10px 2px;
      font-size: 11px;
      color: var(--muted);
      font-weight: 600;
    }
    .agy-u-style-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 4px;
      padding: 4px 6px 6px;
    }
    .agy-u-style-pill {
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      padding: 5px 8px;
      border-radius: 7px;
      font-size: 11px;
      cursor: pointer;
      text-align: center;
      transition: all 0.15s ease;
    }
    .agy-u-style-pill:hover {
      border-color: var(--accent);
    }
    .agy-u-style-pill.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
      font-weight: 600;
    }
    .agy-u-toast {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 20px;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      color: var(--green);
      font-weight: 600;
    }
    .agy-u-toast-close {
      border: none;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
      font-size: 12px;
      padding: 2px 4px;
    }
    .agy-u-toast-close:hover {
      color: var(--text);
    }
    .agy-u-body {
      padding: 18px 20px 24px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .agy-u-kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
    }
    .agy-u-kpi {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .agy-u-kpi-label {
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .agy-u-kpi-val {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .agy-u-kpi-sub {
      font-size: 11px;
      color: var(--muted);
      margin-top: 4px;
    }
    .agy-u-grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 14px;
    }
    .agy-u-section {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .agy-u-section-title {
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .agy-u-chart {
      display: flex;
      align-items: flex-end;
      gap: 6px;
      height: 150px;
      padding-top: 12px;
      overflow-x: auto;
    }
    .agy-u-bar-col {
      flex: 1 0 26px;
      max-width: 44px;
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }
    .agy-u-bar-stack {
      width: 100%;
      display: flex;
      flex-direction: column-reverse;
      border-radius: 6px 6px 2px 2px;
      overflow: hidden;
      min-height: 2px;
      background: var(--surface-2);
    }
    .agy-u-bar-lbl {
      font-size: 10px;
      color: var(--muted);
      white-space: nowrap;
    }
    .agy-u-legend {
      display: flex;
      gap: 12px;
      font-size: 11px;
      color: var(--muted);
    }
    .agy-u-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 2px;
      margin-right: 4px;
    }
    .agy-u-row {
      margin-bottom: 10px;
    }
    .agy-u-row-head {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      margin-bottom: 4px;
      gap: 8px;
    }
    .agy-u-progress {
      height: 7px;
      background: var(--surface-2);
      border-radius: 999px;
      overflow: hidden;
    }
    .agy-u-progress-fill {
      height: 100%;
      background: var(--accent);
      border-radius: 999px;
    }
    .agy-u-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .agy-u-chip {
      font-size: 12px;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .agy-u-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    .agy-u-table th,
    .agy-u-table td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
    }
    .agy-u-table th {
      color: var(--muted);
      font-weight: 600;
    }
    .agy-u-mono {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    }
    .agy-u-subbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 20px;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      font-size: 11px;
      color: var(--muted);
    }
    .agy-u-heatmap {
      display: grid;
      grid-template-columns: repeat(12, minmax(12px, 1fr));
      grid-template-rows: repeat(7, 14px);
      grid-auto-flow: column;
      gap: 4px;
      padding: 4px 0 2px;
    }
    .agy-u-hm-cell {
      width: 100%;
      height: 14px;
      border-radius: 3px;
      background: var(--hm-0);
      transition: transform 0.1s ease;
    }
    .agy-u-hm-cell:hover {
      transform: scale(1.15);
      outline: 1px solid var(--text);
    }
    .agy-u-hm-cell[data-level="1"] { background: var(--hm-1); }
    .agy-u-hm-cell[data-level="2"] { background: var(--hm-2); }
    .agy-u-hm-cell[data-level="3"] { background: var(--hm-3); }
    .agy-u-hm-cell[data-level="4"] { background: var(--hm-4); }
    .agy-u-hm-legend {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: var(--muted);
    }
    .agy-u-hm-swatch {
      width: 10px;
      height: 10px;
      border-radius: 2px;
      display: inline-block;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function findPluginsNavItem() {
  const candidates = document.querySelectorAll('button, a, [role="button"], [role="menuitem"]');
  for (const el of candidates) {
    if (el.id === NAV_BTN_ID || el.closest(`#${MODAL_ID}`) || el.closest(`#${NAV_ROW_ID}`)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (rect.left > 340 || rect.width > 340) continue;
    const text = (el.innerText || el.textContent || '').trim();
    if (text === 'Plugins' || text === '外掛程式' || text === '外掛') {
      return el;
    }
  }
  return null;
}

function findVerticalRowAnchor(pluginsEl) {
  let row = pluginsEl;
  let fallback = null;

  for (let depth = 0; depth < 6 && row && row.parentElement && row.parentElement !== document.body; depth++) {
    const parent = row.parentElement;
    const parentRect = parent.getBoundingClientRect();
    if (parentRect.width > 420) {
      break;
    }

    const pStyle = getComputedStyle(parent);
    const display = pStyle.display || '';
    const flexDir = pStyle.flexDirection || '';

    if ((flexDir === 'column' || display === 'block') && parentRect.width <= 420) {
      fallback = { row, parent, isLi: row.tagName === 'LI' };
    }

    if ((display === 'flex' || display === 'inline-flex') && flexDir.startsWith('row')) {
      row = parent;
      continue;
    }

    const visibleChildren = [];
    for (let i = 0; i < parent.children.length; i++) {
      const ch = parent.children[i];
      if (ch.id === NAV_ROW_ID || ch.id === NAV_BTN_ID) continue;
      const r = ch.getBoundingClientRect();
      if (r.height > 0 && r.width > 0) {
        visibleChildren.push({ el: ch, rect: r });
      }
    }

    const rowRect = row.getBoundingClientRect();
    if (visibleChildren.length >= 2) {
      const hasVerticalSibling = visibleChildren.some(
        (sib) => sib.el !== row && Math.abs(sib.rect.top - rowRect.top) >= 14
      );
      if (hasVerticalSibling) {
        return { row, parent, isLi: row.tagName === 'LI' };
      }
    }

    if (visibleChildren.length === 1) {
      const grandParent = parent.parentElement;
      if (grandParent && grandParent !== document.body && grandParent.getBoundingClientRect().width <= 420) {
        row = parent;
        continue;
      }
    }

    row = parent;
  }

  if (fallback) return fallback;
  return { row: pluginsEl, parent: pluginsEl.parentElement, isLi: pluginsEl.tagName === 'LI' };
}

function createUsagePanel(translator, composerEnhance) {
  let currentRange = '7d';
  let lastData = null;
  let statusNotice = '';
  let sidebarObserver = null;
  let injectTimer = null;

  function createNavButton(pluginsEl) {
    const btn = document.createElement('button');
    btn.id = NAV_BTN_ID;
    btn.type = 'button';
    btn.setAttribute('data-agy-no-translate', '1');
    btn.title = '查看 Antigravity 用量分析 (Ctrl+Shift+U)';

    btn.style.setProperty('display', 'flex', 'important');
    btn.style.setProperty('align-items', 'center');
    btn.style.setProperty('gap', '8px');
    btn.style.setProperty('width', '100%', 'important');
    btn.style.setProperty('box-sizing', 'border-box', 'important');
    btn.style.setProperty('white-space', 'nowrap');
    btn.style.setProperty('overflow', 'hidden');

    if (pluginsEl) {
      try {
        const cs = getComputedStyle(pluginsEl);
        const rect = pluginsEl.getBoundingClientRect();
        if (rect.height >= 20 && rect.height <= 56) {
          btn.style.minHeight = `${Math.round(rect.height)}px`;
        } else if (cs.minHeight && cs.minHeight !== '0px') {
          btn.style.minHeight = cs.minHeight;
        }
        if (cs.paddingLeft) btn.style.paddingLeft = cs.paddingLeft;
        if (cs.paddingRight) btn.style.paddingRight = cs.paddingRight;
        if (cs.fontSize) btn.style.fontSize = cs.fontSize;
        if (cs.fontWeight) btn.style.fontWeight = cs.fontWeight;
        if (cs.borderRadius) btn.style.borderRadius = cs.borderRadius;
        if (cs.color) btn.style.color = cs.color;
        if (cs.fontFamily) btn.style.fontFamily = cs.fontFamily;
      } catch (_err) {
        // Keep defaults
      }
    }

    btn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">
        <path d="M3 3v18h18"></path>
        <rect x="7" y="10" width="3" height="7" rx="1"></rect>
        <rect x="12" y="6" width="3" height="11" rx="1"></rect>
        <rect x="17" y="13" width="3" height="4" rx="1"></rect>
      </svg>
      <span style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;">用量分析</span>
    `;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openModal();
    });
    return btn;
  }

  function isNavRowHealthy() {
    const navRow = document.getElementById(NAV_ROW_ID);
    const btn = document.getElementById(NAV_BTN_ID);
    if (!navRow || !btn || !navRow.contains(btn)) return false;

    const navRowRect = navRow.getBoundingClientRect();
    if (navRowRect.height <= 0 || navRowRect.width <= 0) return false;

    const pluginsEl = findPluginsNavItem();
    if (pluginsEl) {
      const pluginsRect = pluginsEl.getBoundingClientRect();
      if (pluginsRect.height > 0 && navRowRect.top < pluginsRect.bottom - 4) {
        return false;
      }
    }
    return true;
  }

  function ensureNavButtonInjected() {
    ensureStyles();
    if (isNavRowHealthy()) return;

    const staleRow = document.getElementById(NAV_ROW_ID);
    if (staleRow) staleRow.remove();
    const staleBtn = document.getElementById(NAV_BTN_ID);
    if (staleBtn) staleBtn.remove();

    const pluginsEl = findPluginsNavItem();
    if (!pluginsEl || !pluginsEl.parentElement) return;

    const anchor = findVerticalRowAnchor(pluginsEl);
    if (!anchor || !anchor.row || !anchor.row.parentElement) return;

    const navRow = document.createElement(anchor.isLi ? 'li' : 'div');
    navRow.id = NAV_ROW_ID;
    navRow.setAttribute('data-agy-no-translate', '1');
    navRow.style.cssText = 'display:block !important;width:100% !important;flex:0 0 auto !important;box-sizing:border-box !important;margin:0;padding:0;';

    const btn = createNavButton(pluginsEl);
    navRow.appendChild(btn);
    anchor.row.insertAdjacentElement('afterend', navRow);
  }

  function renderModalContent(modal, data) {
    const s = data.summary || {};
    const daily = Array.isArray(data.daily) ? data.daily : [];
    const maxDayTokens = Math.max(1, ...daily.map((d) => d.totalTokens || 0));
    const byModel = Array.isArray(data.byModel) ? data.byModel : [];
    const maxModelTokens = Math.max(1, ...byModel.map((m) => m.totalTokens || 0));
    const topTools = Array.isArray(data.topTools) ? data.topTools : [];
    const recent = Array.isArray(data.recentConversations) ? data.recentConversations : [];

    const barsHtml = daily.length
      ? daily.slice(-21).map((d) => {
          const total = d.totalTokens || 0;
          const totalPct = Math.max(3, Math.round((total / maxDayTokens) * 100));
          const inH = total > 0 ? Math.round((d.inputTokens / total) * 100) : 0;
          const cacheH = total > 0 ? Math.round((d.cacheReadTokens / total) * 100) : 0;
          const outH = Math.max(0, 100 - inH - cacheH);
          const tip = `${d.date}&#10;總計: ${formatNumber(total)}&#10;輸入: ${formatNumber(d.inputTokens)}&#10;快取讀取: ${formatNumber(d.cacheReadTokens)}&#10;輸出: ${formatNumber(d.outputTokens)}&#10;模型呼叫: ${d.calls} 次`;
          return `
            <div class="agy-u-bar-col" title="${tip}">
              <div class="agy-u-bar-stack" style="height:${totalPct}%">
                <div style="height:${inH}%;background:var(--accent);"></div>
                <div style="height:${cacheH}%;background:var(--green);"></div>
                <div style="height:${outH}%;background:var(--amber);"></div>
              </div>
              <div class="agy-u-bar-lbl">${escapeHtml(d.date.slice(5))}</div>
            </div>
          `;
        }).join('')
      : '<div style="color:var(--muted);font-size:12px;">此時間範圍內尚無記錄</div>';

    const modelsHtml = byModel.length
      ? byModel.map((m) => {
          const pct = Math.max(2, Math.round((m.totalTokens / maxModelTokens) * 100));
          return `
            <div class="agy-u-row">
              <div class="agy-u-row-head">
                <span class="agy-u-mono">${escapeHtml(m.model)}</span>
                <span>${formatCompact(m.totalTokens)} tokens (${m.calls} 次)</span>
              </div>
              <div class="agy-u-progress">
                <div class="agy-u-progress-fill" style="width:${pct}%"></div>
              </div>
            </div>
          `;
        }).join('')
      : '<div style="color:var(--muted);font-size:12px;">無模型資料</div>';

    const toolsHtml = topTools.length
      ? topTools.map((t) => `<span class="agy-u-chip agy-u-mono">${escapeHtml(t.name)} · <b>${t.count}</b></span>`).join('')
      : '<div style="color:var(--muted);font-size:12px;">無工具呼叫記錄</div>';

    const rowsHtml = recent.length
      ? recent.map((c) => `
          <tr>
            <td style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(c.title)}">${escapeHtml(c.title)}</td>
            <td class="agy-u-mono">${escapeHtml((c.models || []).join(', ') || '-')}</td>
            <td>${c.turns}</td>
            <td class="agy-u-mono">${formatCompact(c.inputTokens)} / ${formatCompact(c.cacheReadTokens)} / ${formatCompact(c.outputTokens)}</td>
            <td class="agy-u-mono"><b>${formatCompact(c.totalTokens)}</b></td>
            <td>${escapeHtml(formatDateTime(c.lastActive))}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="6" style="color:var(--muted);">尚無對話紀錄</td></tr>';

    const langCompact = translator && translator.isEnabled() ? '繁中' : 'EN';
    const untranslatedCount = translator ? translator.getUntranslatedStrings().length : 0;
    const heatmap = Array.isArray(data.heatmap) ? data.heatmap : [];
    const customDictPath = data.customDictPath ? String(data.customDictPath) : '';
    const cacheStats = data.cacheStats || null;
    const cacheMetaText = cacheStats
      ? `本機統計 · ${cacheStats.elapsedMs}ms · 快取 ${cacheStats.cacheHits}/${cacheStats.total}`
      : '資料來源：本機 transcript.jsonl';

    const mainActive = s.activeMainConversations ?? s.activeConversations ?? 0;
    const mainTotal = s.mainConversations ?? s.conversations ?? 0;
    const excludedCount = s.excludedChildConversations || 0;
    const kpiMainSub = excludedCount > 0
      ? `主要對話 ${formatNumber(mainTotal)} 個 · 已排除 ${formatNumber(excludedCount)} 個蜂群/子代理`
      : `主要對話資料夾：${formatNumber(mainTotal)} 個`;

    const heatmapHtml = heatmap.length
      ? heatmap.map((cell) => {
          const lvl = Math.min(4, Math.max(0, Number(cell.level) || 0));
          const tip = `${escapeHtml(cell.date)}&#10;總 Token: ${formatNumber(cell.totalTokens)}&#10;模型呼叫: ${formatNumber(cell.calls)} 次`;
          return `<div class="agy-u-hm-cell" data-level="${lvl}" title="${tip}"></div>`;
        }).join('')
      : '<div style="color:var(--muted);font-size:12px;">尚無熱力圖資料</div>';

    const toastHtml = statusNotice
      ? `
        <div class="agy-u-toast">
          <span id="agy-u-notice">${escapeHtml(statusNotice)}</span>
          <button class="agy-u-toast-close" data-action="dismiss-toast" title="關閉提示">✕</button>
        </div>
      `
      : '';

    const beamLabel = composerEnhance && composerEnhance.isBeamEnabled() ? '開啟' : '關閉';
    const currentBeamStyle = composerEnhance && typeof composerEnhance.getBeamStyle === 'function'
      ? composerEnhance.getBeamStyle()
      : 'aurora';
    const beamStylesList = composerEnhance && typeof composerEnhance.getBeamStyles === 'function'
      ? composerEnhance.getBeamStyles()
      : [];
    const stylePillsHtml = beamStylesList.map((st) => `
                  <button class="agy-u-style-pill ${st.id === currentBeamStyle ? 'active' : ''}" data-beam-style="${escapeHtml(st.id)}">${escapeHtml(st.label)}</button>
    `).join('');
    const composerMenuHtml = composerEnhance
      ? `
                <div class="agy-u-menu-sep"></div>
                <div class="agy-u-menu-label">流光樣式（點擊即時預覽）</div>
                <div class="agy-u-style-grid">${stylePillsHtml}</div>
                <button class="agy-u-menu-item" data-action="preview-beam">
                  <span>✨ 預覽目前流光</span>
                  <span class="agy-u-menu-badge">5 秒</span>
                </button>
                <button class="agy-u-menu-item" data-action="toggle-beam">
                  <span>輸入框流光邊框</span>
                  <span class="agy-u-menu-badge">${beamLabel}</span>
                </button>
      `
      : '';

    modal.innerHTML = `
      <div class="agy-u-card" data-agy-no-translate="1">
        <div class="agy-u-header">
          <div class="agy-u-title">
            <span>📊 Antigravity 用量分析</span>
            <span class="agy-u-meta">${escapeHtml(cacheMetaText)}</span>
          </div>
          <div class="agy-u-controls">
            <div class="agy-u-seg" role="tablist" aria-label="時間範圍">
              <button class="agy-u-seg-btn ${currentRange === 'today' ? 'active' : ''}" data-range="today">今天</button>
              <button class="agy-u-seg-btn ${currentRange === '7d' ? 'active' : ''}" data-range="7d">7 天</button>
              <button class="agy-u-seg-btn ${currentRange === '30d' ? 'active' : ''}" data-range="30d">30 天</button>
              <button class="agy-u-seg-btn ${currentRange === 'all' ? 'active' : ''}" data-range="all">全部</button>
            </div>
            <button class="agy-u-btn" data-action="refresh" title="重新整理用量資料">↻ 重新整理</button>
            <button class="agy-u-btn" data-action="toggle-lang" title="切換繁體中文 / 英文介面 (Ctrl+Shift+L)">🌐 ${langCompact}</button>
            <div class="agy-u-menu-wrap">
              <button class="agy-u-btn" data-action="toggle-menu" aria-haspopup="true" aria-expanded="false">⚙ 工具 ▾</button>
              <div class="agy-u-menu" id="agy-u-tools-menu">
                <button class="agy-u-menu-item" data-action="reload-dict">
                  <span>熱重載字典</span>
                  <span class="agy-u-menu-badge">即時</span>
                </button>
                <button class="agy-u-menu-item" data-action="scan-untranslated">
                  <span>掃描畫面未翻譯</span>
                  <span class="agy-u-menu-badge">同步</span>
                </button>
                <button class="agy-u-menu-item" data-action="export-untranslated">
                  <span>匯出未翻譯詞彙</span>
                  <span class="agy-u-menu-badge">${untranslatedCount}</span>
                </button>
                <div class="agy-u-menu-sep"></div>
                <button class="agy-u-menu-item" data-action="export-usage">
                  <span>匯出用量 JSON</span>
                  <span class="agy-u-menu-badge">.${escapeHtml(currentRange)}</span>
                </button>
                ${composerMenuHtml}
                <div class="agy-u-menu-sep"></div>
                <div class="agy-u-menu-foot">自訂字典：${escapeHtml(customDictPath || '~/.gemini/antigravity/agy-zh-custom.json')}</div>
              </div>
            </div>
            <button class="agy-u-btn agy-u-icon-btn" data-action="close" title="關閉 (Esc)">✕</button>
          </div>
        </div>
        ${toastHtml}
        <div class="agy-u-body">
          <div class="agy-u-kpis">
            <div class="agy-u-kpi">
              <div class="agy-u-kpi-label">主要對話 / 用戶訊息</div>
              <div class="agy-u-kpi-val">${formatNumber(mainActive)} / ${formatNumber(s.userMessages)}</div>
              <div class="agy-u-kpi-sub">${escapeHtml(kpiMainSub)}</div>
            </div>
            <div class="agy-u-kpi">
              <div class="agy-u-kpi-label">總 Token 用量</div>
              <div class="agy-u-kpi-val">${formatCompact(s.totalTokens)}</div>
              <div class="agy-u-kpi-sub">模型呼叫 ${formatNumber(s.modelCalls)} 次 · 工具 ${formatNumber(s.toolCalls)} 次</div>
            </div>
            <div class="agy-u-kpi">
              <div class="agy-u-kpi-label">輸入 / 快取讀取 Token</div>
              <div class="agy-u-kpi-val">${formatCompact(s.inputTokens)} / ${formatCompact(s.cacheReadTokens)}</div>
              <div class="agy-u-kpi-sub">快取命中率：${s.cacheHitRate || 0}%</div>
            </div>
            <div class="agy-u-kpi">
              <div class="agy-u-kpi-label">輸出 Token</div>
              <div class="agy-u-kpi-val">${formatCompact(s.outputTokens)}</div>
              <div class="agy-u-kpi-sub">實際數字：${formatNumber(s.outputTokens)}</div>
            </div>
          </div>

          <div class="agy-u-section">
            <div class="agy-u-section-title">
              <span>近 12 週活動熱力圖（Activity Heatmap）</span>
              <div class="agy-u-hm-legend">
                <span>少</span>
                <i class="agy-u-hm-swatch" style="background:var(--hm-0)"></i>
                <i class="agy-u-hm-swatch" style="background:var(--hm-1)"></i>
                <i class="agy-u-hm-swatch" style="background:var(--hm-2)"></i>
                <i class="agy-u-hm-swatch" style="background:var(--hm-3)"></i>
                <i class="agy-u-hm-swatch" style="background:var(--hm-4)"></i>
                <span>多</span>
              </div>
            </div>
            <div class="agy-u-heatmap">${heatmapHtml}</div>
          </div>

          <div class="agy-u-section">
            <div class="agy-u-section-title">
              <span>每日 Token 趨勢（最多顯示最近 21 天）</span>
              <div class="agy-u-legend">
                <span><i class="agy-u-dot" style="background:var(--accent)"></i>輸入</span>
                <span><i class="agy-u-dot" style="background:var(--green)"></i>快取讀取</span>
                <span><i class="agy-u-dot" style="background:var(--amber)"></i>輸出</span>
              </div>
            </div>
            <div class="agy-u-chart">${barsHtml}</div>
          </div>

          <div class="agy-u-grid-2">
            <div class="agy-u-section">
              <div class="agy-u-section-title"><span>模型用量分佈</span></div>
              ${modelsHtml}
            </div>
            <div class="agy-u-section">
              <div class="agy-u-section-title"><span>常用工具 Top 12</span></div>
              <div class="agy-u-chips">${toolsHtml}</div>
            </div>
          </div>

          <div class="agy-u-section">
            <div class="agy-u-section-title"><span>近期對話用量明細（僅主要對話，前 25 筆）</span></div>
            <div style="overflow-x:auto;">
              <table class="agy-u-table">
                <thead>
                  <tr>
                    <th>對話摘要</th>
                    <th>模型</th>
                    <th>回合</th>
                    <th>輸入 / 快取 / 輸出</th>
                    <th>總 Token</th>
                    <th>最後活躍</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    const toolsMenu = modal.querySelector('#agy-u-tools-menu');
    const toggleMenuBtn = modal.querySelector('[data-action="toggle-menu"]');
    const closeToolsMenu = () => {
      if (toolsMenu) toolsMenu.classList.remove('open');
      if (toggleMenuBtn) toggleMenuBtn.setAttribute('aria-expanded', 'false');
    };

    toggleMenuBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!toolsMenu) return;
      const isOpen = toolsMenu.classList.toggle('open');
      toggleMenuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    modal.querySelector('.agy-u-card')?.addEventListener('click', (e) => {
      if (toolsMenu && toolsMenu.classList.contains('open')) {
        if (!e.target.closest('.agy-u-menu-wrap')) {
          closeToolsMenu();
        }
      }
    });

    modal.querySelectorAll('[data-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeToolsMenu();
        currentRange = btn.getAttribute('data-range') || '7d';
        loadAndRender(modal);
      });
    });

    modal.querySelector('[data-action="refresh"]')?.addEventListener('click', () => {
      closeToolsMenu();
      loadAndRender(modal);
    });
    modal.querySelector('[data-action="close"]')?.addEventListener('click', closeModal);
    modal.querySelector('[data-action="dismiss-toast"]')?.addEventListener('click', () => {
      statusNotice = '';
      renderModalContent(modal, lastData || data);
    });
    modal.querySelector('[data-action="toggle-lang"]')?.addEventListener('click', () => {
      closeToolsMenu();
      if (translator) {
        translator.toggleLanguage();
        renderModalContent(modal, lastData || data);
      }
    });
    modal.querySelector('[data-action="reload-dict"]')?.addEventListener('click', () => {
      closeToolsMenu();
      if (translator && typeof translator.reloadDictionary === 'function') {
        const info = translator.reloadDictionary();
        statusNotice = `已熱重載字典（詞彙 ${info.exactCount} 筆，未翻譯 ${info.untranslatedCount} 筆）`;
        renderModalContent(modal, lastData || data);
      }
    });
    modal.querySelector('[data-action="scan-untranslated"]')?.addEventListener('click', () => {
      closeToolsMenu();
      if (translator && typeof translator.rescanAll === 'function') {
        translator.rescanAll();
      }
      const list = translator ? translator.getUntranslatedStrings() : [];
      statusNotice = `已掃描並同步至 untranslated.json（共 ${list.length} 筆未翻譯，可直接請 AI 幫你加入字典）`;
      renderModalContent(modal, lastData || data);
    });
    modal.querySelector('[data-action="export-untranslated"]')?.addEventListener('click', () => {
      closeToolsMenu();
      const list = translator ? translator.getUntranslatedStrings() : [];
      downloadJson('agy-untranslated-strings.json', { count: list.length, strings: list });
    });
    modal.querySelector('[data-action="export-usage"]')?.addEventListener('click', () => {
      closeToolsMenu();
      downloadJson(`agy-usage-${currentRange}.json`, lastData || data);
    });
    modal.querySelectorAll('[data-beam-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const styleId = btn.getAttribute('data-beam-style');
        closeToolsMenu();
        closeModal();
        if (composerEnhance && typeof composerEnhance.setBeamStyle === 'function' && styleId) {
          composerEnhance.setBeamStyle(styleId);
          if (typeof composerEnhance.previewBeam === 'function') {
            composerEnhance.previewBeam(5000);
          }
        }
      });
    });
    modal.querySelector('[data-action="preview-beam"]')?.addEventListener('click', () => {
      closeToolsMenu();
      closeModal();
      if (composerEnhance && typeof composerEnhance.previewBeam === 'function') {
        composerEnhance.previewBeam(5000);
      }
    });
    modal.querySelector('[data-action="toggle-beam"]')?.addEventListener('click', () => {
      closeToolsMenu();
      if (composerEnhance && typeof composerEnhance.toggleBeam === 'function') {
        const next = composerEnhance.toggleBeam();
        statusNotice = next ? '已開啟輸入框流光邊框（生成回答時顯示）' : '已關閉輸入框流光邊框';
        renderModalContent(modal, lastData || data);
      }
    });
  }

  async function loadAndRender(modal) {
    try {
      const data = await ipcRenderer.invoke('agy-zh:get-usage', { range: currentRange });
      lastData = data;
      renderModalContent(modal, data);
    } catch (err) {
      modal.innerHTML = `
        <div class="agy-u-card" data-agy-no-translate="1" style="padding:24px;">
          <div style="font-size:15px;font-weight:700;margin-bottom:8px;">無法讀取用量資料</div>
          <div style="font-size:12px;color:var(--muted);margin-bottom:16px;">${escapeHtml(err && err.message ? err.message : String(err))}</div>
          <button class="agy-u-btn" id="agy-u-err-close">關閉</button>
        </div>
      `;
      modal.querySelector('#agy-u-err-close')?.addEventListener('click', closeModal);
    }
  }

  function closeModal() {
    const existing = document.getElementById(MODAL_ID);
    if (existing) existing.remove();
  }

  function openModal() {
    ensureStyles();
    if (document.getElementById(MODAL_ID)) return;

    const modal = document.createElement('div');
    modal.id = MODAL_ID;
    modal.setAttribute('data-agy-usage-panel', '1');
    modal.setAttribute('data-agy-no-translate', '1');
    modal.setAttribute('data-theme', isDarkTheme() ? 'dark' : 'light');

    modal.innerHTML = `
      <div class="agy-u-card" style="padding:32px;align-items:center;justify-content:center;">
        <div>正在統計本機對話用量...</div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    document.body.appendChild(modal);
    loadAndRender(modal);
  }

  function toggleModal() {
    if (document.getElementById(MODAL_ID)) {
      closeModal();
    } else {
      openModal();
    }
  }

  function start() {
    ensureNavButtonInjected();
    if (!sidebarObserver && typeof MutationObserver !== 'undefined') {
      sidebarObserver = new MutationObserver(() => {
        if (isNavRowHealthy()) return;
        if (injectTimer) return;
        injectTimer = setTimeout(() => {
          injectTimer = null;
          ensureNavButtonInjected();
        }, 250);
      });
      const obsTarget = document.body || document.documentElement;
      if (obsTarget) {
        sidebarObserver.observe(obsTarget, { childList: true, subtree: true });
      }
    }
  }

  return {
    start,
    openModal,
    closeModal,
    toggleModal,
  };
}

module.exports = { createUsagePanel };
