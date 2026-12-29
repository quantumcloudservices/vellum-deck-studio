// Pure URL-safe base64 encode/decode helpers for shareable #trade=... snapshots
// and clean slug routing for live Firestore #catalog=<slug> public storefronts.

const VALID_CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'];
const VALID_TYPES = ['trade', 'sell', 'both'];
const VALID_FINISHES = ['nonfoil', 'foil', 'etched'];
const VALID_GROUP_BY = ['sections', 'binder', 'type', 'color', 'rarity', 'none'];
const VALID_SORT_BY = ['custom', 'price_desc', 'price_asc', 'name_asc', 'rarity_desc', 'mv_asc'];

export function slugifyCatalogId(raw = '', withSuffix = false) {
  const base = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42) || 'catalog';
  if (!withSuffix) return base;
  const suffix = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 5) || 'v1';
  return `${base.slice(0, 36)}-${suffix}`;
}

export function isValidCatalogSlug(slug) {
  return typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{2,60}[a-z0-9]$/.test(slug);
}

export function parseCatalogHash(hash) {
  if (!hash || !hash.startsWith('#catalog=')) return null;
  const raw = hash.slice('#catalog='.length).split('&')[0].trim().toLowerCase();
  return isValidCatalogSlug(raw) ? raw : null;
}

export function getCatalogShareUrl(slug) {
  return `${window.location.origin}${window.location.pathname}#catalog=${encodeURIComponent(slug)}`;
}

export function encodeTradePayload(payload) {
  try {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function normalizeCatalogItem(it, idx = 0) {
  if (!it || typeof it.n !== 'string' || !it.n.trim()) return null;
  const finish = VALID_FINISHES.includes(it.fn) ? it.fn : it.f ? 'foil' : 'nonfoil';
  const customPrice =
    it.cp !== undefined && it.cp !== null && it.cp !== '' && Number.isFinite(Number(it.cp)) && Number(it.cp) >= 0
      ? +Number(it.cp).toFixed(2)
      : null;
  return {
    n: it.n.trim().slice(0, 140),
    q: Math.min(99, Math.max(1, parseInt(it.q, 10) || 1)),
    f: finish !== 'nonfoil' ? 1 : 0,
    fn: finish,
    c: VALID_CONDITIONS.includes(it.c) ? it.c : 'NM',
    b: typeof it.b === 'string' ? it.b.slice(0, 48) : 'Trade Binder',
    s: typeof it.s === 'string' ? it.s.toUpperCase().slice(0, 10) : '',
    cn: typeof it.cn === 'string' || typeof it.cn === 'number' ? String(it.cn).slice(0, 16) : '',
    sec: typeof it.sec === 'string' ? it.sec.slice(0, 60) : '',
    cp: customPrice,
    ord: Number.isFinite(Number(it.ord)) ? Number(it.ord) : idx,
    note: typeof it.note === 'string' ? it.note.slice(0, 160) : '',
  };
}

export function decodeTradePayload(hash) {
  try {
    if (!hash || !hash.startsWith('#trade=')) return null;
    const raw = hash.slice('#trade='.length);
    if (raw.length > 260_000) return null;
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    const safeItems = parsed.items
      .slice(0, 160)
      .map((it, idx) => normalizeCatalogItem(it, idx))
      .filter(Boolean);
    const safeSections = Array.isArray(parsed.sections)
      ? parsed.sections
          .filter((s) => typeof s === 'string' && s.trim())
          .map((s) => s.trim().slice(0, 60))
          .slice(0, 24)
      : [];
    return {
      title: typeof parsed.title === 'string' ? parsed.title.slice(0, 80) : 'Trades & Singles',
      handle: typeof parsed.handle === 'string' ? parsed.handle.slice(0, 40) : '@collector',
      contact: typeof parsed.contact === 'string' ? parsed.contact.slice(0, 120) : '',
      note: typeof parsed.note === 'string' ? parsed.note.slice(0, 320) : '',
      type: VALID_TYPES.includes(parsed.type) ? parsed.type : 'trade',
      ratePct: Math.min(200, Math.max(10, Number(parsed.ratePct) || 90)),
      groupBy: VALID_GROUP_BY.includes(parsed.groupBy) ? parsed.groupBy : (safeSections.length ? 'sections' : 'none'),
      sortBy: VALID_SORT_BY.includes(parsed.sortBy) ? parsed.sortBy : 'price_desc',
      showMarkets: parsed.showMarkets !== false,
      sections: safeSections,
      items: safeItems,
      source: 'snapshot',
    };
  } catch {
    return null;
  }
}

export function buildCatalogSnapshotPayload(catalog, resolvedItems = []) {
  return {
    title: String(catalog?.title || 'Trades & Singles').trim().slice(0, 80),
    handle: String(catalog?.handle || '@collector').trim().slice(0, 40),
    contact: String(catalog?.contact || '').trim().slice(0, 120),
    note: String(catalog?.note || '').trim().slice(0, 320),
    type: VALID_TYPES.includes(catalog?.type) ? catalog.type : 'trade',
    ratePct: Math.min(200, Math.max(10, Number(catalog?.ratePct) || 90)),
    groupBy: VALID_GROUP_BY.includes(catalog?.groupBy) ? catalog.groupBy : 'sections',
    sortBy: VALID_SORT_BY.includes(catalog?.sortBy) ? catalog.sortBy : 'custom',
    showMarkets: catalog?.showMarkets !== false,
    sections: Array.isArray(catalog?.sections)
      ? catalog.sections.map((s) => String(s).trim().slice(0, 60)).filter(Boolean).slice(0, 24)
      : [],
    items: resolvedItems.slice(0, 250).map((e, idx) =>
      normalizeCatalogItem(
        {
          n: e.name,
          q: e.qty,
          fn: e.finish || (e.foil ? 'foil' : 'nonfoil'),
          c: e.condition,
          b: e.binder,
          s: e.set || e.card?.set || '',
          cn: e.collectorNumber || e.card?.collectorNumber || '',
          sec: e.section || '',
          cp: e.customPrice,
          ord: idx,
          note: e.cardNote || '',
        },
        idx
      )
    ).filter(Boolean),
  };
}
