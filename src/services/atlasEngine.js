// Atlas — Vellum Deck Studio's independent Shared Staple Pool & Core Deck System.
// Tracks a single Global Pool of high-value recursive staples (tutors, fast mana,
// game changers, fetches) shared across independent Atlas Decks (Core Cards + Global Pool).
// Zero external dependencies; completely independent from regular Decks allocations.

export const ATLAS_CATEGORIES = [
  { id: 'tutor', label: 'Tutor' },
  { id: 'fast_mana', label: 'Fast Mana' },
  { id: 'game_changer', label: 'Game Changer' },
  { id: 'interaction', label: 'Interaction' },
  { id: 'draw', label: 'Draw / Engine' },
  { id: 'land_base', label: 'Land Base' },
  { id: 'finisher', label: 'Finisher' },
  { id: 'flex', label: 'Flex Staple' },
];

// High-contrast, distinct inner-sleeve marking colors (easy to tell apart under LGS lighting)
export const ATLAS_MARK_PALETTE = [
  { hex: '#3b82f6', label: 'Cobalt' },
  { hex: '#d8a962', label: 'Amber' },
  { hex: '#cf6d66', label: 'Crimson' },
  { hex: '#74ba95', label: 'Sage' },
  { hex: '#a78bfa', label: 'Violet' },
  { hex: '#e5e1d8', label: 'Ivory' },
  { hex: '#ea8a5e', label: 'Copper' },
  { hex: '#38bdf8', label: 'Sky' },
];

export const ATLAS_MARK_STYLES = [
  { id: 'dot', label: 'Dots', desc: 'Simple round edge dot' },
  { id: 'line', label: 'Lines', desc: 'Short vertical edge stripe' },
];

/** Suggest the next unused color + edge slot position for a new Atlas Deck. */
export function suggestAtlasDeckMark(existingDecks = []) {
  const usedColors = new Set(existingDecks.map((d) => String(d.color || '').toLowerCase()));
  const nextColor =
    ATLAS_MARK_PALETTE.find((c) => !usedColors.has(c.hex.toLowerCase())) ||
    ATLAS_MARK_PALETTE[existingDecks.length % ATLAS_MARK_PALETTE.length];
  const markSlot = existingDecks.length;
  return {
    color: nextColor.hex,
    colorLabel: nextColor.label,
    markStyle: existingDecks.length % 2 === 0 ? 'dot' : 'line',
    markSlot,
  };
}

/** Auto-classify a staple category from Scryfall card metadata. */
export function suggestAtlasCategory(card) {
  const txt = (card?.oracleText || '').toLowerCase();
  const type = (card?.typeLine || '').toLowerCase();
  if (type.includes('land')) return 'land_base';
  if (txt.includes('search your library')) return 'tutor';
  if (/add \{[wubrgc]\}\{[wubrgc]\}|mana of any color|add three mana/.test(txt) && (card?.cmc ?? 9) <= 3) {
    return 'fast_mana';
  }
  if (/counter target|destroy target|exile target/.test(txt) && (card?.cmc ?? 9) <= 2) {
    return 'interaction';
  }
  if (/draw a card|draw two|draw cards/.test(txt)) return 'draw';
  if (/win the game|extra turn|each opponent loses/.test(txt)) return 'finisher';
  return 'flex';
}

/** Assign deterministic binder slot codes (A-01, A-02, ...) sorted alphabetically. */
export function assignAtlasSlotCodes(pool = []) {
  const sorted = [...pool].sort((a, b) => a.name.localeCompare(b.name));
  const map = {};
  sorted.forEach((entry, idx) => {
    map[entry.name] = `A-${String(idx + 1).padStart(2, '0')}`;
  });
  return map;
}

/** Resolve the live unit USD price for an Atlas Pool entry (honors foil/etched finish). */
export function getAtlasEntryPrice(entry, card) {
  const isFoil = Boolean(entry?.foil || entry?.finish === 'foil' || entry?.finish === 'etched');
  if (isFoil && Number.isFinite(card?.usdFoil)) return Number(card.usdFoil);
  return Number(card?.usd || 0);
}

/** Compute which Atlas Decks reference each Global Pool card + aggregate savings math. */
export function computeAtlasMetrics(atlasPool = [], atlasDecks = [], getCard) {
  const usageByCard = {};
  for (const d of atlasDecks) {
    for (const pc of d.poolCards || []) {
      if (!usageByCard[pc.name]) usageByCard[pc.name] = [];
      usageByCard[pc.name].push({
        id: d.id,
        name: d.name,
        color: d.color || '#d8a962',
        markStyle: d.markStyle || 'dot',
      });
    }
  }

  let duplicateCopiesAvoided = 0;
  let estimatedSavings = 0;
  let poolValue = 0;

  for (const entry of atlasPool) {
    const card = getCard ? getCard(entry.name) : null;
    const price = getAtlasEntryPrice(entry, card);
    // Global Pool always represents 1 shared physical copy per staple
    const owned = 1;
    poolValue += price * owned;
    const decksUsing = usageByCard[entry.name]?.length || 0;
    if (decksUsing > owned) {
      const savedCopies = decksUsing - owned;
      duplicateCopiesAvoided += savedCopies;
      estimatedSavings += savedCopies * price;
    }
  }

  return {
    usageByCard,
    poolCount: atlasPool.length,
    deckCount: atlasDecks.length,
    duplicateCopiesAvoided,
    estimatedSavings: +estimatedSavings.toFixed(2),
    poolValue: +poolValue.toFixed(2),
  };
}

/** Convert an Atlas Deck (Core + Global Pool) into a Playtest-compatible deck object. */
export function buildPlayableAtlasDeck(atlasDeck) {
  if (!atlasDeck) return null;
  const merged = new Map();
  const add = (name, qty, board) => {
    const key = `${String(name || '').toLowerCase()}::${board}`;
    if (merged.has(key)) merged.get(key).qty += qty;
    else merged.set(key, { name, qty, board, proxy: false });
  };
  const coreNames = new Set();
  if (atlasDeck.commander) add(atlasDeck.commander, 1, 'commander');
  for (const c of atlasDeck.coreCards || []) {
    if (c.name === atlasDeck.commander && c.board === 'commander') continue;
    coreNames.add(String(c.name || '').toLowerCase());
    add(c.name, c.qty || 1, c.board || 'main');
  }
  for (const p of atlasDeck.poolCards || []) {
    const nm = typeof p === 'string' ? p : p.name;
    if (!nm || coreNames.has(nm.toLowerCase())) continue;
    add(nm, typeof p === 'string' ? 1 : p.qty || 1, 'main');
  }
  return {
    id: `atlas-play-${atlasDeck.id}`,
    name: `${atlasDeck.name} (Atlas)`,
    subtitle: 'Atlas Core + Global Pool',
    format: atlasDeck.format || 'Commander',
    commander: atlasDeck.commander || null,
    colors: [],
    cards: [...merged.values()],
  };
}

/** Print-safe 3x3 Atlas placeholder slips with sleeve edge mark dots/lines & slot codes. */
export function openAtlasSlipSheet(poolEntries = [], usageByCard = {}, slotMap = {}, getCard) {
  const w = window.open('', '_blank', 'width=900,height=780');
  if (!w) return false;
  w.opener = null;

  const doc = w.document;
  doc.title = 'Vellum — Atlas Placeholder Slips';
  const style = doc.createElement('style');
  style.textContent = `
    body { font-family: system-ui, -apple-system, sans-serif; margin: 16px; color: #111; }
    .hdr { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #ddd; padding-bottom: 8px; margin-bottom: 14px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .slip { border: 1.5px dashed #444; border-radius: 10px; padding: 10px; height: 260px; display: flex; flex-direction: column; justify-content: space-between; page-break-inside: avoid; }
    .edge { display: flex; gap: 6px; align-items: center; padding-bottom: 6px; border-bottom: 1px solid #e5e5e5; min-height: 16px; }
    .dot { width: 10px; height: 10px; border-radius: 999px; border: 1px solid rgba(0,0,0,0.35); display: inline-block; }
    .line { width: 5px; height: 14px; border-radius: 2px; border: 1px solid rgba(0,0,0,0.35); display: inline-block; }
    .slot { margin-left: auto; font-family: ui-monospace, monospace; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; }
    .name { font-size: 14px; font-weight: 700; margin-top: 6px; }
    .type { font-size: 10px; color: #555; margin-top: 2px; }
    .oracle { font-size: 9.5px; color: #333; line-height: 1.35; overflow: hidden; margin-top: 6px; }
    .foot { font-size: 9px; color: #444; border-top: 1px solid #e5e5e5; padding-top: 5px; }
    @media print { .no-print { display: none; } body { margin: 8px; } }
  `;
  doc.head.appendChild(style);

  const hdr = doc.createElement('div');
  hdr.className = 'hdr';
  const h = doc.createElement('strong');
  h.textContent = 'Vellum Deck Studio · Atlas Global Pool Slips';
  const btn = doc.createElement('button');
  btn.className = 'no-print';
  btn.textContent = 'Print Sheet';
  btn.onclick = () => w.print();
  hdr.appendChild(h);
  hdr.appendChild(btn);
  doc.body.appendChild(hdr);

  const grid = doc.createElement('div');
  grid.className = 'grid';

  for (const entry of poolEntries) {
    const card = getCard ? getCard(entry.name) : null;
    const decksUsing = usageByCard[entry.name] || [];
    const slip = doc.createElement('div');
    slip.className = 'slip';

    const edge = doc.createElement('div');
    edge.className = 'edge';
    for (const d of decksUsing.slice(0, 8)) {
      const m = doc.createElement('span');
      m.className = d.markStyle === 'line' ? 'line' : 'dot';
      m.style.backgroundColor = d.color || '#d8a962';
      m.title = d.name;
      edge.appendChild(m);
    }
    const slot = doc.createElement('span');
    slot.className = 'slot';
    slot.textContent = `ATLAS · ${slotMap[entry.name] || 'A-00'}`;
    edge.appendChild(slot);

    const mid = doc.createElement('div');
    const nm = doc.createElement('div');
    nm.className = 'name';
    nm.textContent = entry.name;
    const tp = doc.createElement('div');
    tp.className = 'type';
    tp.textContent = `${card?.typeLine || 'Shared Staple'}${card?.manaCost ? ` · ${card.manaCost}` : ''}`;
    const or = doc.createElement('div');
    or.className = 'oracle';
    or.textContent = (card?.oracleText || '').slice(0, 260);
    mid.appendChild(nm);
    mid.appendChild(tp);
    mid.appendChild(or);

    const foot = doc.createElement('div');
    foot.className = 'foot';
    foot.textContent = decksUsing.length
      ? `Used in: ${decksUsing.map((d) => d.name).join(' · ')}`
      : 'Global Pool (unassigned)';

    slip.appendChild(edge);
    slip.appendChild(mid);
    slip.appendChild(foot);
    grid.appendChild(slip);
  }

  doc.body.appendChild(grid);
  return true;
}
