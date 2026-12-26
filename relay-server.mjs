// Standalone zero-dependency PvP room relay server for playing Sigil across the internet.
// Deploy anywhere Node 18+ runs (Render, Railway, Fly.io, VPS, etc.) in seconds:
//   node relay-server.mjs
// Environment: PORT (defaults to 8787), CORS_ORIGIN (comma-separated origins, or '*' for open dev).

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

const PORT = Number(process.env.PORT || 8787);
const CORS_ORIGINS = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ROOM_TTL_MS = 1000 * 60 * 60 * 4; // 4 hours idle TTL
const PLAYER_TTL_MS = 1000 * 60 * 30; // 30 minutes inactive TTL
const MAX_ROOMS = 250;
const MAX_BODY_BYTES = 500_000;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);
const WIN_RESERVED_IDS = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/;
const VALID_PLAYER_ID = /^[A-Za-z0-9_-]{3,48}$/;

// Bounded free neural TTS cache & rate limiter (edge-tts)
const TTS_CACHE_DIR = path.join(os.tmpdir(), 'vellum-caster-cache');
const TTS_CACHE_MAX = 120;
const TTS_MAX_CONCURRENT = 2;
const TTS_RATE_PER_MIN = 20;
const TTS_VOICES = new Set([
  'en-US-AndrewMultilingualNeural',
  'en-US-BrianMultilingualNeural',
  'en-US-GuyNeural',
  'en-US-ChristopherNeural',
  'en-US-RogerNeural',
  'en-US-EricNeural',
  'en-US-AriaNeural',
  'en-US-AvaMultilingualNeural',
  'en-GB-RyanNeural',
]);
const OPENAI_VOICES = new Set(['onyx', 'echo', 'ash', 'alloy', 'verse', 'ballad', 'sage', 'fable', 'coral', 'nova', 'shimmer']);
const ttsRateHits = new Map(); // ip -> timestamps[]
const ttsCacheOrder = []; // LRU cache keys
const ttsInflight = new Map();
let activeTtsJobs = 0;

function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeSnapshot(raw, pid) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  const strFields = [
    ['playerName', 48],
    ['deckName', 80],
    ['format', 24],
    ['lastAction', 240],
    ['commander', 120],
  ];
  for (const [k, max] of strFields) {
    if (typeof raw[k] === 'string') out[k] = raw[k].slice(0, max);
  }
  const numFields = ['life', 'turn', 'handCount', 'libraryCount', 'graveyardCount', 'exileCount', 'poison', 'commanderTax', 'cmdrDamageTaken'];
  for (const k of numFields) {
    if (Number.isFinite(Number(raw[k]))) out[k] = Number(raw[k]);
  }
  if (Array.isArray(raw.deckColors)) out.deckColors = raw.deckColors.slice(0, 5).map((c) => String(c).slice(0, 4));
  if (typeof raw.actionSeq === 'number') out.actionSeq = raw.actionSeq;
  if (typeof raw.isReady === 'boolean') out.isReady = raw.isReady;
  const capArr = (arr, limit = 60) => (Array.isArray(arr) ? arr.slice(0, limit) : []);
  if (raw.battlefield) out.battlefield = capArr(raw.battlefield, 80);
  if (raw.graveyard) out.graveyard = capArr(raw.graveyard, 80);
  if (raw.exile) out.exile = capArr(raw.exile, 80);
  if (raw.commandZone) out.commandZone = capArr(raw.commandZone, 10);
  out.playerId = pid;
  out.updatedAt = Date.now();
  return out;
}

function allowTtsIp(ip) {
  const now = Date.now();
  if (ttsRateHits.size > 500) {
    for (const [k, arr] of ttsRateHits.entries()) {
      const fresh = arr.filter((t) => now - t < 60_000);
      if (fresh.length === 0) ttsRateHits.delete(k);
      else ttsRateHits.set(k, fresh);
    }
  }
  const hits = (ttsRateHits.get(ip) || []).filter((t) => now - t < 60_000);
  if (hits.length >= TTS_RATE_PER_MIN) return false;
  hits.push(now);
  ttsRateHits.set(ip, hits);
  return true;
}

function getSentimentPacing(sentiment = 'neutral') {
  switch (sentiment) {
    case 'hype':
    case 'victory':
      return { rate: '+14%', pitch: '+6Hz' };
    case 'entrance':
      return { rate: '+4%', pitch: '-4Hz' };
    case 'dramatic':
    case 'defeat':
      return { rate: '-8%', pitch: '-6Hz' };
    default:
      return { rate: '+2%', pitch: '+0Hz' };
  }
}

function rememberTtsFile(key) {
  const idx = ttsCacheOrder.indexOf(key);
  if (idx >= 0) ttsCacheOrder.splice(idx, 1);
  ttsCacheOrder.push(key);
  while (ttsCacheOrder.length > TTS_CACHE_MAX) {
    const oldest = ttsCacheOrder.shift();
    try {
      fs.unlinkSync(path.join(TTS_CACHE_DIR, `${oldest}.mp3`));
    } catch {
      // ignore
    }
  }
}

function isSafePlayerId(id) {
  return typeof id === 'string' && VALID_PLAYER_ID.test(id) && !RESERVED_KEYS.has(id);
}

const rooms = new Map();

function prune() {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    for (const [pid, p] of Object.entries(room.players || {})) {
      if (!p?.updatedAt || now - p.updatedAt > PLAYER_TTL_MS) {
        delete room.players[pid];
      }
    }
    if (Object.keys(room.players).length === 0 && now - (room.updatedAt || now) > ROOM_TTL_MS) {
      rooms.delete(id);
    }
  }
}
setInterval(prune, 1000 * 60 * 5).unref();

function getCorsHeaders(req) {
  const origin = String(req.headers.origin || '');
  let allow = '';
  if (CORS_ORIGINS.includes('*')) {
    allow = '*';
  } else if (origin && CORS_ORIGINS.includes(origin)) {
    allow = origin;
  } else if (
    origin &&
    /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin)
  ) {
    allow = origin;
  }
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (allow) headers['Access-Control-Allow-Origin'] = allow;
  return headers;
}

function sendJson(req, res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    ...getCorsHeaders(req),
  });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, getCorsHeaders(req));
    res.end();
    return;
  }

  let url;
  try {
    url = new URL(req.url || '/', `http://localhost:${PORT}`);
  } catch {
    sendJson(req, res, 400, { ok: false, error: 'Malformed URL' });
    return;
  }
  if (url.pathname === '/health' || url.pathname === '/') {
    sendJson(req, res, 200, {
      ok: true,
      service: 'vellum-pvp-caster-relay',
      activeRooms: rooms.size,
      ttsAvailable: true,
    });
    return;
  }

  // Optional rate-limited free Neural Voice Caster TTS endpoint (edge-tts)
  if (url.pathname === '/__caster/tts' && req.method === 'POST') {
    const ip = String(req.socket.remoteAddress || 'anon').trim();
    if (!allowTtsIp(ip)) {
      sendJson(req, res, 429, { ok: false, error: 'TTS rate limit reached (20 req/min)' });
      return;
    }
    const chunks = [];
    let byteLen = 0;
    let tooLarge = false;
    req.on('data', (c) => {
      byteLen += c.length;
      if (byteLen > 8192) {
        tooLarge = true;
        chunks.length = 0;
        sendJson(req, res, 413, { ok: false, error: 'TTS payload too large' });
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', async () => {
      if (tooLarge || res.writableEnded) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const text = String(body.text || '').trim().slice(0, 280);
        const sentiment = String(body.sentiment || 'neutral');
        const engine = String(body.engine || 'local');
        if (!text) {
          sendJson(req, res, 400, { ok: false, error: 'Empty text' });
          return;
        }
        // Reject paid BYO engine requests on the shared public relay — clients call providers directly
        if (engine === 'openai' || engine === 'elevenlabs') {
          sendJson(req, res, 400, { ok: false, error: 'Paid TTS engines run directly from the browser; relay serves Free Neural only.' });
          return;
        }
        const voice = TTS_VOICES.has(body.voice) ? body.voice : 'en-US-AndrewMultilingualNeural';
        const pacing = getSentimentPacing(sentiment);
        const key = crypto.createHash('sha1').update(`${voice}|${pacing.rate}|${pacing.pitch}|${text}`).digest('hex');
        fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
        const mp3Path = path.join(TTS_CACHE_DIR, `${key}.mp3`);
        const sendCached = () => {
          rememberTtsFile(key);
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400', ...getCorsHeaders(req) });
          fs.createReadStream(mp3Path).pipe(res);
        };
        if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 256) {
          sendCached();
          return;
        }
        if (ttsInflight.has(key)) {
          ttsInflight.get(key).then(sendCached).catch(() => sendJson(req, res, 503, { ok: false, error: 'TTS failed' }));
          return;
        }
        if (activeTtsJobs >= TTS_MAX_CONCURRENT) {
          sendJson(req, res, 503, { ok: false, error: 'Voice relay busy — try again shortly' });
          return;
        }
        activeTtsJobs += 1;
        const tmpPath = `${mp3Path}.${process.pid}.${Date.now()}.tmp`;
        const pyScript = `
import sys, asyncio, edge_tts
text, rate, pitch, out_path, voice = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]
async def main():
  comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
  await comm.save(out_path)
asyncio.run(main())
`;
        const pyBin = process.platform === 'win32' ? 'python' : 'python3';
        const job = new Promise((resolve, reject) => {
          execFile(pyBin, ['-c', pyScript, text, pacing.rate, pacing.pitch, tmpPath, voice], { timeout: 20000, windowsHide: true }, (err) => {
            if (err || !fs.existsSync(tmpPath) || fs.statSync(tmpPath).size < 256) {
              try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
              reject(err || new Error('Empty audio'));
              return;
            }
            try { fs.renameSync(tmpPath, mp3Path); } catch { reject(new Error('Rename failed')); return; }
            resolve();
          });
        }).finally(() => {
          activeTtsJobs = Math.max(0, activeTtsJobs - 1);
          ttsInflight.delete(key);
        });
        ttsInflight.set(key, job);
        job.then(sendCached).catch(() => sendJson(req, res, 503, { ok: false, error: 'Neural TTS unavailable on host' }));
      } catch {
        sendJson(req, res, 400, { ok: false, error: 'Invalid TTS payload' });
      }
    });
    return;
  }

  if (url.pathname !== '/__pvp/room') {
    sendJson(req, res, 404, { ok: false, error: 'Not Found' });
    return;
  }

  const rawId = (url.searchParams.get('id') || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
  if (!rawId || WIN_RESERVED_IDS.test(rawId)) {
    sendJson(req, res, 400, { ok: false, error: 'Invalid session id' });
    return;
  }

  if (req.method === 'GET') {
    const room = rooms.get(rawId);
    if (!room) {
      sendJson(req, res, 200, { ok: true, exists: false, playerCount: 0, id: rawId, players: {}, game: null, rules: null });
      return;
    }
    const now = Date.now();
    for (const [pid, p] of Object.entries(room.players || {})) {
      if (!p?.updatedAt || now - p.updatedAt > PLAYER_TTL_MS) delete room.players[pid];
    }
    const playerCount = Object.keys(room.players).length;
    sendJson(req, res, 200, {
      ok: true,
      exists: playerCount > 0,
      playerCount,
      id: rawId,
      players: room.players,
      game: room.game || null,
      rules: room.rules || null,
    });
    return;
  }

  if (req.method === 'POST') {
    const chunks = [];
    let byteLen = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      byteLen += chunk.length;
      if (byteLen > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        sendJson(req, res, 413, { ok: false, error: 'Payload too large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge || res.writableEnded) return;
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        const payload = JSON.parse(body || '{}');
        let room = rooms.get(rawId);
        if (!room) {
          if (rooms.size >= MAX_ROOMS) {
            prune();
            if (rooms.size >= MAX_ROOMS) {
              sendJson(req, res, 503, { ok: false, error: 'Server room capacity reached' });
              return;
            }
          }
          room = {
            id: rawId,
            players: Object.create(null),
            tokens: Object.create(null), // playerId -> secret token preventing spoofing
            game: null,
            rules: null,
            updatedAt: Date.now(),
          };
          rooms.set(rawId, room);
        }
        room.updatedAt = Date.now();
        const clientToken = typeof payload.playerToken === 'string' ? payload.playerToken.slice(0, 80) : '';
        const verifyOrBindToken = (pid) => {
          if (!clientToken) return false;
          if (!room.tokens[pid]) {
            room.tokens[pid] = clientToken;
            return true;
          }
          return tokensMatch(room.tokens[pid], clientToken);
        };

        const maxAllowed = room.rules?.maxPlayers || 4;
        if (payload.snapshot?.playerId && isSafePlayerId(payload.snapshot.playerId)) {
          const pid = payload.snapshot.playerId;
          if (!verifyOrBindToken(pid)) {
            sendJson(req, res, 403, { ok: false, error: 'Invalid or missing player token' });
            return;
          }
          if (room.players[pid] || Object.keys(room.players).length < maxAllowed) {
            room.players[pid] = sanitizeSnapshot(payload.snapshot, pid);
          }
        } else if (payload.playerId && isSafePlayerId(payload.playerId) && !payload.action && !payload.rules) {
          const pid = payload.playerId;
          if (!verifyOrBindToken(pid)) {
            sendJson(req, res, 403, { ok: false, error: 'Invalid or missing player token' });
            return;
          }
          if (room.players[pid] || Object.keys(room.players).length < maxAllowed) {
            const { playerToken: _dropTok, ...safeFields } = payload;
            void _dropTok;
            room.players[pid] = sanitizeSnapshot(safeFields, pid);
          }
        }

        if (payload.rules && typeof payload.rules === 'object') {
          const hostId = room.game?.hostId;
          if (hostId && (!clientToken || !tokensMatch(room.tokens[hostId], clientToken))) {
            sendJson(req, res, 403, { ok: false, error: 'Only the room host can update rules' });
            return;
          }
          const { bracket: _omit, ...cleanRules } = payload.rules;
          void _omit;
          const mp = [2, 3, 4].includes(Number(cleanRules.maxPlayers)) ? Number(cleanRules.maxPlayers) : 2;
          const life = Math.min(200, Math.max(1, Number(cleanRules.startingLife) || 40));
          room.rules = {
            format: typeof cleanRules.format === 'string' ? cleanRules.format.slice(0, 24) : 'Commander',
            startingLife: life,
            maxPlayers: mp,
            strictRules: cleanRules.strictRules !== false,
            casterOn: Boolean(cleanRules.casterOn),
            arenaTheme: cleanRules.arenaTheme === 'light' ? 'light' : 'dark',
            creatorName: typeof cleanRules.creatorName === 'string' ? cleanRules.creatorName.slice(0, 40) : 'Host',
            updatedAt: Date.now(),
          };
        }

        const pids = Object.keys(room.players);
        if (!room.game && pids.length > 0) {
          room.game = {
            seq: 1,
            turn: 1,
            hostId: pids[0],
            activePlayerId: pids[0],
            playerOrder: [...pids],
            phase: 'main',
            attackers: [],
            defenderId: null,
            lastEvent: 'Match initialized',
            updatedAt: Date.now(),
          };
        }

        if (payload.action && room.game && isSafePlayerId(payload.playerId)) {
          const actorId = payload.playerId;
          if (!verifyOrBindToken(actorId)) {
            sendJson(req, res, 403, { ok: false, error: 'Invalid player token' });
            return;
          }
          const g = room.game;
          const order = (g.playerOrder || []).filter((id) => room.players[id]);
          for (const id of pids) {
            if (!order.includes(id)) order.push(id);
          }
          g.playerOrder = order;
          const actorIdx = order.indexOf(actorId);
          const nextId = order.length > 1 ? order[(Math.max(0, actorIdx) + 1) % order.length] : actorId;
          const defaultTarget = order.find((id) => id !== actorId) || actorId;

          if (payload.action === 'pass_turn' && g.activePlayerId === actorId && g.phase === 'main') {
            if (order.length <= 1) {
              g.lastEvent = 'Waiting for opponents to join';
            } else {
              g.turn += 1;
              g.activePlayerId = nextId;
              g.phase = 'main';
              g.attackers = [];
              g.defenderId = null;
              g.seq += 1;
              g.lastEvent = `${room.players[actorId]?.playerName || 'Player'} passed to ${room.players[nextId]?.playerName || 'Next Player'}`;
              g.updatedAt = Date.now();
            }
          } else if (payload.action === 'declare_attack' && g.activePlayerId === actorId && g.phase === 'main') {
            const chosenDef =
              isSafePlayerId(payload.defenderId) && room.players[payload.defenderId] && payload.defenderId !== actorId
                ? payload.defenderId
                : defaultTarget;
            g.phase = 'combat_block';
            g.attackers = Array.isArray(payload.attackers) ? payload.attackers.slice(0, 40) : [];
            g.defenderId = chosenDef;
            g.seq += 1;
            g.lastEvent = `${room.players[actorId]?.playerName || 'Player'} attacks ${room.players[chosenDef]?.playerName || 'Opponent'}!`;
            g.updatedAt = Date.now();
          } else if (payload.action === 'resolve_combat' && (g.defenderId === actorId || !room.players[g.defenderId]) && g.phase === 'combat_block') {
            g.phase = 'main';
            g.attackers = [];
            g.defenderId = null;
            g.seq += 1;
            g.lastEvent = typeof payload.summary === 'string' ? payload.summary.slice(0, 240) : 'Combat resolved';
            g.updatedAt = Date.now();
          } else if (payload.action === 'reset_game' && order.includes(actorId)) {
            if (g.hostId && room.players[g.hostId] && g.hostId !== actorId) {
              sendJson(req, res, 403, { ok: false, error: 'Only the room host can reset the match' });
              return;
            }
            g.turn = 1;
            g.activePlayerId = g.hostId && room.players[g.hostId] ? g.hostId : order[0];
            g.phase = 'main';
            g.attackers = [];
            g.defenderId = null;
            g.seq += 1;
            g.lastEvent = 'Game reset';
            g.updatedAt = Date.now();
          }
        }

        sendJson(req, res, 200, { ok: true, id: rawId, players: room.players, game: room.game, rules: room.rules });
      } catch {
        sendJson(req, res, 400, { ok: false, error: 'Invalid request payload' });
      }
    });
    return;
  }

  sendJson(req, res, 405, { ok: false, error: 'Method Not Allowed' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Vellum PvP & Caster Relay listening on http://0.0.0.0:${PORT}`);
});
