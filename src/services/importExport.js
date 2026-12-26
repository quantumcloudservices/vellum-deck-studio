import * as XLSX from 'xlsx';
import {
  downloadTextFile,
  formatDecklistText,
  normalizeScryfallCard,
} from './scryfall.js';

const CONDITION_MAP = {
  nm: 'NM',
  'near mint': 'NM',
  nearmint: 'NM',
  mint: 'NM',
  m: 'NM',
  lp: 'LP',
  'lightly played': 'LP',
  lightlyplayed: 'LP',
  sp: 'LP',
  ex: 'LP',
  excellent: 'LP',
  'good+': 'LP',
  mp: 'MP',
  'moderately played': 'MP',
  moderatelyplayed: 'MP',
  gd: 'MP',
  good: 'MP',
  hp: 'HP',
  'heavily played': 'HP',
  heavilyplayed: 'HP',
  dmg: 'HP',
  damaged: 'HP',
  poor: 'HP',
  d: 'HP',
};

const HEADER_ALIASES = {
  name: ['name', 'card', 'card name', 'cardname', 'title', 'product name'],
  qty: ['qty', 'quantity', 'count', 'amount', 'copies', 'total qty', 'num'],
  set: ['set', 'set code', 'setcode', 'edition', 'edition code', 'exp', 'expansion', 'expansion code'],
  collectorNumber: [
    'collector number',
    'collectornumber',
    'collector #',
    'collector no',
    'card number',
    'card #',
    'no.',
    'number',
    '#',
    'cn',
    'coll num',
  ],
  foil: ['foil', 'finish', 'is foil', 'isfoil', 'printing', 'treatment', 'foil/non-foil'],
  condition: ['condition', 'cond', 'grade', 'card condition'],
  binder: ['binder', 'binder name', 'folder', 'location', 'box', 'storage'],
  board: ['board', 'section', 'category', 'zone', 'slot'],
  proxy: ['proxy', 'is proxy'],
};

const SAMPLE_COLLECTION_TEXT = `Name,Qty,Set,Collector Number,Finish,Condition,Binder
Sol Ring,2,CMM,410,Non-Foil,NM,Staples
Rhystic Study,1,WOT,25,Foil,NM,Staples
Cyclonic Rift,1,CMM,84,Non-Foil,LP,Staples
Smothering Tithe,1,CMM,57,Foil,NM,Trade
Lightning Bolt,4,2X2,117,Non-Foil,NM,Modern`;

const SAMPLE_DECK_TEXT = `Commander
1 Atraxa, Grand Unifier

Deck
1 Sol Ring (CMM) 410
1 Arcane Signet (CMM) 365
1 Rhystic Study (WOT) 25 *F*
1 Smothering Tithe (CMM) 57
1 Cyclonic Rift (CMM) 84
1 Teferi's Protection (2X2) 32
1 Boseiju, Who Endures (NEO) 266
1 Otawara, Soaring City (NEO) 271
1 Watery Grave (RVR) 291
1 Command Tower (CMM) 420`;

export function getSampleText(target = 'collection') {
  return target === 'deck' ? SAMPLE_DECK_TEXT : SAMPLE_COLLECTION_TEXT;
}

export function normalizeCondition(value, fallback = 'NM') {
  if (value === undefined || value === null) return fallback;
  const key = String(value).trim().toLowerCase();
  if (!key) return fallback;
  return CONDITION_MAP[key] || fallback;
}

export function normalizeFinish(value) {
  if (typeof value === 'boolean') return value ? 'foil' : 'nonfoil';
  if (typeof value === 'number') return value > 0 ? 'foil' : 'nonfoil';
  const key = String(value ?? '').trim().toLowerCase();
  if (!key) return 'nonfoil';
  if (key === '*e*' || key === 'e' || key.includes('etched')) return 'etched';
  if (
    key === 'true' ||
    key === '1' ||
    key === 'yes' ||
    key === 'y' ||
    key === 'f' ||
    key === '*f*' ||
    (key.includes('foil') && !key.includes('non') && !key.includes('not'))
  ) {
    return 'foil';
  }
  return 'nonfoil';
}

export function normalizeFoil(value) {
  return normalizeFinish(value) !== 'nonfoil';
}

export function normalizeBoard(value) {
  const key = String(value ?? '').trim().toLowerCase();
  if (key.includes('command') || key === 'cmdr' || key === 'general') return 'commander';
  if (key.includes('side') || key === 'sb') return 'sideboard';
  return 'main';
}

function normalizeHeaderKey(h) {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function buildColumnMap(headers) {
  const map = {};
  const normalized = headers.map((h) => ({ raw: h, key: normalizeHeaderKey(h) }));
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const exact = normalized.find((h) => aliases.includes(h.key));
    if (exact) {
      map[field] = exact.raw;
    }
  }
  return map;
}

function mergeNormalizedEntries(entries, target = 'collection') {
  const merged = [];
  const index = new Map();

  for (const e of entries) {
    if (!e.name) continue;
    const finish = e.finish || (e.foil ? 'foil' : 'nonfoil');
    const key =
      target === 'deck'
        ? `${e.name.toLowerCase()}|${e.board}|${(e.set || '').toLowerCase()}|${(e.collectorNumber || '').toLowerCase()}|${finish}`
        : `${e.name.toLowerCase()}|${finish}|${e.condition}|${(e.binder || '').toLowerCase()}|${(e.set || '').toLowerCase()}|${(e.collectorNumber || '').toLowerCase()}`;
    if (index.has(key)) {
      merged[index.get(key)].qty += e.qty;
    } else {
      index.set(key, merged.length);
      merged.push({ ...e, finish, foil: finish !== 'nonfoil' });
    }
  }

  return merged;
}

export function parsePlainTextLines(rawText = '', defaults = {}) {
  const {
    target = 'collection',
    defaultBinder = 'Staples',
    defaultCondition = 'NM',
  } = defaults;

  const lines = String(rawText).split(/\r?\n/);
  const parsed = [];
  const warnings = [];
  let currentBoard = 'main';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    const low = line.toLowerCase();

    if (low === 'commander' || low === 'commander:') {
      currentBoard = 'commander';
      continue;
    }
    if (low === 'sideboard' || low === 'sideboard:' || low === 'sb:') {
      currentBoard = 'sideboard';
      continue;
    }
    if (
      low === 'deck' ||
      low === 'deck:' ||
      low === 'main' ||
      low === 'main:' ||
      low === 'mainboard' ||
      low === 'mainboard:'
    ) {
      currentBoard = 'main';
      continue;
    }
    if (low === 'maybeboard' || low === 'maybeboard:' || low === 'considering' || low === 'considering:') {
      currentBoard = 'skip';
      continue;
    }
    if (currentBoard === 'skip') continue;

    // Strip inline Moxfield/Archidekt category tags like "[Removal]" or "#Ramp"
    let working = line.replace(/\s+#[A-Za-z][A-Za-z0-9_ -]*$/g, '').trim();

    // Check trailing foil / etched markers: *F*, *E*, [Foil], (Foil), [Etched], (Etched)
    let finish = 'nonfoil';
    const finishMatch = working.match(/\s+(\*f\*|\*e\*|\[foil\]|\(foil\)|\[etched\]|\(etched\))$/i);
    if (finishMatch) {
      finish = /etched|\*e\*/i.test(finishMatch[1]) ? 'etched' : 'foil';
      working = working.slice(0, finishMatch.index).trim();
    }
    const isFoil = finish !== 'nonfoil';

    // Support formats:
    //   "4 Lightning Bolt"
    //   "1x Sol Ring (CMM) 410 *F*"
    //   "1 Approach of the Second Sun (PLST) AKH-4"
    //   "2 Brainstorm [MH2] #57"
    //   "1 Rhystic Study (WOT) 25 *E*"
    //   "Lightning Bolt" (single line card name fallback)
    const m = working.match(
      /^(\d+)x?\s+(.+?)(?:\s+[\[(]([A-Za-z0-9]+)[\])](?:\s+#?([A-Za-z0-9★†-]+))?)?$/
    );

    if (m) {
      const qty = Math.max(1, parseInt(m[1], 10) || 1);
      const name = m[2].trim();
      const set = (m[3] || '').toUpperCase();
      const collectorNumber = (m[4] || '').trim();
      if (!name) continue;
      parsed.push({
        name,
        qty,
        set,
        collectorNumber,
        foil: isFoil,
        finish,
        condition: defaultCondition,
        binder: defaultBinder,
        board: target === 'deck' ? currentBoard : 'main',
        proxy: false,
      });
    } else if (/^[A-Za-z0-9'",\-:/.! ]{2,}$/.test(working) && !working.includes(',')) {
      parsed.push({
        name: working,
        qty: 1,
        set: '',
        collectorNumber: '',
        foil: isFoil,
        finish,
        condition: defaultCondition,
        binder: defaultBinder,
        board: target === 'deck' ? currentBoard : 'main',
        proxy: false,
      });
    } else {
      warnings.push(`Skipped line ${i + 1}: "${line.slice(0, 42)}"`);
    }
  }

  return {
    entries: mergeNormalizedEntries(parsed, target),
    warnings,
    formatDetected: 'TXT',
  };
}

export function parseRowObjects(rows = [], defaults = {}, formatDetected = 'CSV') {
  const {
    target = 'collection',
    defaultBinder = 'Staples',
    defaultCondition = 'NM',
    useFileBinder = true,
  } = defaults;

  if (!Array.isArray(rows) || rows.length === 0) {
    return { entries: [], warnings: ['No data rows found in file.'], formatDetected };
  }

  const headers = Object.keys(rows[0] || {});
  const colMap = buildColumnMap(headers);
  const warnings = [];

  if (!colMap.name) {
    return {
      entries: [],
      warnings: [
        `Could not find a card name column (found: ${headers.slice(0, 6).join(', ') || 'none'}).`,
      ],
      formatDetected,
    };
  }

  const parsed = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = String(row[colMap.name] ?? '').trim();
    if (!name) continue;

    const rawQty = colMap.qty ? parseInt(String(row[colMap.qty]).replace(/[^0-9-]/g, ''), 10) : 1;
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;
    const set = colMap.set ? String(row[colMap.set] ?? '').trim().toUpperCase() : '';
    const collectorNumber = colMap.collectorNumber
      ? String(row[colMap.collectorNumber] ?? '').trim()
      : '';
    const finish = colMap.foil ? normalizeFinish(row[colMap.foil]) : 'nonfoil';
    const foil = finish !== 'nonfoil';
    const condition = colMap.condition
      ? normalizeCondition(row[colMap.condition], defaultCondition)
      : defaultCondition;
    const rawBinder = colMap.binder ? String(row[colMap.binder] ?? '').trim() : '';
    const binder = useFileBinder && rawBinder ? rawBinder : defaultBinder;
    const board = colMap.board ? normalizeBoard(row[colMap.board]) : 'main';
    const proxy = colMap.proxy ? normalizeFoil(row[colMap.proxy]) : false;

    parsed.push({
      name,
      qty,
      set,
      collectorNumber,
      foil,
      finish,
      condition,
      binder,
      board: target === 'deck' ? board : 'main',
      proxy,
    });
  }

  if (parsed.length === 0) {
    warnings.push('No valid card rows were detected.');
  }

  return {
    entries: mergeNormalizedEntries(parsed, target),
    warnings,
    formatDetected,
  };
}

function looksLikeDelimitedTable(rawText = '') {
  const firstNonEmpty = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('//') && !l.startsWith('#'));
  if (!firstNonEmpty) return false;
  if (!firstNonEmpty.includes(',') && !firstNonEmpty.includes('\t')) return false;
  const low = firstNonEmpty.toLowerCase();
  return (
    /(^|[,\t"\s])(name|card|card name|title|product name)([,\t"\s]|$)/.test(low) ||
    /(^|[,\t"\s])(qty|quantity|count|amount)([,\t"\s]|$)/.test(low)
  );
}

export function detectAndParseText(rawText = '', defaults = {}) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) {
    return { entries: [], warnings: [], formatDetected: 'TXT' };
  }

  if (looksLikeDelimitedTable(trimmed)) {
    const wb = XLSX.read(trimmed, { type: 'string' });
    const firstSheet = wb.SheetNames[0];
    const sheet = firstSheet ? wb.Sheets[firstSheet] : null;
    const rows = sheet ? XLSX.utils.sheet_to_json(sheet, { defval: '' }) : [];
    const ext = trimmed.includes('\t') && !trimmed.includes(',') ? 'TSV' : 'CSV';
    return parseRowObjects(rows, defaults, ext);
  }

  return parsePlainTextLines(trimmed, defaults);
}

export async function parseImportFile(file, defaults = {}) {
  if (!file) {
    return { entries: [], warnings: ['No file selected.'], formatDetected: 'TXT', filename: '' };
  }
  const filename = file.name || 'import';
  const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_BYTES) {
    return {
      entries: [],
      warnings: ['File exceeds 10 MB limit. Split large exports before importing.'],
      formatDetected: 'ERR',
      filename,
    };
  }
  const ext = filename.split('.').pop()?.toLowerCase() || '';

  if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) {
      return {
        entries: [],
        warnings: ['Spreadsheet contains no sheets.'],
        formatDetected: ext.toUpperCase(),
        filename,
      };
    }
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
    const result = parseRowObjects(rows, defaults, ext.toUpperCase());
    return { ...result, filename };
  }

  const text = await file.text();
  if (ext === 'csv' || ext === 'tsv') {
    const wb = XLSX.read(text, { type: 'string' });
    const firstSheet = wb.SheetNames[0];
    const rows = firstSheet ? XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' }) : [];
    const result = parseRowObjects(rows, defaults, ext.toUpperCase());
    return { ...result, filename };
  }

  const result = detectAndParseText(text, defaults);
  return { ...result, filename };
}

/**
 * Hydrate imported entries against Scryfall /cards/collection (75-card batches).
 * Prefers exact { set, collector_number } matches when present, then falls back to { name }.
 */
export async function hydrateImportedEntries(entries, existingCache = {}) {
  const cache = { ...existingCache };
  const exactPrintMap = new Map(); // entry index -> normalized print card
  const exactToFetch = [];
  const exactSeen = new Set();

  entries.forEach((entry, idx) => {
    if (entry.set && entry.collectorNumber) {
      const key = `${entry.set.toLowerCase()}|${entry.collectorNumber.toLowerCase()}`;
      if (!exactSeen.has(key)) {
        exactSeen.add(key);
        exactToFetch.push({
          set: entry.set.toLowerCase(),
          collector_number: String(entry.collectorNumber),
          _key: key,
        });
      }
    }
    // Silence unused idx warning
    void idx;
  });

  const resolvedByPrintKey = new Map();
  for (let i = 0; i < exactToFetch.length; i += 70) {
    const chunk = exactToFetch.slice(i, i + 70);
    try {
      const res = await fetch('https://api.scryfall.com/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifiers: chunk.map(({ set, collector_number }) => ({ set, collector_number })),
        }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      for (const card of json.data || []) {
        const normalized = normalizeScryfallCard(card);
        const key = `${(card.set || '').toLowerCase()}|${String(card.collector_number || '').toLowerCase()}`;
        resolvedByPrintKey.set(key, normalized);
        cache[card.name] = normalized;
        if (card.name.includes(' // ')) {
          cache[card.name.split(' // ')[0]] = { ...normalized, name: card.name.split(' // ')[0] };
        }
      }
    } catch {
      // Offline or blocked; gracefully fall through
    }
  }

  const missingNames = [];
  const missingSeen = new Set();
  entries.forEach((entry, idx) => {
    const printKey =
      entry.set && entry.collectorNumber
        ? `${entry.set.toLowerCase()}|${entry.collectorNumber.toLowerCase()}`
        : '';
    if (printKey && resolvedByPrintKey.has(printKey)) {
      exactPrintMap.set(idx, resolvedByPrintKey.get(printKey));
    } else if (!cache[entry.name]?.imageNormal && !missingSeen.has(entry.name)) {
      missingSeen.add(entry.name);
      missingNames.push(entry.name);
    }
  });

  for (let i = 0; i < missingNames.length; i += 70) {
    const chunk = missingNames.slice(i, i + 70);
    try {
      const res = await fetch('https://api.scryfall.com/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifiers: chunk.map((name) => ({ name })),
        }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      for (const card of json.data || []) {
        const normalized = normalizeScryfallCard(card);
        cache[card.name] = normalized;
        if (card.name.includes(' // ')) {
          cache[card.name.split(' // ')[0]] = { ...normalized, name: card.name.split(' // ')[0] };
        }
      }
    } catch {
      // Offline or blocked
    }
  }

  // Return entries with canonical Scryfall names + match status when resolved
  const resolvedEntries = entries.map((entry, idx) => {
    const exact = exactPrintMap.get(idx);
    if (exact) {
      return {
        ...entry,
        name: exact.name,
        set: exact.set,
        collectorNumber: exact.collectorNumber,
        _card: exact,
        _status: 'exact', // 'exact' | 'matched' | 'fuzzy' | 'unmatched'
      };
    }
    const cached = cache[entry.name];
    if (cached?.imageNormal) {
      return {
        ...entry,
        name: cached.name || entry.name,
        _card: cached,
        _status: 'matched',
      };
    }
    // Check case-insensitive cache match
    const low = entry.name.toLowerCase();
    const ciKey = Object.keys(cache).find((k) => k.toLowerCase() === low && cache[k]?.imageNormal);
    if (ciKey) {
      return {
        ...entry,
        name: cache[ciKey].name || ciKey,
        _card: cache[ciKey],
        _status: 'matched',
      };
    }
    return {
      ...entry,
      _card: null,
      _status: 'unmatched',
    };
  });

  // Helper: normalized Levenshtein similarity (0 = unrelated, 1 = identical)
  const levenshtein = (a, b) => {
    const s = String(a || '').toLowerCase();
    const t = String(b || '').toLowerCase();
    if (!s.length) return t.length;
    if (!t.length) return s.length;
    const dp = Array.from({ length: s.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= t.length; j++) dp[0][j] = j;
    for (let i = 1; i <= s.length; i++) {
      for (let j = 1; j <= t.length; j++) {
        const cost = s[i - 1] === t[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[s.length][t.length];
  };
  const similarity = (a, b) => {
    const s = String(a || '').toLowerCase().trim();
    const t = String(b || '').toLowerCase().trim();
    const maxLen = Math.max(s.length, t.length, 1);
    return 1 - levenshtein(s, t) / maxLen;
  };

  // For any unmatched entries, check local cache first, then Scryfall autocomplete + fuzzy similarity
  for (let i = 0; i < resolvedEntries.length; i++) {
    const e = resolvedEntries[i];
    if (e._status !== 'unmatched') continue;

    // 1. Local cache closest-typo check (instant & catches "Sol Rng" -> "Sol Ring"!)
    const localBest = Object.keys(cache)
      .filter((k) => cache[k]?.imageNormal)
      .map((k) => ({ name: k, score: similarity(e.name, k) }))
      .filter((x) => x.score >= 0.72)
      .sort((a, b) => b.score - a.score)[0];

    if (localBest) {
      resolvedEntries[i] = {
        ...e,
        _suggestion: cache[localBest.name],
        _status: 'fuzzy',
        _originalName: e.name,
      };
      continue;
    }

    // 2. Scryfall fuzzy lookup, accepting only if actually similar (>= 0.62)
    try {
      const fRes = await fetch(
        `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(e.name)}`
      );
      if (fRes.ok) {
        const card = normalizeScryfallCard(await fRes.json());
        if (similarity(e.name, card.name) >= 0.62) {
          resolvedEntries[i] = {
            ...e,
            _suggestion: card,
            _status: 'fuzzy',
            _originalName: e.name,
          };
          continue;
        }
      }
    } catch {
      // ignore and fall back to autocomplete
    }

    // 3. Autocomplete suggestions (also check prefix for short typos like "Sol Rng" -> "Sol ")
    try {
      const autoQuery = e.name.includes(' ') ? e.name.split(' ')[0] : e.name.slice(0, 12);
      const aRes = await fetch(
        `https://api.scryfall.com/cards/autocomplete?q=${encodeURIComponent(autoQuery)}`
      );
      if (aRes.ok) {
        const aJson = await aRes.json();
        const ranked = (aJson?.data || [])
          .map((name) => ({ name, score: similarity(e.name, name) }))
          .sort((a, b) => b.score - a.score);
        if (ranked[0]?.score >= 0.72) {
          // Fetch the top close suggestion card object
          const exactRes = await fetch(
            `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(ranked[0].name)}`
          );
          if (exactRes.ok) {
            const card = normalizeScryfallCard(await exactRes.json());
            resolvedEntries[i] = {
              ...e,
              _suggestion: card,
              _status: 'fuzzy',
              _originalName: e.name,
            };
            continue;
          }
        }
        if (ranked.length) {
          resolvedEntries[i] = {
            ...e,
            _autocomplete: ranked.slice(0, 5).map((r) => r.name),
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    resolvedEntries,
    updatedCache: cache,
    resolvedCount: resolvedEntries.filter((e) => Boolean(e._card?.imageNormal)).length,
    issueCount: resolvedEntries.filter((e) => e._status === 'unmatched' || e._status === 'fuzzy').length,
  };
}

/**
 * Search Scryfall for fixing an individual unmatched/misspelled imported card.
 */
export async function searchFixSuggestions(query) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];
  try {
    const res = await fetch(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(trimmed)}&unique=cards&order=edhrec`
    );
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data || []).slice(0, 8).map(normalizeScryfallCard);
  } catch {
    return [];
  }
}

function autoSizeColumns(rows) {
  if (!rows.length) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((k) => {
    const maxLen = Math.max(
      k.length,
      ...rows.slice(0, 200).map((r) => String(r[k] ?? '').length)
    );
    return { wch: Math.min(44, Math.max(10, maxLen + 2)) };
  });
}

export function csvEscape(value) {
  let s = String(value ?? '');
  // Neutralize spreadsheet formula injection (CSV/Excel/Sheets)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function slugify(str = 'vellum') {
  return (
    String(str)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'vellum'
  );
}

function buildCollectionRows(entries, getCard) {
  return entries.map((e) => {
    const card = getCard(e.name);
    const unit = e.foil ? (card.usdFoil ?? (card.usd || 0) * 1.65) : (card.usd || 0);
    return {
      Name: e.name,
      Qty: Number(e.qty) || 1,
      Set: e.set || card.set || '',
      'Collector Number': e.collectorNumber || card.collectorNumber || '',
      Finish: e.foil ? 'Foil' : 'Non-Foil',
      Condition: e.condition || 'NM',
      Binder: e.binder || 'Staples',
      Rarity: card.rarity || '',
      'Mana Cost': card.manaCost || '',
      Type: card.typeLine || '',
      'Unit Price (USD)': Number(unit.toFixed(2)),
      'Total (USD)': Number((unit * (Number(e.qty) || 1)).toFixed(2)),
    };
  });
}

function buildDeckRows(deck, getCard) {
  const order = { commander: 0, main: 1, sideboard: 2 };
  const sorted = [...(deck.cards || [])].sort(
    (a, b) => (order[a.board] ?? 1) - (order[b.board] ?? 1) || a.name.localeCompare(b.name)
  );
  return sorted.map((c) => {
    const card = getCard(c.name, c);
    const finish = c.finish || (c.foil ? 'foil' : 'nonfoil');
    const isFoil = finish !== 'nonfoil';
    const unit = Number(isFoil ? (card.usdFoil ?? card.usd ?? 0) : (card.usd || 0));
    const boardLabel =
      c.board === 'commander' ? 'Commander' : c.board === 'sideboard' ? 'Sideboard' : 'Main';
    return {
      Board: boardLabel,
      Qty: Number(c.qty) || 1,
      Name: c.name,
      Set: c.set || card.set || '',
      'Collector Number': c.collectorNumber || card.collectorNumber || '',
      Finish: finish === 'etched' ? 'Etched' : finish === 'foil' ? 'Foil' : 'Non-Foil',
      'Mana Cost': card.manaCost || '',
      Type: card.typeLine || '',
      Rarity: card.rarity || '',
      Proxy: c.proxy ? 'Yes' : 'No',
      'Unit Price (USD)': Number(unit.toFixed(2)),
      'Total (USD)': Number((unit * (Number(c.qty) || 1)).toFixed(2)),
    };
  });
}

export function exportCollectionAs(format, entries, getCard, scopeLabel = 'collection') {
  const baseName = `vellum-${slugify(scopeLabel)}`;
  if (format === 'txt') {
    const lines = entries.map((e) => {
      const card = getCard(e.name);
      const setCode = e.set || card.set || '';
      const cn = e.collectorNumber || card.collectorNumber || '';
      const setPart = setCode ? ` (${setCode})` : '';
      const cnPart = setCode && cn ? ` ${cn}` : '';
      const foilPart = e.foil ? ' *F*' : '';
      return `${e.qty} ${e.name}${setPart}${cnPart}${foilPart}`;
    });
    downloadTextFile(`${baseName}.txt`, lines.join('\n'), 'text/plain;charset=utf-8');
    return `${baseName}.txt`;
  }

  const rows = buildCollectionRows(entries, getCard);
  if (format === 'xlsx') {
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = autoSizeColumns(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Collection');
    XLSX.writeFile(wb, `${baseName}.xlsx`);
    return `${baseName}.xlsx`;
  }

  const headers = rows.length
    ? Object.keys(rows[0])
    : [
        'Name',
        'Qty',
        'Set',
        'Collector Number',
        'Finish',
        'Condition',
        'Binder',
        'Rarity',
        'Mana Cost',
        'Type',
        'Unit Price (USD)',
        'Total (USD)',
      ];
  const csv = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(',')),
  ].join('\n');
  downloadTextFile(`${baseName}.csv`, csv, 'text/csv;charset=utf-8');
  return `${baseName}.csv`;
}

export function exportDeckAs(format, deck, getCard) {
  const baseName = `vellum-${slugify(deck.name)}`;
  if (format === 'txt') {
    downloadTextFile(`${baseName}.txt`, formatDecklistText(deck), 'text/plain;charset=utf-8');
    return `${baseName}.txt`;
  }

  const rows = buildDeckRows(deck, getCard);
  if (format === 'xlsx') {
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = autoSizeColumns(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Decklist');
    XLSX.writeFile(wb, `${baseName}.xlsx`);
    return `${baseName}.xlsx`;
  }

  const headers = rows.length
    ? Object.keys(rows[0])
    : [
        'Board',
        'Qty',
        'Name',
        'Set',
        'Collector Number',
        'Mana Cost',
        'Type',
        'Rarity',
        'Proxy',
        'Unit Price (USD)',
        'Total (USD)',
      ];
  const csv = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(',')),
  ].join('\n');
  downloadTextFile(`${baseName}.csv`, csv, 'text/csv;charset=utf-8');
  return `${baseName}.csv`;
}

export function downloadImportTemplate(target = 'collection') {
  const rows =
    target === 'deck'
      ? [
          { Board: 'Commander', Qty: 1, Name: 'Atraxa, Grand Unifier', Set: 'ONE', 'Collector Number': '196' },
          { Board: 'Main', Qty: 1, Name: 'Sol Ring', Set: 'CMM', 'Collector Number': '410' },
          { Board: 'Main', Qty: 1, Name: 'Rhystic Study', Set: 'WOT', 'Collector Number': '25' },
          { Board: 'Sideboard', Qty: 1, Name: 'Veil of Summer', Set: 'M20', 'Collector Number': '198' },
        ]
      : [
          { Name: 'Sol Ring', Qty: 2, Set: 'CMM', 'Collector Number': '410', Finish: 'Non-Foil', Condition: 'NM', Binder: 'Staples' },
          { Name: 'Rhystic Study', Qty: 1, Set: 'WOT', 'Collector Number': '25', Finish: 'Foil', Condition: 'NM', Binder: 'Staples' },
          { Name: 'Lightning Bolt', Qty: 4, Set: '2X2', 'Collector Number': '117', Finish: 'Non-Foil', Condition: 'LP', Binder: 'Modern' },
        ];
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = autoSizeColumns(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, target === 'deck' ? 'Deck Template' : 'Collection Template');
  const filename = `vellum-${target}-template.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}
