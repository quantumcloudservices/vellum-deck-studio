// Lightweight PvP session sync using the local Vite /__pvp relay
// (shared across HTTP localhost:5173 and HTTPS iPhone LAN :5174 via .pvp-rooms/)
// plus BroadcastChannel for instant zero-latency same-browser tab sync.

const PLAYER_ID_KEY = 'sigil_pvp_player_id';
const PLAYER_TOKEN_KEY = 'sigil_pvp_player_token';
const PLAYER_NAME_KEY = 'sigil_pvp_player_name';
const RELAY_URL_KEY = 'sigil_pvp_relay_url';

export function getOrCreatePlayerToken() {
  try {
    let tok = localStorage.getItem(PLAYER_TOKEN_KEY);
    if (!tok) {
      tok =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `tok-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(PLAYER_TOKEN_KEY, tok);
    }
    return tok;
  } catch {
    return `tok-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function getRelayBaseUrl() {
  try {
    const saved = (localStorage.getItem(RELAY_URL_KEY) || '').trim().replace(/\/+$/, '');
    if (saved) return saved;
  } catch {
    // ignore
  }
  try {
    const envUrl = (import.meta.env?.VITE_PVP_RELAY_URL || '').trim().replace(/\/+$/, '');
    return envUrl;
  } catch {
    return '';
  }
}

export function setRelayBaseUrl(url) {
  try {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    if (!clean) {
      localStorage.removeItem(RELAY_URL_KEY);
      return '';
    }
    const u = new URL(clean);
    const isLocalDev = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocalDev)) {
      throw new Error('Relay URL must use https:// (or http:// on local LAN).');
    }
    const safe = `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
    localStorage.setItem(RELAY_URL_KEY, safe);
    return safe;
  } catch {
    return '';
  }
}

function pvpEndpoint(sessionId) {
  const base = getRelayBaseUrl();
  return `${base}/__pvp/room?id=${encodeURIComponent(sessionId)}`;
}

export function getInviteLink(sessionId) {
  if (typeof window === 'undefined') return `#pvp=${sessionId}`;
  const clean = normalizeSessionId(sessionId);
  return `${window.location.origin}${window.location.pathname}#pvp=${clean}`;
}

export function parseInviteHash(hash = '') {
  const m = String(hash || '').match(/#pvp=([A-Za-z0-9-]{3,12})/);
  return m ? normalizeSessionId(m[1]) : '';
}

export function getLocalPlayerId() {
  try {
    let id = localStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = `pl-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return `pl-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getSavedPlayerName() {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) || 'Planeswalker';
  } catch {
    return 'Planeswalker';
  }
}

export function savePlayerName(name) {
  try {
    localStorage.setItem(PLAYER_NAME_KEY, String(name || '').trim() || 'Planeswalker');
  } catch {
    // ignore
  }
}

export function generateSessionId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 3; i++) part1 += chars[Math.floor(Math.random() * chars.length)];
  for (let i = 0; i < 3; i++) part2 += chars[Math.floor(Math.random() * chars.length)];
  return `${part1}-${part2}`;
}

export function normalizeSessionId(raw = '') {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

export function serializePublicPlayerState({
  playerId,
  playerName,
  deckName,
  deckFormat,
  deckColors = [],
  player,
  turn,
  lastAction = '',
  attackers = [],
}) {
  return {
    playerId,
    playerName,
    deckName,
    deckFormat,
    deckColors,
    life: player.life,
    poison: player.poison || 0,
    cmdrDamageTaken: player.cmdrDamageTaken || 0,
    turn,
    handCount: player.hand.length,
    libraryCount: player.library.length,
    battlefield: player.battlefield.map((c) => ({
      uid: c.uid,
      name: c.name,
      typeLine: c.typeLine || '',
      isLand: Boolean(c.isLand),
      tapped: Boolean(c.tapped),
      summoningSick: Boolean(c.summoningSick),
      fromCmdr: Boolean(c.fromCmdr),
      attachedTo: c.attachedTo || null,
      counters: c.counters || 0,
      crewed: Boolean(c.crewed),
      flipped: Boolean(c.flipped),
      isToken: Boolean(c.isToken),
      isTokenCopy: Boolean(c.isTokenCopy),
      tokenStats: c.tokenStats || null,
      copyOverrides: c.copyOverrides || null,
      phasedOut: Boolean(c.phasedOut),
      goaded: Boolean(c.goaded),
      cantBlock: Boolean(c.cantBlock),
      chosenValue: c.chosenValue || null,
      keywordCounters: Array.isArray(c.keywordCounters) ? c.keywordCounters : [],
    })),
    graveyard: player.graveyard.map((c) => ({ uid: c.uid, name: c.name })),
    exile: player.exile.map((c) => ({ uid: c.uid, name: c.name })),
    commandZone: player.commandZone.map((c) => ({ uid: c.uid, name: c.name })),
    cmdrTax: player.cmdrTax || 0,
    attackers: attackers.map((c) => ({ uid: c.uid, name: c.name, tokenStats: c.tokenStats || null })),
    lastAction,
    updatedAt: Date.now(),
  };
}

export async function pushPvpState(sessionId, snapshot) {
  const id = normalizeSessionId(sessionId);
  if (!id || !snapshot?.playerId) return null;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(`sigil_pvp_${id}`);
      ch.postMessage({ type: 'state', snapshot });
      ch.close();
    }
  } catch {
    // ignore
  }

  try {
    const res = await fetch(pvpEndpoint(id), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot, playerToken: getOrCreatePlayerToken() }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function sendPvpAction(sessionId, playerId, action, extra = {}) {
  const id = normalizeSessionId(sessionId);
  if (!id || !playerId || !action) return null;

  try {
    const res = await fetch(pvpEndpoint(id), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, action, playerToken: getOrCreatePlayerToken(), ...extra }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    try {
      if (typeof BroadcastChannel !== 'undefined' && data?.game) {
        const ch = new BroadcastChannel(`sigil_pvp_${id}`);
        ch.postMessage({ type: 'game', game: data.game });
        ch.close();
      }
    } catch {
      // ignore
    }
    return data;
  } catch {
    return null;
  }
}

export async function fetchPvpRoom(sessionId) {
  const id = normalizeSessionId(sessionId);
  if (!id) return null;
  try {
    const res = await fetch(pvpEndpoint(id), {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function savePvpRules(sessionId, rules, playerId = null) {
  const id = normalizeSessionId(sessionId);
  if (!id || !rules) return null;
  try {
    const res = await fetch(pvpEndpoint(id), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, rules, playerToken: getOrCreatePlayerToken() }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function checkPvpRoomExists(sessionId) {
  const id = normalizeSessionId(sessionId);
  if (!id) return { exists: false, playerCount: 0, error: 'Enter a valid Session ID.' };
  const room = await fetchPvpRoom(id);
  if (!room) {
    return {
      exists: false,
      playerCount: 0,
      error: 'Could not reach the local game relay. Check your Wi-Fi connection.',
    };
  }
  const activeCount = room.playerCount ?? Object.keys(room.players || {}).length;
  if (!room.exists && activeCount === 0) {
    return {
      exists: false,
      playerCount: 0,
      error: `No active session found for "${id}". Check the code or click Create Session.`,
    };
  }
  return {
    exists: true,
    playerCount: activeCount,
    players: room.players || {},
    game: room.game || null,
    rules: room.rules || null,
  };
}
