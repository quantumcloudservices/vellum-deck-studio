// Lightweight Scryfall API client with localStorage caching and daily (24h) price refresh.
const CACHE_KEY = 'sigil_scryfall_cache_v1';
const LAST_PRICES_SYNC_KEY = 'sigil_prices_updated_at_v1';
export const PRICE_REFRESH_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

export function loadLastPricesSyncedAt() {
  try {
    const raw = localStorage.getItem(LAST_PRICES_SYNC_KEY);
    const ts = raw ? Number(raw) : 0;
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  } catch {
    return null;
  }
}

function saveLastPricesSyncedAt(ts = Date.now()) {
  try {
    localStorage.setItem(LAST_PRICES_SYNC_KEY, String(ts));
  } catch {
    // ignore storage quota errors
  }
  return ts;
}

export function loadScryfallCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveScryfallCache(cache) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeScryfallCard(card) {
  const face = card.card_faces?.[0] || {};
  const back = card.card_faces?.[1] || null;
  const backImgs = back?.image_uris || null;
  const imageUris = card.image_uris || face.image_uris || {};
  const typeLine = card.type_line || face.type_line || 'Card';
  const superType = getSuperType(typeLine);
  const usd = card.prices?.usd ? parseFloat(card.prices.usd) : null;
  const usdFoil = card.prices?.usd_foil ? parseFloat(card.prices.usd_foil) : null;
  const eur = card.prices?.eur ? parseFloat(card.prices.eur) : null;
  const eurFoil = card.prices?.eur_foil ? parseFloat(card.prices.eur_foil) : null;
  const frameEffects = card.frame_effects || [];
  const promoTypes = card.promo_types || [];

  const backFace = back
    ? {
        name: back.name || card.name.split(' // ')[1] || card.name,
        manaCost: back.mana_cost || '',
        typeLine: back.type_line || typeLine,
        superType: getSuperType(back.type_line || typeLine),
        colors: back.colors || card.colors || [],
        oracleText: back.oracle_text || '',
        power: back.power ?? null,
        toughness: back.toughness ?? null,
        loyalty: back.loyalty ?? null,
        defense: back.defense ?? null,
        imageNormal: backImgs?.normal || backImgs?.large || null,
        imageSmall: backImgs?.small || backImgs?.normal || null,
        imageArtCrop: backImgs?.art_crop || backImgs?.normal || null,
      }
    : null;

  return {
    name: card.name,
    manaCost: card.mana_cost || face.mana_cost || '',
    cmc: typeof card.cmc === 'number' ? card.cmc : 0,
    colors: card.colors || face.colors || [],
    colorIdentity: card.color_identity || [],
    typeLine,
    superType,
    rarity: card.rarity || 'common',
    set: (card.set || '').toUpperCase(),
    setName: card.set_name || '',
    collectorNumber: card.collector_number || '',
    releasedAt: card.released_at || '',
    borderColor: card.border_color || 'black',
    frameEffects,
    promoTypes,
    finishes: Array.isArray(card.finishes) ? card.finishes : [],
    oracleText: card.oracle_text || face.oracle_text || '',
    power: card.power || face.power || null,
    toughness: card.toughness || face.toughness || null,
    loyalty: card.loyalty || face.loyalty || null,
    defense: card.defense || face.defense || null,
    backFace,
    usd: usd ?? undefined,
    usdFoil: usdFoil ?? undefined,
    eur: eur ?? undefined,
    eurFoil: eurFoil ?? undefined,
    legalities: card.legalities || {},
    imageNormal: imageUris.normal || imageUris.large || null,
    imageSmall: imageUris.small || imageUris.normal || null,
    imageArtCrop: imageUris.art_crop || imageUris.normal || null,
    artist: card.artist || null,
    scryfallUri: card.scryfall_uri || null,
    purchaseUris: card.purchase_uris || null,
    _ts: Date.now(),
  };
}

// In-memory cache of alternate printings per card name
const PRINTS_CACHE = new Map();

export async function fetchCardPrintBySet(setCode, collectorNumber) {
  const s = String(setCode || '').trim().toLowerCase();
  const cn = String(collectorNumber || '').trim();
  if (!s || !cn || !/^[a-z0-9]{2,8}$/.test(s) || !/^[a-z0-9★\-]+$/i.test(cn)) return null;
  try {
    const res = await fetch(`https://api.scryfall.com/cards/${encodeURIComponent(s)}/${encodeURIComponent(cn)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return normalizeScryfallCard(json);
  } catch {
    return null;
  }
}

export async function fetchCardPrints(cardName) {
  const key = cardName.trim().toLowerCase();
  if (PRINTS_CACHE.has(key)) return PRINTS_CACHE.get(key);
  try {
    const safeName = cardName.replace(/["\\]/g, '').trim();
    if (!safeName) return [];
    const q = `!"${safeName}" game:paper`;
    const res = await fetch(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`
    );
    if (!res.ok) return [];
    const json = await res.json();
    const prints = (json.data || [])
      .map(normalizeScryfallCard)
      .filter((p) => p.imageNormal || p.imageSmall);
    if (PRINTS_CACHE.size >= 200) {
      const oldestKey = PRINTS_CACHE.keys().next().value;
      if (oldestKey) PRINTS_CACHE.delete(oldestKey);
    }
    PRINTS_CACHE.set(key, prints);
    return prints;
  } catch {
    return [];
  }
}

export function getPrintTreatmentLabel(card) {
  if (!card) return '';
  if (card.borderColor === 'borderless') return 'Borderless';
  if (card.frameEffects?.includes('showcase')) return 'Showcase';
  if (card.frameEffects?.includes('extendedart')) return 'Extended';
  if (card.frameEffects?.includes('inverted')) return 'Inverted';
  if (card.frameEffects?.includes('etched') || card.finishes?.includes('etched')) return 'Etched';
  if (card.promoTypes?.includes('retroframe') || card.frameEffects?.includes('retro')) return 'Retro';
  return '';
}

// Exact hypergeometric probability P(X >= k) drawing n cards from population N containing K successes
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let r = 1;
  const kk = Math.min(k, n - k);
  for (let i = 1; i <= kk; i++) {
    r = (r * (n - kk + i)) / i;
  }
  return r;
}

export function hypergeometricAtLeast(N, K, n, k = 1) {
  if (N <= 0 || K <= 0 || n <= 0) return 0;
  const denom = comb(N, n);
  if (!denom) return 0;
  let p = 0;
  const maxX = Math.min(K, n);
  for (let x = k; x <= maxX; x++) {
    p += (comb(K, x) * comb(N - K, n - x)) / denom;
  }
  return Math.max(0, Math.min(1, p));
}

// Parse pasted Arena / MTGO / Moxfield / Archidekt decklist text
export function parseDecklistText(rawText = '') {
  const lines = rawText.split(/\r?\n/);
  const parsed = [];
  let currentBoard = 'main';

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    const low = line.toLowerCase();
    if (low === 'commander' || low === 'commander:') { currentBoard = 'commander'; continue; }
    if (low === 'sideboard' || low === 'sideboard:' || low === 'sb:') { currentBoard = 'sideboard'; continue; }
    if (low === 'deck' || low === 'deck:' || low === 'main' || low === 'mainboard') { currentBoard = 'main'; continue; }
    if (low === 'maybeboard' || low === 'considering') continue;

    // Supports: "4 Lightning Bolt", "1x Sol Ring (CMM) 410", "2 Brainstorm [MH2]"
    const m = line.match(/^(\d+)x?\s+(.+?)(?:\s+[\[(]([A-Za-z0-9]+)[\])](?:\s+\d+[a-z★]?)?)?(?:\s+\*F\*)?$/i);
    if (!m) continue;
    const qty = Math.max(1, parseInt(m[1], 10) || 1);
    const name = m[2].replace(/\s+\*F\*\s*$/i, '').trim();
    if (!name) continue;
    const existing = parsed.find((x) => x.name.toLowerCase() === name.toLowerCase() && x.board === currentBoard);
    if (existing) existing.qty += qty;
    else parsed.push({ name, qty, board: currentBoard, proxy: false });
  }
  return parsed;
}

export function getSuperType(typeLine = '') {
  const t = typeLine.toLowerCase();
  if (t.includes('land')) return 'Land';
  if (t.includes('creature')) return 'Creature';
  if (t.includes('planeswalker')) return 'Planeswalker';
  if (t.includes('instant')) return 'Instant';
  if (t.includes('sorcery')) return 'Sorcery';
  if (t.includes('artifact')) return 'Artifact';
  if (t.includes('enchantment')) return 'Enchantment';
  return 'Other';
}

export async function hydrateCardsFromScryfall(
  names,
  existingCache = {},
  { force = false, printPrefs = null } = {}
) {
  const cache = { ...existingCache };
  const now = Date.now();
  const toFetch = [...new Set(names)].filter((n) => {
    const entry = cache[n];
    if (force) return true;
    if (!entry?.imageNormal) return true;
    return !entry._ts || now - entry._ts >= PRICE_REFRESH_TTL_MS;
  });
  if (toFetch.length === 0) return cache;

  // Scryfall /cards/collection accepts up to 75 identifiers per POST
  const chunks = [];
  for (let i = 0; i < toFetch.length; i += 70) {
    chunks.push(toFetch.slice(i, i + 70));
  }

  let updatedAny = false;
  const fallbackNames = [];

  for (const chunk of chunks) {
    try {
      const identifiers = chunk.map((name) => {
        const pref = printPrefs?.[name];
        if (pref?.set && pref?.collectorNumber) {
          return {
            set: String(pref.set).toLowerCase(),
            collector_number: String(pref.collectorNumber),
          };
        }
        return { name };
      });
      const res = await fetch('https://api.scryfall.com/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      for (const card of json.data || []) {
        const normalized = normalizeScryfallCard(card);
        cache[card.name] = normalized;
        updatedAny = true;
        // Also index front face name for MDFCs like Clearwater Pathway // Murkwater Pathway
        if (card.name.includes(' // ')) {
          const front = card.name.split(' // ')[0];
          cache[front] = { ...normalized, name: front };
        }
      }
      // Track any set+collector_number misses so we can fall back by card name
      for (const nf of json.not_found || []) {
        if (nf.set && nf.collector_number) {
          const matched = chunk.find(
            (n) =>
              printPrefs?.[n]?.set?.toLowerCase() === nf.set.toLowerCase() &&
              String(printPrefs?.[n]?.collectorNumber) === String(nf.collector_number)
          );
          if (matched) fallbackNames.push(matched);
        }
      }
    } catch {
      // Offline or blocked — keep last-known cached art & prices
    }
  }

  if (fallbackNames.length > 0) {
    for (let i = 0; i < fallbackNames.length; i += 70) {
      const chunk = fallbackNames.slice(i, i + 70);
      try {
        const res = await fetch('https://api.scryfall.com/cards/collection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifiers: chunk.map((name) => ({ name })) }),
        });
        if (!res.ok) continue;
        const json = await res.json();
        for (const card of json.data || []) {
          const normalized = normalizeScryfallCard(card);
          cache[card.name] = normalized;
          updatedAny = true;
          if (card.name.includes(' // ')) {
            const front = card.name.split(' // ')[0];
            cache[front] = { ...normalized, name: front };
          }
        }
      } catch {
        // ignore offline fallback errors
      }
    }
  }

  if (updatedAny) {
    saveScryfallCache(cache);
    saveLastPricesSyncedAt(Date.now());
  }
  return cache;
}

export async function searchScryfallCards(query, signal) {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const res = await fetch(
    `https://api.scryfall.com/cards/search?q=${encodeURIComponent(trimmed)}&unique=cards&order=edhrec`,
    { signal }
  );
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data || []).slice(0, 18).map(normalizeScryfallCard);
}

export function parseManaCost(cost = '') {
  const matches = cost.match(/\{[^}]+\}/g);
  return matches || [];
}

export function formatUSD(amount, currency = null) {
  const val = Number.isFinite(amount) ? amount : 0;
  const activeCurrency =
    currency || (typeof window !== 'undefined' && window.__SIGIL_CURRENCY) || 'USD';
  const converted = activeCurrency === 'EUR' ? val * 0.92 : val;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: activeCurrency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(converted);
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function csvEscapeCell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportCollectionCSV(entries, getCard) {
  const header = ['Name', 'Qty', 'Finish', 'Condition', 'Binder', 'Set', 'Rarity', 'Unit Price (USD)', 'Total (USD)'];
  const rows = entries.map((e) => {
    const card = getCard(e.name);
    const unit = e.foil ? (card.usdFoil ?? (card.usd || 0) * 1.6) : (card.usd || 0);
    return [
      csvEscapeCell(e.name),
      e.qty,
      e.foil ? 'Foil' : 'Non-Foil',
      csvEscapeCell(e.condition),
      csvEscapeCell(e.binder || ''),
      card.set || '',
      card.rarity || '',
      unit.toFixed(2),
      (unit * e.qty).toFixed(2),
    ].join(',');
  });
  downloadTextFile('vellum-collection.csv', [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
}

export function formatDecklistText(deck) {
  const lines = [];
  const cmdr = deck.cards.filter((c) => c.board === 'commander');
  const main = deck.cards.filter((c) => c.board === 'main');
  const side = deck.cards.filter((c) => c.board === 'sideboard');
  if (cmdr.length) {
    lines.push('Commander');
    cmdr.forEach((c) => lines.push(`${c.qty} ${c.name}`));
    lines.push('');
  }
  lines.push('Deck');
  main.forEach((c) => lines.push(`${c.qty} ${c.name}`));
  if (side.length) {
    lines.push('');
    lines.push('Sideboard');
    side.forEach((c) => lines.push(`${c.qty} ${c.name}`));
  }
  return lines.join('\n');
}
