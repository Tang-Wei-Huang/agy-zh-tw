'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { ipcMain, BrowserWindow } = require('electron');

const CHANNEL = 'agy-zh:get-usage';
const CHANNEL_DICT = 'agy-zh:get-dict';
const CHANNEL_DICT_SYNC = 'agy-zh:get-dict-sync';
const CHANNEL_REPORT_UNTRANSLATED = 'agy-zh:report-untranslated';
const CHANNEL_DICT_UPDATED = 'agy-zh:dict-updated';
const CHANNEL_QUICK_QUOTA = 'agy-zh:get-quick-quota';
const CACHE_VERSION = 3;

let usageCacheMap = null;
let usageCacheLoadPromise = null;

function getScratchDir() {
  return path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'agy-zh-tw');
}

function getCustomDictPath() {
  return path.join(os.homedir(), '.gemini', 'antigravity', 'agy-zh-custom.json');
}

function getProjectCustomDictPath() {
  return path.join(getScratchDir(), 'custom-zh-tw.json');
}

function getUntranslatedPath() {
  return path.join(getScratchDir(), 'untranslated.json');
}

function getUsageCachePath() {
  return path.join(getScratchDir(), 'usage-cache.json');
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_err) {
    return null;
  }
}

function applyExactOverrides(mergedExact, lowerLookup, customExact) {
  if (!customExact || typeof customExact !== 'object') return;
  for (const [k, v] of Object.entries(customExact)) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    const prevKey = lowerLookup.get(k.toLowerCase());
    if (prevKey && prevKey !== k) {
      delete mergedExact[prevKey];
    }
    mergedExact[k] = v;
    lowerLookup.set(k.toLowerCase(), k);
  }
}

function buildMergedDict() {
  const basePath = path.join(__dirname, 'zh-tw.json');
  const base = readJsonSafe(basePath) || {};
  const userCustom = readJsonSafe(getCustomDictPath());
  const projectCustom = readJsonSafe(getProjectCustomDictPath());

  const mergedExact = Object.assign({}, base.exact && typeof base.exact === 'object' ? base.exact : {});
  const lowerLookup = new Map();
  for (const k of Object.keys(mergedExact)) {
    lowerLookup.set(k.toLowerCase(), k);
  }

  let mergedRegex = Array.isArray(base.regex) ? base.regex.slice() : [];
  const mergedMenu = Object.assign({}, base.menu && typeof base.menu === 'object' ? base.menu : {});

  for (const custom of [userCustom, projectCustom]) {
    if (!custom) continue;
    applyExactOverrides(mergedExact, lowerLookup, custom.exact);
    if (Array.isArray(custom.regex) && custom.regex.length > 0) {
      mergedRegex = custom.regex.concat(mergedRegex);
    }
    if (custom.menu && typeof custom.menu === 'object') {
      Object.assign(mergedMenu, custom.menu);
    }
  }

  return {
    meta: base.meta || { locale: 'zh-TW' },
    exact: mergedExact,
    regex: mergedRegex,
    menu: mergedMenu,
  };
}

function loadMergedDictJson() {
  return JSON.stringify(buildMergedDict());
}

function saveUntranslatedStrings(newStrings) {
  if (!Array.isArray(newStrings) || newStrings.length === 0) return;
  try {
    const outPath = getUntranslatedPath();
    const existing = readJsonSafe(outPath);
    const mergedDict = buildMergedDict();
    const translatedLower = new Set(Object.keys(mergedDict.exact || {}).map((k) => k.toLowerCase()));

    const set = new Set();
    const sources = [
      existing && Array.isArray(existing.strings) ? existing.strings : [],
      newStrings,
    ];
    for (const list of sources) {
      for (const item of list) {
        if (typeof item !== 'string') continue;
        const s = item.trim();
        if (s.length < 2 || s.length > 220 || !/[A-Za-z]/.test(s)) continue;
        if (translatedLower.has(s.toLowerCase())) continue;
        set.add(s);
      }
    }

    const sorted = Array.from(set).sort().slice(0, 5000);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      JSON.stringify(
        {
          updatedAt: new Date().toISOString(),
          count: sorted.length,
          strings: sorted,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch (_err) {
    // Ignore disk write errors to keep main process safe
  }
}

let watcherStarted = false;
function startCustomDictWatcher() {
  if (watcherStarted) return;
  watcherStarted = true;

  const targets = [
    { dir: getScratchDir(), file: 'custom-zh-tw.json' },
    { dir: path.dirname(getCustomDictPath()), file: path.basename(getCustomDictPath()) },
  ];

  let timer = null;
  const notifyAll = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      try {
        if (!BrowserWindow || typeof BrowserWindow.getAllWindows !== 'function') return;
        for (const win of BrowserWindow.getAllWindows()) {
          if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
            win.webContents.send(CHANNEL_DICT_UPDATED);
          }
        }
      } catch (_err) {
        // Ignore broadcast errors
      }
    }, 400);
  };

  for (const t of targets) {
    try {
      if (!fs.existsSync(t.dir)) continue;
      fs.watch(t.dir, { persistent: false }, (_eventType, filename) => {
        if (!filename || String(filename) === t.file) {
          notifyAll();
        }
      });
    } catch (_err) {
      // Ignore watch errors on unsupported paths
    }
  }
}

function buildHeatmap84(allDailyMap) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const days = [];
  const nonZeroTotals = [];

  for (let offset = 83; offset >= 0; offset--) {
    const d = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - offset);
    const dateKey = toLocalDateKey(d);
    const hit = allDailyMap.get(dateKey);
    const totalTokens = hit ? hit.totalTokens : 0;
    const calls = hit ? hit.calls : 0;
    if (totalTokens > 0) {
      nonZeroTotals.push(totalTokens);
    }
    days.push({
      date: dateKey,
      totalTokens,
      calls,
      level: 0,
    });
  }

  if (nonZeroTotals.length > 0) {
    const sorted = nonZeroTotals.slice().sort((a, b) => a - b);
    const maxVal = sorted[sorted.length - 1];
    const q1 = sorted[Math.floor((sorted.length - 1) * 0.25)];
    const q2 = sorted[Math.floor((sorted.length - 1) * 0.5)];
    const q3 = sorted[Math.floor((sorted.length - 1) * 0.75)];

    for (let i = 0; i < days.length; i++) {
      const val = days[i].totalTokens;
      if (val <= 0) {
        days[i].level = 0;
      } else if (sorted.length < 4 || q1 === q3) {
        days[i].level = Math.min(4, Math.max(1, Math.ceil((val / maxVal) * 4)));
      } else if (val <= q1) {
        days[i].level = 1;
      } else if (val <= q2) {
        days[i].level = 2;
      } else if (val <= q3) {
        days[i].level = 3;
      } else {
        days[i].level = 4;
      }
    }
  }

  return days;
}

function toLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCutoffMs(range) {
  const now = new Date();
  if (range === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return start.getTime();
  }
  if (range === '7d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    return start.getTime();
  }
  if (range === '30d') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
    return start.getTime();
  }
  return 0;
}

function extractUserTitle(content) {
  if (!content || typeof content !== 'string') return '';
  const match = content.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i);
  const body = match ? match[1] : content;
  const cleaned = body.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.length > 64 ? cleaned.slice(0, 64) + '…' : cleaned;
}

async function ensureUsageCacheLoaded() {
  if (usageCacheMap) return usageCacheMap;
  if (usageCacheLoadPromise) return usageCacheLoadPromise;

  usageCacheLoadPromise = (async () => {
    const map = new Map();
    try {
      const raw = await fs.promises.readFile(getUsageCachePath(), 'utf8');
      if (raw && raw.trim()) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v === CACHE_VERSION && parsed.conversations && typeof parsed.conversations === 'object') {
          for (const [id, entry] of Object.entries(parsed.conversations)) {
            if (entry && typeof entry === 'object' && entry.days && typeof entry.days === 'object') {
              map.set(id, entry);
            }
          }
        }
      }
    } catch (_err) {
      // Cache missing or unreadable; rebuild incrementally
    }
    usageCacheMap = map;
    return map;
  })();

  return usageCacheLoadPromise;
}

async function saveUsageCache(map) {
  try {
    const outPath = getUsageCachePath();
    const conversations = {};
    for (const [id, entry] of map.entries()) {
      conversations[id] = entry;
    }
    await fs.promises.mkdir(path.dirname(outPath), { recursive: true });
    await fs.promises.writeFile(
      outPath,
      JSON.stringify({ v: CACHE_VERSION, updatedAt: new Date().toISOString(), conversations }),
      'utf8'
    );
  } catch (_err) {
    // Ignore cache write errors
  }
}

async function collectChildConversationIds(brainDir, dirNames) {
  const childIds = new Set();

  await Promise.all(
    dirNames.map(async (dirName) => {
      const sysGen = path.join(brainDir, dirName, '.system_generated');
      try {
        const subFiles = await fs.promises.readdir(path.join(sysGen, 'subagents'));
        for (const f of subFiles) {
          if (f.endsWith('.json')) {
            childIds.add(f.slice(0, -5));
          }
        }
      } catch (_err) {
        // No subagents folder
      }

      try {
        const raw = await fs.promises.readFile(path.join(sysGen, 'swarm', 'members.json'), 'utf8');
        const parsed = JSON.parse(raw);
        const members = parsed && parsed.members && typeof parsed.members === 'object' ? parsed.members : null;
        if (members) {
          for (const m of Object.values(members)) {
            if (m && m.role !== 'coordinator' && typeof m.conversation_id === 'string' && m.conversation_id) {
              childIds.add(m.conversation_id);
            }
          }
        }
      } catch (_err) {
        // No swarm members.json
      }
    })
  );

  return childIds;
}

function isSwarmPromptText(content) {
  if (!content || typeof content !== 'string') return false;
  const trimmed = content.trim();
  if (trimmed.includes('<swarm_worker>') || trimmed.includes('<swarm_brief>')) return true;
  if (!trimmed.includes('<USER_REQUEST>')) {
    if (/^(You are this swarm's|@(?:patcher|verifier|docs|monitor|coordinator)\b)/i.test(trimmed)) {
      return true;
    }
  }
  return false;
}

async function parseConversationFile(convId, transcriptPath, stat) {
  let raw = '';
  try {
    raw = await fs.promises.readFile(transcriptPath, 'utf8');
  } catch (_err) {
    raw = '';
  }

  const lines = raw ? raw.split(/\r?\n/) : [];
  let convTitle = '';
  let lastActiveMs = 0;
  let lastActiveIso = '';
  let hasExplicitUserInput = false;
  let isSwarmLikeContent = false;
  let sawFirstUserInput = false;
  let latestContextTokens = 0;
  const recentCutoffMs = Date.now() - 48 * 3600 * 1000;
  const recentCalls = [];
  const days = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;

    let rec;
    try {
      rec = JSON.parse(line);
    } catch (_err) {
      continue;
    }

    if (rec.type === 'USER_INPUT') {
      const contentStr = typeof rec.content === 'string' ? rec.content : '';
      if (!sawFirstUserInput) {
        sawFirstUserInput = true;
        if (isSwarmPromptText(contentStr)) {
          isSwarmLikeContent = true;
        }
      }
      if (rec.source === 'USER_EXPLICIT' && (contentStr.includes('<USER_REQUEST>') || !isSwarmPromptText(contentStr))) {
        hasExplicitUserInput = true;
      }
      if (!convTitle && contentStr) {
        convTitle = extractUserTitle(contentStr);
      }
    }

    const tsMs = rec.created_at ? Date.parse(rec.created_at) : NaN;
    if (!Number.isNaN(tsMs) && tsMs >= lastActiveMs) {
      lastActiveMs = tsMs;
      lastActiveIso = rec.created_at;
    }

    const dateKey = !Number.isNaN(tsMs) ? toLocalDateKey(new Date(tsMs)) : 'unknown';
    let dayBucket = days[dateKey];
    if (!dayBucket) {
      dayBucket = {
        turns: 0,
        calls: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        toolCalls: 0,
        models: {},
        tools: {},
      };
      days[dateKey] = dayBucket;
    }

    if (rec.type === 'USER_INPUT') {
      dayBucket.turns += 1;
    }

    const inTok = Number(rec.input_tokens) || 0;
    const cacheTok = Number(rec.cache_read_tokens) || 0;
    const outTok = Number(rec.output_tokens) || 0;
    const hasModelTokens = Boolean(rec.model) || inTok > 0 || cacheTok > 0 || outTok > 0;

    if (hasModelTokens) {
      const modelName = rec.model || 'unknown';
      const rowTotal = inTok + cacheTok + outTok;
      latestContextTokens = inTok + cacheTok;
      if (!Number.isNaN(tsMs) && tsMs >= recentCutoffMs) {
        recentCalls.push({ ts: tsMs, totalTokens: rowTotal, inputTokens: inTok });
      }
      dayBucket.calls += 1;
      dayBucket.inputTokens += inTok;
      dayBucket.cacheReadTokens += cacheTok;
      dayBucket.outputTokens += outTok;

      let mBucket = dayBucket.models[modelName];
      if (!mBucket) {
        mBucket = { calls: 0, inputTokens: 0, cacheReadTokens: 0, outputTokens: 0 };
        dayBucket.models[modelName] = mBucket;
      }
      mBucket.calls += 1;
      mBucket.inputTokens += inTok;
      mBucket.cacheReadTokens += cacheTok;
      mBucket.outputTokens += outTok;
    }

    if (Array.isArray(rec.tool_calls) && rec.tool_calls.length > 0) {
      dayBucket.toolCalls += rec.tool_calls.length;
      for (const tc of rec.tool_calls) {
        const toolName = tc && tc.name ? String(tc.name) : 'unknown';
        dayBucket.tools[toolName] = (dayBucket.tools[toolName] || 0) + 1;
      }
    }
  }

  return {
    id: convId,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    title: convTitle || convId.slice(0, 8),
    hasExplicitUserInput,
    isSwarmLikeContent,
    lastActiveIso,
    lastActiveMs,
    latestContextTokens,
    recentCalls,
    days,
  };
}

async function loadAllConversationEntries() {
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
  let entries = [];
  try {
    entries = await fs.promises.readdir(brainDir, { withFileTypes: true });
  } catch (_err) {
    return {
      brainDir,
      dirNames: [],
      childIds: new Set(),
      loadedEntries: [],
      cacheHits: 0,
      parsedCount: 0,
    };
  }

  const dirNames = entries.filter((d) => d.isDirectory()).map((d) => d.name);
  const [cacheMap, childIds] = await Promise.all([
    ensureUsageCacheLoaded(),
    collectChildConversationIds(brainDir, dirNames),
  ]);

  let cacheHits = 0;
  let parsedCount = 0;
  let cacheDirty = false;
  const activeDirSet = new Set(dirNames);

  for (const cachedId of Array.from(cacheMap.keys())) {
    if (!activeDirSet.has(cachedId)) {
      cacheMap.delete(cachedId);
      cacheDirty = true;
    }
  }

  const loadedEntries = await Promise.all(
    dirNames.map(async (convId) => {
      const transcriptPath = path.join(brainDir, convId, '.system_generated', 'logs', 'transcript.jsonl');
      let stat;
      try {
        stat = await fs.promises.stat(transcriptPath);
      } catch (_err) {
        return null;
      }

      const cached = cacheMap.get(convId);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        cacheHits += 1;
        return cached;
      }

      const fresh = await parseConversationFile(convId, transcriptPath, stat);
      cacheMap.set(convId, fresh);
      cacheDirty = true;
      parsedCount += 1;
      return fresh;
    })
  );

  if (cacheDirty) {
    void saveUsageCache(cacheMap);
  }

  return { brainDir, dirNames, childIds, loadedEntries, cacheHits, parsedCount };
}

async function collectQuickQuota() {
  const now = Date.now();
  const fiveHoursAgo = now - 5 * 3600 * 1000;
  const todayKey = toLocalDateKey(new Date(now));
  const cutoff7dKey = toLocalDateKey(new Date(getCutoffMs('7d')));

  const { loadedEntries } = await loadAllConversationEntries();

  let last5hTokens = 0;
  let last5hCalls = 0;
  let todayTokens = 0;
  let todayCalls = 0;
  let last7dTokens = 0;
  let last7dCalls = 0;
  let latestActiveMs = 0;
  let latestContextTokens = 0;

  for (const entry of loadedEntries) {
    if (!entry) continue;

    if ((entry.lastActiveMs || 0) >= latestActiveMs && (entry.latestContextTokens || 0) > 0) {
      latestActiveMs = entry.lastActiveMs || 0;
      latestContextTokens = entry.latestContextTokens || 0;
    }

    if (Array.isArray(entry.recentCalls)) {
      for (const rc of entry.recentCalls) {
        if (rc && rc.ts >= fiveHoursAgo) {
          last5hTokens += rc.totalTokens || 0;
          last5hCalls += 1;
        }
      }
    }

    if (entry.days && typeof entry.days === 'object') {
      const todayBucket = entry.days[todayKey];
      if (todayBucket) {
        todayTokens +=
          (todayBucket.inputTokens || 0) +
          (todayBucket.cacheReadTokens || 0) +
          (todayBucket.outputTokens || 0);
        todayCalls += todayBucket.calls || 0;
      }

      for (const [dateKey, dayBucket] of Object.entries(entry.days)) {
        if (dateKey !== 'unknown' && dateKey >= cutoff7dKey) {
          last7dTokens +=
            (dayBucket.inputTokens || 0) +
            (dayBucket.cacheReadTokens || 0) +
            (dayBucket.outputTokens || 0);
          last7dCalls += dayBucket.calls || 0;
        }
      }
    }
  }

  return {
    updatedAt: new Date(now).toISOString(),
    last5hTokens,
    last5hCalls,
    todayTokens,
    todayCalls,
    last7dTokens,
    last7dCalls,
    latestContextTokens,
  };
}

async function collectUsage(range = 'all') {
  const t0 = Date.now();
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
  const cutoffMs = getCutoffMs(range);
  const cutoffDateKey = cutoffMs > 0 ? toLocalDateKey(new Date(cutoffMs)) : null;

  const summary = {
    conversations: 0,
    activeConversations: 0,
    mainConversations: 0,
    activeMainConversations: 0,
    excludedChildConversations: 0,
    userMessages: 0,
    modelCalls: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    cacheHitRate: 0,
    toolCalls: 0,
  };

  const dailyMap = new Map();
  const allDailyMap = new Map();
  const modelMap = new Map();
  const toolMap = new Map();
  const conversationsList = [];
  const customDictPath = getProjectCustomDictPath();
  const untranslatedPath = getUntranslatedPath();

  const {
    dirNames,
    childIds,
    loadedEntries,
    cacheHits,
    parsedCount,
  } = await loadAllConversationEntries();

  if (dirNames.length === 0 && loadedEntries.length === 0) {
    return {
      generatedAt: new Date().toISOString(),
      range,
      brainDir,
      customDictPath,
      untranslatedPath,
      cacheStats: { total: 0, cacheHits: 0, parsed: 0, elapsedMs: Date.now() - t0 },
      summary,
      daily: [],
      heatmap: buildHeatmap84(allDailyMap),
      byModel: [],
      topTools: [],
      recentConversations: [],
    };
  }

  for (const entry of loadedEntries) {
    if (!entry) continue;
    summary.conversations += 1;

    const totalAllTurns = Object.values(entry.days).reduce((acc, d) => acc + (d.turns || 0), 0);
    const isMain =
      !childIds.has(entry.id) &&
      !entry.isSwarmLikeContent &&
      (entry.hasExplicitUserInput || (childIds.size === 0 && totalAllTurns > 0));

    if (isMain) {
      summary.mainConversations += 1;
    } else {
      summary.excludedChildConversations += 1;
    }

    let convTurns = 0;
    let convInput = 0;
    let convCache = 0;
    let convOutput = 0;
    let convHasActivityInRange = false;
    const convModels = new Set();

    for (const [dateKey, dayBucket] of Object.entries(entry.days)) {
      const dayTotal =
        (dayBucket.inputTokens || 0) +
        (dayBucket.cacheReadTokens || 0) +
        (dayBucket.outputTokens || 0);

      if (dateKey !== 'unknown' && (dayBucket.calls > 0 || dayBucket.toolCalls > 0 || dayTotal > 0)) {
        let allDay = allDailyMap.get(dateKey);
        if (!allDay) {
          allDay = { totalTokens: 0, calls: 0 };
          allDailyMap.set(dateKey, allDay);
        }
        allDay.totalTokens += dayTotal;
        allDay.calls += dayBucket.calls || 0;
      }

      if (cutoffDateKey) {
        if (dateKey === 'unknown' || dateKey < cutoffDateKey) {
          continue;
        }
      }

      convHasActivityInRange = true;
      convTurns += dayBucket.turns || 0;
      convInput += dayBucket.inputTokens || 0;
      convCache += dayBucket.cacheReadTokens || 0;
      convOutput += dayBucket.outputTokens || 0;

      summary.userMessages += dayBucket.turns || 0;
      summary.modelCalls += dayBucket.calls || 0;
      summary.inputTokens += dayBucket.inputTokens || 0;
      summary.cacheReadTokens += dayBucket.cacheReadTokens || 0;
      summary.outputTokens += dayBucket.outputTokens || 0;
      summary.totalTokens += dayTotal;
      summary.toolCalls += dayBucket.toolCalls || 0;

      if (dateKey !== 'unknown') {
        let dayEntry = dailyMap.get(dateKey);
        if (!dayEntry) {
          dayEntry = {
            date: dateKey,
            inputTokens: 0,
            cacheReadTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            calls: 0,
            toolCalls: 0,
          };
          dailyMap.set(dateKey, dayEntry);
        }
        dayEntry.inputTokens += dayBucket.inputTokens || 0;
        dayEntry.cacheReadTokens += dayBucket.cacheReadTokens || 0;
        dayEntry.outputTokens += dayBucket.outputTokens || 0;
        dayEntry.totalTokens += dayTotal;
        dayEntry.calls += dayBucket.calls || 0;
        dayEntry.toolCalls += dayBucket.toolCalls || 0;
      }

      if (dayBucket.models && typeof dayBucket.models === 'object') {
        for (const [modelName, mBucket] of Object.entries(dayBucket.models)) {
          convModels.add(modelName);
          const mTotal =
            (mBucket.inputTokens || 0) +
            (mBucket.cacheReadTokens || 0) +
            (mBucket.outputTokens || 0);
          let mEntry = modelMap.get(modelName);
          if (!mEntry) {
            mEntry = {
              model: modelName,
              calls: 0,
              inputTokens: 0,
              cacheReadTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
            };
            modelMap.set(modelName, mEntry);
          }
          mEntry.calls += mBucket.calls || 0;
          mEntry.inputTokens += mBucket.inputTokens || 0;
          mEntry.cacheReadTokens += mBucket.cacheReadTokens || 0;
          mEntry.outputTokens += mBucket.outputTokens || 0;
          mEntry.totalTokens += mTotal;
        }
      }

      if (dayBucket.tools && typeof dayBucket.tools === 'object') {
        for (const [toolName, count] of Object.entries(dayBucket.tools)) {
          toolMap.set(toolName, (toolMap.get(toolName) || 0) + (count || 0));
        }
      }
    }

    if (convHasActivityInRange) {
      summary.activeConversations += 1;
      if (isMain) {
        summary.activeMainConversations += 1;
        conversationsList.push({
          id: entry.id,
          title: entry.title,
          lastActive: entry.lastActiveIso,
          lastActiveMs: entry.lastActiveMs || 0,
          turns: convTurns,
          inputTokens: convInput,
          cacheReadTokens: convCache,
          outputTokens: convOutput,
          totalTokens: convInput + convCache + convOutput,
          models: Array.from(convModels),
        });
      }
    }
  }

  const cacheDenom = summary.inputTokens + summary.cacheReadTokens;
  summary.cacheHitRate = cacheDenom > 0
    ? Math.round((summary.cacheReadTokens / cacheDenom) * 1000) / 10
    : 0;

  const daily = Array.from(dailyMap.values())
    .filter((d) => d.date !== 'unknown')
    .sort((a, b) => a.date.localeCompare(b.date));

  const byModel = Array.from(modelMap.values())
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const topTools = Array.from(toolMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const recentConversations = conversationsList
    .sort((a, b) => b.lastActiveMs - a.lastActiveMs)
    .slice(0, 25)
    .map(({ lastActiveMs, ...rest }) => rest);

  return {
    generatedAt: new Date().toISOString(),
    range,
    brainDir,
    customDictPath,
    untranslatedPath,
    cacheStats: {
      total: summary.conversations,
      cacheHits,
      parsed: parsedCount,
      elapsedMs: Date.now() - t0,
    },
    summary,
    daily,
    heatmap: buildHeatmap84(allDailyMap),
    byModel,
    topTools,
    recentConversations,
  };
}

function registerUsageIpc() {
  if (global.__agyZhUsageIpcRegistered) return;
  global.__agyZhUsageIpcRegistered = true;

  if (!ipcMain || typeof ipcMain.handle !== 'function') return;
  ipcMain.handle(CHANNEL, async (_event, payload) => {
    const range = payload && typeof payload.range === 'string' ? payload.range : 'all';
    return collectUsage(range);
  });

  ipcMain.handle(CHANNEL_QUICK_QUOTA, async () => {
    return collectQuickQuota();
  });

  ipcMain.handle(CHANNEL_DICT, async () => {
    return loadMergedDictJson();
  });

  if (typeof ipcMain.on === 'function') {
    ipcMain.on(CHANNEL_DICT_SYNC, (event) => {
      try {
        event.returnValue = loadMergedDictJson();
      } catch (_err) {
        event.returnValue = '{}';
      }
    });

    ipcMain.on(CHANNEL_REPORT_UNTRANSLATED, (_event, list) => {
      saveUntranslatedStrings(list);
    });
  }

  startCustomDictWatcher();
}

registerUsageIpc();

module.exports = {
  registerUsageIpc,
  collectUsage,
  collectQuickQuota,
  loadMergedDictJson,
  getCustomDictPath,
  getProjectCustomDictPath,
  getUntranslatedPath,
  getUsageCachePath,
  saveUntranslatedStrings,
};
