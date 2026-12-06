'use strict';

const STORAGE_KEY = 'agy-zh:enabled';
const ATTRS_TO_TRANSLATE = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'TEXTAREA',
  'INPUT',
  'KBD',
  'SAMP',
  'SVG',
  'CANVAS',
  'VIDEO',
  'AUDIO',
]);
const SKIP_SELECTOR = [
  '.monaco-editor',
  '.xterm',
  '.xterm-screen',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[data-agy-no-translate]',
  '[data-agy-usage-panel]',
  '[data-message-content]',
  '.message-content',
  '[class*="chat-message"]',
  '[class*="assistant-message"]',
  '[class*="user-message"]',
].join(',');
const SLASH_CMD_PREFIXED_RE = /^\/[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const TYPEAHEAD_TOKEN_RE = /^[\/@]?[a-z0-9][a-z0-9._:-]*$/;
const LOWERCASE_SINGLE_TOKEN_RE = /^[a-z][a-z0-9._:-]*$/;

function readDictionaryRaw() {
  try {
    const electron = require('electron');
    if (electron && electron.ipcRenderer && typeof electron.ipcRenderer.sendSync === 'function') {
      const res = electron.ipcRenderer.sendSync('agy-zh:get-dict-sync');
      if (typeof res === 'string' && res.trim()) {
        return res;
      }
    }
  } catch (_err) {
    // Fallback to fs in non-sandboxed or Node test environments
  }
  try {
    const fs = require('fs');
    const path = require('path');
    const dictPath = path.join(__dirname, 'zh-tw.json');
    return fs.readFileSync(dictPath, 'utf8');
  } catch (_err) {
    return '{}';
  }
}

function loadDictionary() {
  const raw = readDictionaryRaw();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch (_err) {
    data = {};
  }

  const exactMap = new Map();
  const exactLowerMap = new Map();
  if (data.exact && typeof data.exact === 'object') {
    for (const [k, v] of Object.entries(data.exact)) {
      if (typeof k === 'string' && typeof v === 'string') {
        exactMap.set(k, v);
        exactLowerMap.set(k.toLowerCase(), v);
      }
    }
  }

  const regexRules = [];
  if (Array.isArray(data.regex)) {
    for (const item of data.regex) {
      if (item && typeof item.pattern === 'string' && typeof item.replace === 'string') {
        try {
          regexRules.push({
            re: new RegExp(item.pattern, item.flags || ''),
            replace: item.replace,
          });
        } catch (_err) {
          // Ignore invalid user regex entries
        }
      }
    }
  }

  return { exactMap, exactLowerMap, regexRules };
}

function createTranslator() {
  let { exactMap, exactLowerMap, regexRules } = loadDictionary();
  const origTextMap = new WeakMap();
  const origAttrMap = new WeakMap();
  const observedRoots = new WeakSet();
  const untranslated = new Set();

  let enabled = true;
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (saved === 'false') enabled = false;
  } catch (_err) {
    // Ignore storage access errors in restricted contexts
  }

  let observer = null;
  let pendingRoots = new Set();
  let scheduled = false;
  let pendingReport = new Set();
  let reportTimer = null;
  let ipcListenerAttached = false;

  function flushUntranslated() {
    if (reportTimer) {
      clearTimeout(reportTimer);
      reportTimer = null;
    }
    if (untranslated.size === 0) return;
    pendingReport.clear();
    try {
      const electron = require('electron');
      if (electron && electron.ipcRenderer && typeof electron.ipcRenderer.send === 'function') {
        electron.ipcRenderer.send('agy-zh:report-untranslated', Array.from(untranslated));
      }
    } catch (_err) {
      // Ignore in non-IPC test environments
    }
  }

  function scheduleReportUntranslated() {
    if (reportTimer) return;
    reportTimer = setTimeout(() => {
      reportTimer = null;
      if (pendingReport.size > 0) {
        flushUntranslated();
      }
    }, 2500);
  }

  function isSkippedElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAGS.has(el.tagName)) return true;
    try {
      if (el.closest && el.closest(SKIP_SELECTOR)) return true;
    } catch (_err) {
      return false;
    }
    return false;
  }

  function matchExactOrRegex(str) {
    let hit = exactMap.get(str);
    if (!hit && !LOWERCASE_SINGLE_TOKEN_RE.test(str)) {
      hit = exactLowerMap.get(str.toLowerCase());
    }
    if (!hit) {
      for (let i = 0; i < regexRules.length; i++) {
        const rule = regexRules[i];
        if (rule.re.test(str)) {
          hit = str.replace(rule.re, rule.replace);
          break;
        }
      }
    }
    return hit || null;
  }

  function localizePunctuation(punct) {
    if (punct === ':') return '：';
    if (punct === '.') return '。';
    if (punct === '...' || punct === '…') return '...';
    return punct;
  }

  function lookupTranslation(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const trimmed = rawText.trim();
    if (!trimmed) return null;
    // Fast short-circuit for strings without ASCII letters
    if (!/[A-Za-z]/.test(trimmed)) return null;

    const normalized = trimmed.replace(/\s+/g, ' ');
    let translated = matchExactOrRegex(normalized);

    if (!translated) {
      const punctMatch = normalized.match(/^(.*?)\s*(:|\.{3}|…|\.)$/);
      if (punctMatch && punctMatch[1]) {
        const stem = punctMatch[1].trim();
        const punct = punctMatch[2];
        const stemHit =
          exactMap.get(stem) ||
          (!LOWERCASE_SINGLE_TOKEN_RE.test(stem) ? exactLowerMap.get(stem.toLowerCase()) : null);
        if (stemHit) {
          const zhPunct = localizePunctuation(punct);
          if (/[：。…]$/.test(stemHit) || stemHit.endsWith('...')) {
            translated = stemHit;
          } else {
            translated = stemHit + zhPunct;
          }
        }
      }
    }

    if (!translated) {
      if (normalized.length >= 2 && normalized.length <= 220 && untranslated.size < 2000) {
        if (!untranslated.has(normalized)) {
          untranslated.add(normalized);
          pendingReport.add(normalized);
          scheduleReportUntranslated();
        }
      }
      return null;
    }

    const leadIdx = rawText.indexOf(trimmed);
    const lead = rawText.slice(0, leadIdx);
    const tail = rawText.slice(leadIdx + trimmed.length);
    return lead + translated + tail;
  }

  function isInsideTypeaheadMenu(el) {
    let cur = el;
    for (let depth = 0; cur && depth < 14; depth++) {
      if (cur.nodeType === 1) {
        const aria = cur.getAttribute && cur.getAttribute('aria-label');
        if (aria === 'Typeahead menu' || aria === '指令自動補全選單') {
          return true;
        }
        const role = cur.getAttribute && cur.getAttribute('role');
        if (role === 'listbox' || role === 'option') {
          return true;
        }
        const savedAttrs = origAttrMap.get(cur);
        if (savedAttrs && savedAttrs['aria-label'] && savedAttrs['aria-label'].orig === 'Typeahead menu') {
          return true;
        }
        const cls = typeof cur.className === 'string' ? cur.className : '';
        if (cls && /typeahead|slash-command|command-menu/i.test(cls)) {
          return true;
        }
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function isSlashCommandTextNode(node, parent, trimmed) {
    if (!trimmed) return false;
    // 1. Standalone /command token anywhere (e.g. "/btw", "/plan", "/agy-customizations")
    if (SLASH_CMD_PREFIXED_RE.test(trimmed)) {
      return true;
    }
    // 2. Lowercase command token immediately preceded by "/" or inside a "/command" parent element
    if (TYPEAHEAD_TOKEN_RE.test(trimmed)) {
      const prevNodeText =
        node.previousSibling && typeof node.previousSibling.nodeValue === 'string'
          ? node.previousSibling.nodeValue.trim()
          : '';
      const prevElText =
        parent && parent.previousElementSibling
          ? (parent.previousElementSibling.textContent || '').trim()
          : '';
      if (prevNodeText === '/' || prevElText === '/') {
        return true;
      }
      const parentText =
        parent && typeof parent.textContent === 'string' ? parent.textContent.trim() : '';
      if (SLASH_CMD_PREFIXED_RE.test(parentText)) {
        return true;
      }
    }
    // 3. Lowercase single-token command names (including filter-split highlights) inside Typeahead menu;
    //    multi-word / capitalized descriptions are NOT matched and stay translated.
    if (isInsideTypeaheadMenu(parent)) {
      if (TYPEAHEAD_TOKEN_RE.test(trimmed)) {
        return true;
      }
      const parentText =
        parent && typeof parent.textContent === 'string' ? parent.textContent.trim() : '';
      if (parentText && TYPEAHEAD_TOKEN_RE.test(parentText)) {
        return true;
      }
    }
    return false;
  }

  function processTextNode(node) {
    const parent = node.parentElement;
    if (!parent || isSkippedElement(parent)) return;

    const current = node.nodeValue;
    if (!current || !current.trim()) return;

    const saved = origTextMap.get(node);
    const isTracked = saved && (current === saved.translated || current === saved.orig);

    if (enabled) {
      const baseText = isTracked ? saved.orig : current;
      if (isSlashCommandTextNode(node, parent, baseText.trim())) {
        if (isTracked) {
          if (saved.orig !== current) {
            node.nodeValue = saved.orig;
          }
          origTextMap.delete(node);
        }
        return;
      }
      const next = lookupTranslation(baseText);
      if (next) {
        if (!isTracked) {
          origTextMap.set(node, { orig: current, translated: next });
        } else if (saved.translated !== next) {
          saved.translated = next;
        }
        if (next !== current) {
          node.nodeValue = next;
        }
      } else if (isTracked) {
        if (saved.orig !== current) {
          node.nodeValue = saved.orig;
        }
        origTextMap.delete(node);
      } else if (saved) {
        origTextMap.delete(node);
      }
    } else if (isTracked) {
      if (saved.orig !== current) {
        node.nodeValue = saved.orig;
      }
    } else if (saved) {
      origTextMap.delete(node);
    }
  }

  function processAttributes(el) {
    if (!el || el.nodeType !== 1 || isSkippedElement(el)) return;
    let savedAttrs = origAttrMap.get(el);

    for (let i = 0; i < ATTRS_TO_TRANSLATE.length; i++) {
      const attr = ATTRS_TO_TRANSLATE[i];
      if (!el.hasAttribute(attr)) {
        if (savedAttrs && attr in savedAttrs) delete savedAttrs[attr];
        continue;
      }
      const current = el.getAttribute(attr);
      if (!current) continue;

      const saved = savedAttrs && attr in savedAttrs ? savedAttrs[attr] : null;
      const isTracked = saved && (current === saved.translated || current === saved.orig);

      if (enabled) {
        const baseVal = isTracked ? saved.orig : current;
        const trimmedVal = baseVal.trim();
        if (
          SLASH_CMD_PREFIXED_RE.test(trimmedVal) ||
          (isInsideTypeaheadMenu(el) && TYPEAHEAD_TOKEN_RE.test(trimmedVal))
        ) {
          if (isTracked) {
            if (saved.orig !== current) {
              el.setAttribute(attr, saved.orig);
            }
            delete savedAttrs[attr];
          }
          continue;
        }
        const next = lookupTranslation(baseVal);
        if (next) {
          if (!savedAttrs) {
            savedAttrs = {};
            origAttrMap.set(el, savedAttrs);
          }
          if (!isTracked) {
            savedAttrs[attr] = { orig: current, translated: next };
          } else if (saved.translated !== next) {
            saved.translated = next;
          }
          if (next !== current) {
            el.setAttribute(attr, next);
          }
        } else if (isTracked) {
          if (saved.orig !== current) {
            el.setAttribute(attr, saved.orig);
          }
          delete savedAttrs[attr];
        } else if (saved) {
          delete savedAttrs[attr];
        }
      } else if (isTracked) {
        if (saved.orig !== current) {
          el.setAttribute(attr, saved.orig);
        }
      } else if (saved) {
        delete savedAttrs[attr];
      }
    }
  }

  function observeRoot(root) {
    if (!root || observedRoots.has(root)) return;
    observedRoots.add(root);
    if (observer) {
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ATTRS_TO_TRANSLATE,
      });
    }
  }

  function walkAndTranslate(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      processTextNode(root);
      return;
    }
    if (root.nodeType === 1) {
      if (isSkippedElement(root)) return;
      processAttributes(root);
      if (root.shadowRoot) {
        observeRoot(root.shadowRoot);
        walkAndTranslate(root.shadowRoot);
      }
    }

    const doc = root.ownerDocument || document;
    const walker = doc.createTreeWalker(
      root,
      5 /* SHOW_ELEMENT | SHOW_TEXT */,
      {
        acceptNode(node) {
          if (node.nodeType === 1 && isSkippedElement(node)) {
            return 2; // NodeFilter.FILTER_REJECT (skips node and subtree)
          }
          return 1; // NodeFilter.FILTER_ACCEPT
        },
      }
    );
    let current = walker.nextNode();
    while (current) {
      if (current.nodeType === 3) {
        processTextNode(current);
      } else if (current.nodeType === 1) {
        processAttributes(current);
        if (current.shadowRoot) {
          observeRoot(current.shadowRoot);
          walkAndTranslate(current.shadowRoot);
        }
      }
      current = walker.nextNode();
    }
  }

  function flushPending() {
    scheduled = false;
    const roots = Array.from(pendingRoots);
    pendingRoots.clear();
    for (const r of roots) {
      if (r && (r.isConnected || r === document || r === document.documentElement)) {
        walkAndTranslate(r);
      }
    }
  }

  function scheduleWalk(node) {
    if (!node) return;
    pendingRoots.add(node);
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(flushPending);
  }

  function start() {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData') {
          scheduleWalk(m.target);
        } else if (m.type === 'attributes') {
          scheduleWalk(m.target);
        } else if (m.type === 'childList') {
          for (let j = 0; j < m.addedNodes.length; j++) {
            scheduleWalk(m.addedNodes[j]);
          }
        }
      }
    });

    if (!ipcListenerAttached) {
      ipcListenerAttached = true;
      try {
        const electron = require('electron');
        if (electron && electron.ipcRenderer && typeof electron.ipcRenderer.on === 'function') {
          electron.ipcRenderer.on('agy-zh:dict-updated', () => {
            reloadDictionary();
          });
        }
      } catch (_err) {
        // Ignore in non-IPC environments
      }
    }

    const target = document.documentElement || document.body;
    if (target) {
      observeRoot(target);
      walkAndTranslate(target);
    }
  }

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, String(enabled));
    } catch (_err) {
      // Ignore storage errors
    }
    const target = document.documentElement || document.body;
    if (target) walkAndTranslate(target);
    return enabled;
  }

  function toggleLanguage() {
    return setEnabled(!enabled);
  }

  function isEnabled() {
    return enabled;
  }

  function getUntranslatedStrings() {
    return Array.from(untranslated).sort();
  }

  function rescanAll() {
    const target = document.documentElement || document.body;
    if (target) walkAndTranslate(target);
    flushUntranslated();
    return untranslated.size;
  }

  function reloadDictionary() {
    const nextDict = loadDictionary();
    exactMap = nextDict.exactMap;
    exactLowerMap = nextDict.exactLowerMap;
    regexRules = nextDict.regexRules;
    untranslated.clear();
    pendingReport.clear();
    const target = document.documentElement || document.body;
    if (target) walkAndTranslate(target);
    return {
      exactCount: exactMap.size,
      regexCount: regexRules.length,
      untranslatedCount: untranslated.size,
    };
  }

  return {
    start,
    setEnabled,
    toggleLanguage,
    isEnabled,
    getUntranslatedStrings,
    rescanAll,
    reloadDictionary,
    flushUntranslated,
  };
}

module.exports = { createTranslator };
