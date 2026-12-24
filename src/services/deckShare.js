// Compact URL-safe read-only deck sharing codec (#deck=...) for Vellum Deck Studio.
// Zero backend required — works on GitHub Pages, offline links, and mobile.

export function encodeDeckPayload(deck) {
  if (!deck || !Array.isArray(deck.cards)) return '';
  try {
    const compact = {
      n: String(deck.name || 'Shared Deck').slice(0, 80),
      s: String(deck.subtitle || '').slice(0, 120),
      f: String(deck.format || 'Commander').slice(0, 24),
      c: Array.isArray(deck.colors) ? deck.colors.slice(0, 5) : [],
      m: deck.commander ? String(deck.commander).slice(0, 120) : null,
      k: deck.cards.slice(0, 150).map((it) => [
        String(it.name || '').slice(0, 140),
        Math.min(99, Math.max(1, parseInt(it.qty, 10) || 1)),
        it.board === 'commander' ? 'c' : it.board === 'sideboard' ? 's' : 'm',
      ]),
    };
    const json = JSON.stringify(compact);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function decodeDeckPayload(hash = '') {
  try {
    if (!hash || !hash.startsWith('#deck=')) return null;
    let raw = hash.slice('#deck='.length);
    if (!raw || raw.length > 200_000) return null;
    raw = raw.replace(/-/g, '+').replace(/_/g, '/');
    while (raw.length % 4) raw += '=';
    const bin = atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const p = JSON.parse(new TextDecoder().decode(bytes));
    if (!p || typeof p !== 'object' || !Array.isArray(p.k)) return null;
    const cards = p.k
      .filter((row) => Array.isArray(row) && typeof row[0] === 'string' && row[0].trim())
      .slice(0, 150)
      .map(([name, qty, b]) => ({
        name: name.trim().slice(0, 140),
        qty: Math.min(99, Math.max(1, parseInt(qty, 10) || 1)),
        board: b === 'c' ? 'commander' : b === 's' ? 'sideboard' : 'main',
        proxy: false,
      }));
    if (!cards.length) return null;
    const colors = Array.isArray(p.c)
      ? p.c.filter((x) => ['W', 'U', 'B', 'R', 'G', 'C'].includes(x)).slice(0, 5)
      : [];
    return {
      id: `shared-deck-${Date.now()}`,
      name: typeof p.n === 'string' ? p.n.slice(0, 80) : 'Shared Deck',
      subtitle: typeof p.s === 'string' ? p.s.slice(0, 120) : 'Shared via Vellum link',
      format: ['Commander', 'Modern', 'Standard', 'Pioneer'].includes(p.f) ? p.f : 'Commander',
      commander: typeof p.m === 'string' && p.m.trim() ? p.m.trim().slice(0, 120) : null,
      coverCard: typeof p.m === 'string' && p.m.trim() ? p.m.trim().slice(0, 120) : cards[0]?.name || null,
      colors,
      cards,
      isShared: true,
    };
  } catch {
    return null;
  }
}

export function getSharedDeckUrl(deck) {
  const token = encodeDeckPayload(deck);
  if (!token || typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}#deck=${token}`;
}
