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
  const usdFoil = card.prices?.usd_foil
    ? parseFloat(card.prices.usd_foil)
    : card.prices?.usd_etched
    ? parseFloat(card.prices.usd_etched)
    : null;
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
    const allRaw = [];
    let nextUrl = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released`;
    let pages = 0;
    while (nextUrl && pages < 3) {
      const res = await fetch(nextUrl);
      if (!res.ok) break;
      const json = await res.json();
      if (Array.isArray(json.data)) allRaw.push(...json.data);
      nextUrl = json.has_more && json.next_page ? json.next_page : null;
      pages += 1;
    }
    const prints = allRaw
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

export function getPrintVariantKey(name = '', set = '', collectorNumber = '') {
  const n = String(name || '').trim().toLowerCase();
  const s = String(set || '').trim().toUpperCase();
  const cn = String(collectorNumber || '').trim();
  if (!n || !s || !cn) return '';
  return `${n}::${s}#${cn}`;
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
    if (low === 'maybeboard' || low === 'maybeboard:' || low === 'considering' || low === 'considering:') { currentBoard = 'skip'; continue; }
    if (currentBoard === 'skip') continue;

    // Strip inline category tags like "#Ramp" or "#Card Draw"
    let working = line.replace(/\s+#[A-Za-z][A-Za-z0-9_ -]*$/g, '').trim();
    let finish = 'nonfoil';
    const finishMatch = working.match(/\s+(\*e\*|\[etched\]|\(etched\)|\*f\*|\[foil\]|\(foil\))$/i);
    if (finishMatch) {
      finish = /e/i.test(finishMatch[1]) && /etched|\*e\*/i.test(finishMatch[1]) ? 'etched' : 'foil';
      working = working.slice(0, finishMatch.index).trim();
    }

    // Supports: "4 Lightning Bolt", "1x Sol Ring (CMM) 410 *F*", "1 Approach (PLST) AKH-4", "2 Brainstorm [MH2]"
    const m = working.match(/^(\d+)x?\s+(.+?)(?:\s+[\[(]([A-Za-z0-9]+)[\])](?:\s+#?([A-Za-z0-9★†-]+))?)?$/i);
    if (!m) continue;
    const qty = Math.max(1, parseInt(m[1], 10) || 1);
    const name = m[2].trim();
    const set = (m[3] || '').toUpperCase();
    const collectorNumber = (m[4] || '').trim();
    const foil = finish !== 'nonfoil';
    if (!name) continue;
    const existing = parsed.find(
      (x) =>
        x.name.toLowerCase() === name.toLowerCase() &&
        x.board === currentBoard &&
        (x.set || '') === set &&
        String(x.collectorNumber || '') === collectorNumber &&
        (x.finish || 'nonfoil') === finish
    );
    if (existing) existing.qty += qty;
    else {
      parsed.push({
        name,
        qty,
        board: currentBoard,
        proxy: false,
        ...(set ? { set, collectorNumber } : {}),
        foil,
        finish,
      });
    }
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
  const cacheLower = {};
  for (const [k, v] of Object.entries(cache)) cacheLower[k.toLowerCase()] = v;
  const prefsLower = {};
  if (printPrefs) {
    for (const [k, v] of Object.entries(printPrefs)) prefsLower[k.toLowerCase()] = v;
  }
  const now = Date.now();
  const toFetch = [...new Set(names.filter(Boolean))].filter((n) => {
    const entry = cache[n] || cacheLower[n.toLowerCase()];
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
        const pref = printPrefs?.[name] || prefsLower[name.toLowerCase()];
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

/**
 * Hydrate exact { set, collector_number } print variants (for decks/collection entries
 * that carry specific Moxfield printings) into per-print cache keys so Deck A and Deck B
 * can simultaneously render different artworks/prices for the same card name.
 */
export async function hydrateExactPrintsFromScryfall(entries = [], existingCache = {}, { force = false } = {}) {
  const cache = { ...existingCache };
  const now = Date.now();
  const pending = [];
  const seen = new Set();

  for (const e of entries) {
    if (!e?.name || !e?.set || !e?.collectorNumber) continue;
    const vKey = getPrintVariantKey(e.name, e.set, e.collectorNumber);
    if (!vKey || seen.has(vKey)) continue;
    seen.add(vKey);
    const cached = cache[vKey];
    if (!force && cached?.imageNormal && cached._ts && now - cached._ts < PRICE_REFRESH_TTL_MS) {
      continue;
    }
    pending.push({
      name: e.name,
      set: String(e.set).toLowerCase(),
      collector_number: String(e.collectorNumber),
      vKey,
    });
  }

  if (pending.length === 0) return cache;

  let updatedAny = false;
  for (let i = 0; i < pending.length; i += 70) {
    const chunk = pending.slice(i, i + 70);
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
        const exactKey = getPrintVariantKey(card.name, card.set, card.collector_number);
        if (exactKey) cache[exactKey] = normalized;
        if (card.name.includes(' // ')) {
          const front = card.name.split(' // ')[0];
          const frontKey = getPrintVariantKey(front, card.set, card.collector_number);
          if (frontKey) cache[frontKey] = { ...normalized, name: front };
        }
        if (!cache[card.name]?.imageNormal) {
          cache[card.name] = normalized;
        }
        updatedAny = true;
      }
    } catch {
      // Offline or blocked — keep existing cache
    }
  }

  if (updatedAny) {
    saveScryfallCache(cache);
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
  return (json.data || []).slice(0, 24).map(normalizeScryfallCard);
}

export const CURATED_STAPLE_NAMES = [
  'Sol Ring',
  'Arcane Signet',
  'Command Tower',
  'Demonic Tutor',
  'Vampiric Tutor',
  'Rhystic Study',
  'Smothering Tithe',
  'Cyclonic Rift',
  'Fierce Guardianship',
  'Deflecting Swat',
  "Jeska's Will",
  'The One Ring',
  'Ancient Tomb',
  'Mana Vault',
  'Enlightened Tutor',
  'Mystical Tutor',
  'Worldly Tutor',
  "Teferi's Protection",
  'Force of Will',
  'Chrome Mox',
];

export const CURATED_STAPLES_QUERY =
  '(is:gamechanger OR !"Sol Ring" OR !"Arcane Signet" OR !"Command Tower" OR !"Demonic Tutor" OR !"Vampiric Tutor" OR !"Cyclonic Rift" OR !"Rhystic Study" OR !"Smothering Tithe" OR !"The One Ring" OR !"Ancient Tomb" OR !"Mana Vault" OR !"Fierce Guardianship" OR !"Deflecting Swat" OR !"Jeska\'s Will") game:paper';

export const CARD_TYPE_FILTERS = [
  { id: 'all', label: 'All Types' },
  { id: 'creature', label: 'Creature' },
  { id: 'artifact', label: 'Artifact' },
  { id: 'enchantment', label: 'Enchantment' },
  { id: 'instant', label: 'Instant' },
  { id: 'sorcery', label: 'Sorcery' },
  { id: 'land', label: 'Land' },
  { id: 'planeswalker', label: 'Planeswalker' },
  { id: 'battle', label: 'Battle' },
];

export const MECHANIC_FILTERS = [
  { id: 'all', label: 'All Mechanics', query: '' },
  { id: 'gamechanger', label: 'Game Changer', query: 'is:gamechanger' },
  {
    id: 'tutor',
    label: 'Tutor',
    query:
      '(o:"search your library for a card" OR o:"search your library for a creature" OR o:"search your library for an instant" OR o:"search your library for a sorcery" OR o:"search your library for an artifact" OR o:"search your library for an enchantment")',
  },
  {
    id: 'ramp',
    label: 'Mana Acceleration',
    query: '(otag:mana-rock OR otag:mana-dork OR otag:ramp) -o:"exile target" -t:land',
  },
  {
    id: 'fast_mana',
    label: 'Fast Mana',
    query: '(otag:fast-mana OR o:"add {C}{C}" OR o:"add two mana" OR o:"add three mana") -t:land',
  },
  { id: 'extra_turn', label: 'Extra Turn', query: 'o:"take an extra turn"' },
  { id: 'draw', label: 'Card Draw', query: 'otag:draw' },
  { id: 'removal', label: 'Removal', query: 'otag:removal' },
  { id: 'wipe', label: 'Board Wipe', query: 'otag:board-wipe' },
  { id: 'counter', label: 'Counterspell', query: 'o:"counter target spell"' },
  {
    id: 'protection',
    label: 'Protection',
    query: '(o:"hexproof" OR o:"indestructible" OR o:"phase out" OR o:"protection from") -t:creature',
  },
  { id: 'fetchland', label: 'Fetchland', query: 'is:fetchland' },
  { id: 'treasure', label: 'Treasure', query: 'o:"Treasure token"' },
  { id: 'tokens', label: 'Tokens', query: 'o:"create" o:"token"' },
];

export function buildScryfallFilterQuery({
  text = '',
  manaColors = [],
  manaMode = 'exact', // 'exact' | 'includes' | 'within'
  multicolorOnly = false,
  cardType = 'all',
  mechanic = 'all',
} = {}) {
  const parts = [];
  const trimmed = text.trim();
  if (trimmed) parts.push(trimmed);

  const hasColorless = manaColors.includes('C');
  const wubrg = ['W', 'U', 'B', 'R', 'G'].filter((c) => manaColors.includes(c));
  if (hasColorless) {
    parts.push('id=c');
  } else if (wubrg.length > 0) {
    const code = wubrg.join('').toLowerCase();
    const op = manaMode === 'within' ? '<=' : manaMode === 'includes' ? '>=' : '=';
    parts.push(`id${op}${code}`);
  }
  if (multicolorOnly && !hasColorless) {
    parts.push('id>=2');
  }

  if (cardType && cardType !== 'all') {
    parts.push(`t:${cardType}`);
  }

  const mech = MECHANIC_FILTERS.find((m) => m.id === mechanic);
  if (mech?.query) {
    parts.push(mech.query);
  }

  if (parts.length === 0) return '';
  parts.push('game:paper');
  return parts.join(' ');
}

export function cardMatchesLocalFilters(
  card,
  { text = '', manaColors = [], manaMode = 'exact', multicolorOnly = false, cardType = 'all', mechanic = 'all' } = {}
) {
  if (!card) return false;
  const trimmed = text.trim().toLowerCase();
  if (trimmed) {
    const hay = `${card.name || ''} ${card.typeLine || ''} ${card.oracleText || ''}`.toLowerCase();
    if (!hay.includes(trimmed)) return false;
  }

  const id = Array.isArray(card.colorIdentity) ? card.colorIdentity : [];
  const hasColorless = manaColors.includes('C');
  const wubrg = ['W', 'U', 'B', 'R', 'G'].filter((c) => manaColors.includes(c));
  if (hasColorless) {
    if (id.length > 0) return false;
  } else if (wubrg.length > 0) {
    if (manaMode === 'within') {
      if (!id.every((c) => wubrg.includes(c))) return false;
    } else if (manaMode === 'includes') {
      if (!wubrg.every((c) => id.includes(c))) return false;
    } else {
      if (id.length !== wubrg.length || !wubrg.every((c) => id.includes(c))) return false;
    }
  }
  if (multicolorOnly && !hasColorless && id.length < 2) return false;

  if (cardType && cardType !== 'all') {
    if (!String(card.typeLine || '').toLowerCase().includes(cardType)) return false;
  }

  if (mechanic && mechanic !== 'all') {
    const oracle = String(card.oracleText || '').toLowerCase();
    const type = String(card.typeLine || '').toLowerCase();
    const rules = {
      gamechanger: () => CURATED_STAPLE_NAMES.some((n) => n.toLowerCase() === String(card.name || '').toLowerCase()),
      tutor: () => /search your library for (a|an) (card|creature|instant|sorcery|artifact|enchantment)/.test(oracle),
      ramp: () => !type.includes('land') && (/add \{[wubrgc]\}/.test(oracle) || oracle.includes('search your library for a basic') || oracle.includes('mana of any color')),
      fast_mana: () => !type.includes('land') && (/add \{c\}\{c\}/.test(oracle) || oracle.includes('add two mana') || oracle.includes('add three mana')),
      extra_turn: () => oracle.includes('extra turn'),
      draw: () => /draw (a|two|three|cards)/.test(oracle),
      removal: () => /destroy target|exile target|deals \d+ damage to target/.test(oracle),
      wipe: () => /destroy all|exile all|each creature gets -|return all/.test(oracle),
      counter: () => oracle.includes('counter target spell'),
      protection: () => !type.includes('creature') && /(hexproof|indestructible|phase out|protection from)/.test(oracle),
      fetchland: () => type.includes('land') && oracle.includes('search your library'),
      treasure: () => oracle.includes('treasure token'),
      tokens: () => oracle.includes('create') && oracle.includes('token'),
    };
    if (rules[mechanic] && !rules[mechanic]()) return false;
  }
  return true;
}

let STAPLES_CACHE = null;

export async function fetchCuratedStaples(signal) {
  if (STAPLES_CACHE?.length) return STAPLES_CACHE;
  const list = await searchScryfallCards(CURATED_STAPLES_QUERY, signal);
  if (list.length > 0) {
    STAPLES_CACHE = list;
  }
  return list;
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
    const unit = e.foil ? (card.usdFoil ?? (card.usd || 0) * 1.65) : (card.usd || 0);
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
  const formatLine = (c) => {
    const setPart = c.set ? ` (${String(c.set).toUpperCase()})` : '';
    const cnPart = c.set && c.collectorNumber ? ` ${c.collectorNumber}` : '';
    const finish = c.finish || (c.foil ? 'foil' : 'nonfoil');
    const finishPart = finish === 'etched' ? ' *E*' : finish === 'foil' ? ' *F*' : '';
    return `${c.qty} ${c.name}${setPart}${cnPart}${finishPart}`;
  };
  const lines = [];
  const cmdr = deck.cards.filter((c) => c.board === 'commander');
  const main = deck.cards.filter((c) => c.board === 'main');
  const side = deck.cards.filter((c) => c.board === 'sideboard');
  if (cmdr.length) {
    lines.push('Commander');
    cmdr.forEach((c) => lines.push(formatLine(c)));
    lines.push('');
  }
  lines.push('Deck');
  main.forEach((c) => lines.push(formatLine(c)));
  if (side.length) {
    lines.push('');
    lines.push('Sideboard');
    side.forEach((c) => lines.push(formatLine(c)));
  }
  return lines.join('\n');
}
