// Pure, deterministic helpers for Community mutual trade matching and
// idempotent vault transfers across Collection, Binders, Decks, and Atlas.
// Zero Firebase dependencies so every path can be unit-tested cleanly in Node.

export function computeMutualMatches({
  myWantNames = [],
  myTradableCards = [],
  friendBinders = [],
}) {
  const myWants = new Map();
  for (const name of myWantNames || []) {
    const k = String(name || '').trim().toLowerCase();
    if (k && !myWants.has(k)) myWants.set(k, name);
  }

  const myHaves = new Map();
  for (const c of myTradableCards || []) {
    const name = String(c.name || c.n || '').trim();
    const k = name.toLowerCase();
    if (!k) continue;
    const prev = myHaves.get(k);
    const qty = Number(c.qty ?? c.q ?? 1) || 1;
    if (prev) {
      prev.qty += qty;
    } else {
      myHaves.set(k, {
        name,
        qty,
        foil: Boolean(c.foil ?? c.f),
        condition: c.condition || c.c || 'NM',
        binder: c.binder || c.b || 'Trade Binder',
        usd: Number(c.usd || 0),
        set: c.set || '',
        collectorNumber: c.collectorNumber || '',
      });
    }
  }

  const matches = [];
  for (const binder of friendBinders || []) {
    if (!binder?.ownerUid) continue;
    const theyHaveForMe = [];
    for (const c of binder.cards || []) {
      const name = String(c.n || c.name || '').trim();
      const k = name.toLowerCase();
      if (k && myWants.has(k)) {
        theyHaveForMe.push({
          n: name,
          q: Number(c.q ?? c.qty ?? 1) || 1,
          f: Boolean(c.f ?? c.foil),
          c: c.c || c.condition || 'NM',
          b: c.b || c.binder || 'Trade Binder',
          usd: Number(c.usd || 0),
          set: c.set || '',
          collectorNumber: c.collectorNumber || '',
        });
      }
    }

    const iHaveForThem = [];
    const seenTheirWant = new Set();
    for (const w of binder.wantNames || []) {
      const k = String(w || '').trim().toLowerCase();
      if (!k || seenTheirWant.has(k)) continue;
      seenTheirWant.add(k);
      const mine = myHaves.get(k);
      if (mine) {
        iHaveForThem.push({
          n: mine.name,
          q: mine.qty,
          f: mine.foil,
          c: mine.condition,
          b: mine.binder,
          usd: mine.usd,
          set: mine.set,
          collectorNumber: mine.collectorNumber,
        });
      }
    }

    if (theyHaveForMe.length > 0 || iHaveForThem.length > 0) {
      matches.push({
        friendUid: binder.ownerUid,
        handle: binder.handle || '',
        displayName: binder.displayName || 'Friend',
        photoURL: binder.photoURL || null,
        ratePct: Number(binder.ratePct) || 90,
        theyHaveForMe,
        iHaveForThem,
        score: theyHaveForMe.length * 2 + iHaveForThem.length * 2 + (theyHaveForMe.length && iHaveForThem.length ? 3 : 0),
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score);
}

/**
 * Computes trade totals and fairness badge from offer/request card arrays.
 */
export function evaluateTradeFairness(offerCards = [], requestCards = [], cashAdjustmentUsd = 0, ratePct = 100) {
  const sum = (list) =>
    (list || []).reduce((acc, c) => acc + (Number(c.usd) || 0) * Math.max(1, Number(c.q ?? c.qty ?? 1) || 1), 0);
  const offerTotal = +sum(offerCards).toFixed(2);
  const requestTotal = +sum(requestCards).toFixed(2);
  const adj = Number(cashAdjustmentUsd) || 0; // positive = sender adds cash to offer
  const factor = Math.max(10, Math.min(200, Number(ratePct) || 100)) / 100;
  const effectiveOffer = +(offerTotal * factor + adj).toFixed(2);
  const diff = +(requestTotal - effectiveOffer).toFixed(2); // positive = favorable for sender (getting more value)
  const base = Math.max(offerTotal, requestTotal, 1);
  const diffPct = Math.round((diff / base) * 100);
  let verdict = 'Fair';
  if (diff > Math.max(2, base * 0.08)) verdict = 'In Your Favor';
  else if (diff < -Math.max(2, base * 0.08)) verdict = 'Short';
  return { offerTotal, requestTotal, effectiveOffer, diff, diffPct, verdict };
}

/**
 * Parses routing tokens:
 *  - 'collection'
 *  - 'binder:<name>'
 *  - 'deck:<id>'
 *  - 'atlas_pool'
 *  - 'atlas_core:<id>'
 */
export function parseRoute(route = 'collection') {
  const raw = String(route || 'collection');
  if (raw.startsWith('binder:')) return { kind: 'binder', value: raw.slice('binder:'.length) };
  if (raw.startsWith('deck:')) return { kind: 'deck', value: raw.slice('deck:'.length) };
  if (raw.startsWith('atlas_core:')) return { kind: 'atlas_core', value: raw.slice('atlas_core:'.length) };
  if (raw === 'atlas_pool') return { kind: 'atlas_pool', value: '' };
  return { kind: 'collection', value: '' };
}

/**
 * Pure vault transfer executor. Returns updated copies of
 * { collection, decks, binders, atlasPool, atlasDecks, warnings }
 * without mutating any input arrays.
 */
export function applyTradeTransferToVault({
  collection = [],
  decks = [],
  binders = [],
  atlasPool = [],
  atlasDecks = [],
  giveCards = [],
  receiveCards = [],
  sendFrom = 'collection',
  deckEmptyAction = 'missing', // 'missing' | 'proxy' | 'remove'
  receiveTo = 'collection',
  proposalId = 'trade',
}) {
  const nextCollection = collection.map((e) => ({ ...e }));
  const nextDecks = decks.map((d) => ({ ...d, cards: (d.cards || []).map((c) => ({ ...c })) }));
  const nextBinders = binders.map((b) => ({ ...b }));
  const nextAtlasPool = atlasPool.map((p) => ({ ...p }));
  const nextAtlasDecks = atlasDecks.map((d) => ({
    ...d,
    coreCards: (d.coreCards || []).map((c) => ({ ...c })),
    poolCards: (d.poolCards || []).map((c) => (typeof c === 'string' ? c : { ...c })),
  }));
  const warnings = [];

  const ensureBinder = (name) => {
    const clean = String(name || 'Main Case').trim() || 'Main Case';
    if (!nextBinders.some((b) => b.name.toLowerCase() === clean.toLowerCase())) {
      nextBinders.push({
        id: `binder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        description: 'Created from trade transfer',
        color: '#d8a962',
        tradable: false,
      });
    }
    return nextBinders.find((b) => b.name.toLowerCase() === clean.toLowerCase())?.name || clean;
  };

  const fromRoute = parseRoute(sendFrom);
  const toRoute = parseRoute(receiveTo);
  const defaultDestBinder = nextBinders[0]?.name || 'Main Case';

  // 1. SUBTRACT OUTBOUND (GIVE) CARDS
  for (const card of giveCards || []) {
    const name = String(card.n || card.name || '').trim();
    if (!name) continue;
    let remaining = Math.max(1, Number(card.q ?? card.qty ?? 1) || 1);
    const low = name.toLowerCase();
    const wantFoil = Boolean(card.f ?? card.foil);

    // Check Atlas Global Pool warning
    if (nextAtlasPool.some((p) => String(p.name || '').toLowerCase() === low)) {
      warnings.push(`${name} is tracked inside your Atlas Global Pool — review your pool slot.`);
    }

    // Score collection matches: prefer specified binder, then matching foil, then tradable binder
    const matchOrder = nextCollection
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => String(entry.name || '').toLowerCase() === low)
      .sort((a, b) => {
        const score = (e) => {
          let s = 0;
          if (fromRoute.kind === 'binder' && e.binder?.toLowerCase() === fromRoute.value.toLowerCase()) s += 100;
          if (Boolean(e.foil) === wantFoil) s += 20;
          if (e.binder?.toLowerCase().includes('trade')) s += 5;
          return s;
        };
        return score(b.entry) - score(a.entry);
      });

    for (const { idx } of matchOrder) {
      if (remaining <= 0) break;
      const entry = nextCollection[idx];
      const take = Math.min(remaining, Number(entry.qty) || 1);
      entry.qty = (Number(entry.qty) || 1) - take;
      remaining -= take;
    }

    // Remove depleted rows
    for (let i = nextCollection.length - 1; i >= 0; i--) {
      if ((Number(nextCollection[i].qty) || 0) <= 0) nextCollection.splice(i, 1);
    }

    // If pulled from a specific deck, update that deck slot according to deckEmptyAction
    if (fromRoute.kind === 'deck' && fromRoute.value) {
      const targetDeck = nextDecks.find((d) => d.id === fromRoute.value);
      if (targetDeck) {
        const cIdx = targetDeck.cards.findIndex((c) => String(c.name || '').toLowerCase() === low);
        if (cIdx >= 0) {
          const dc = targetDeck.cards[cIdx];
          if (deckEmptyAction === 'proxy') {
            targetDeck.cards[cIdx] = { ...dc, proxy: true };
          } else if (deckEmptyAction === 'remove') {
            const dec = Math.max(1, Number(card.q ?? card.qty ?? 1) || 1);
            if ((Number(dc.qty) || 1) > dec) {
              targetDeck.cards[cIdx] = { ...dc, qty: dc.qty - dec };
            } else {
              targetDeck.cards.splice(cIdx, 1);
            }
          }
          // 'missing' leaves card inside deck list so Buy List flags it as missing automatically
        }
      }
    }
  }

  // 2. ADD INBOUND (RECEIVE) CARDS
  const targetBinderName =
    toRoute.kind === 'binder'
      ? ensureBinder(toRoute.value)
      : toRoute.kind === 'atlas_pool'
      ? ensureBinder('Atlas Pool')
      : defaultDestBinder;

  for (const card of receiveCards || []) {
    const name = String(card.n || card.name || '').trim();
    if (!name) continue;
    const qty = Math.max(1, Number(card.q ?? card.qty ?? 1) || 1);
    const foil = Boolean(card.f ?? card.foil);
    const condition = card.c || card.condition || 'NM';
    const set = card.set || '';
    const collectorNumber = card.collectorNumber || '';
    const low = name.toLowerCase();

    const existing = nextCollection.find(
      (e) =>
        String(e.name || '').toLowerCase() === low &&
        Boolean(e.foil) === foil &&
        (e.condition || 'NM') === condition &&
        (e.binder || '') === targetBinderName &&
        (e.set || '') === set &&
        (e.collectorNumber || '') === collectorNumber
    );
    if (existing) {
      existing.qty = (Number(existing.qty) || 1) + qty;
    } else {
      nextCollection.push({
        id: `tr-${proposalId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        qty,
        foil,
        condition,
        binder: targetBinderName,
        set: set || undefined,
        collectorNumber: collectorNumber || undefined,
        favorite: false,
      });
    }

    if (toRoute.kind === 'deck' && toRoute.value) {
      const targetDeck = nextDecks.find((d) => d.id === toRoute.value);
      if (targetDeck) {
        const dc = targetDeck.cards.find((c) => String(c.name || '').toLowerCase() === low);
        if (dc) {
          dc.proxy = false;
        } else {
          targetDeck.cards.push({ name, qty, board: 'main', proxy: false });
        }
      }
    } else if (toRoute.kind === 'atlas_pool') {
      if (!nextAtlasPool.some((p) => String(p.name || '').toLowerCase() === low)) {
        const nextNum = nextAtlasPool.length + 1;
        nextAtlasPool.push({
          id: `ap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          qty: 1,
          foil,
          finish: foil ? 'foil' : 'nonfoil',
          ...(set ? { set, collectorNumber } : {}),
          category: 'flex',
          slotCode: `A-${String(nextNum).padStart(2, '0')}`,
          notes: 'Added via trade',
        });
      }
    } else if (toRoute.kind === 'atlas_core' && toRoute.value) {
      const aDeck = nextAtlasDecks.find((d) => d.id === toRoute.value);
      if (aDeck) {
        const existingCore = aDeck.coreCards.find((c) => String(c.name || '').toLowerCase() === low);
        if (existingCore) existingCore.qty = (Number(existingCore.qty) || 1) + qty;
        else aDeck.coreCards.push({ name, qty, board: 'main' });
      }
    }
  }

  return {
    collection: nextCollection,
    decks: nextDecks,
    binders: nextBinders,
    atlasPool: nextAtlasPool,
    atlasDecks: nextAtlasDecks,
    warnings,
  };
}
