// Pure URL-safe base64 encode/decode helpers for shareable #trade=... links.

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

export function decodeTradePayload(hash) {
  try {
    if (!hash || !hash.startsWith('#trade=')) return null;
    const raw = hash.slice('#trade='.length);
    if (raw.length > 200_000) return null;
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    const safeItems = parsed.items
      .filter((it) => it && typeof it.n === 'string' && it.n.trim().length > 0)
      .slice(0, 120)
      .map((it) => ({
        n: it.n.trim().slice(0, 140),
        q: Math.min(99, Math.max(1, parseInt(it.q, 10) || 1)),
        f: it.f ? 1 : 0,
        c: ['NM', 'LP', 'MP', 'HP', 'DMG'].includes(it.c) ? it.c : 'NM',
        b: typeof it.b === 'string' ? it.b.slice(0, 48) : 'Trade Binder',
      }));
    return {
      title: typeof parsed.title === 'string' ? parsed.title.slice(0, 80) : 'Trades & Singles',
      handle: typeof parsed.handle === 'string' ? parsed.handle.slice(0, 40) : '@collector',
      note: typeof parsed.note === 'string' ? parsed.note.slice(0, 320) : '',
      ratePct: Math.min(200, Math.max(10, Number(parsed.ratePct) || 90)),
      items: safeItems,
    };
  } catch {
    return null;
  }
}
