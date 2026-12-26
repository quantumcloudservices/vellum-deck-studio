import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

const useHttps = process.env.SIGIL_HTTPS === '1';
const SAFE_KEY_RX = /^[A-Za-z0-9_-]{3,48}$/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);
const WIN_RESERVED_IDS = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/;
const isSafePlayerId = (id) => typeof id === 'string' && SAFE_KEY_RX.test(id) && !RESERVED_KEYS.has(id);
const isAllowedDevOrigin = (origin) =>
  !origin || /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin);
const OPENAI_VOICES = new Set(['onyx', 'echo', 'ash', 'alloy', 'verse', 'ballad', 'sage', 'fable', 'coral', 'nova', 'shimmer']);
const isLoopbackAddr = (addr = '') =>
  addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
const tokensMatch = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

function sigilScanDebugPlugin() {
  return {
    name: 'sigil-scan-debug',
    configureServer(server) {
      server.middlewares.use('/__scan-log', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 5_000_000) req.destroy();
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body);
            const dir = path.resolve(process.cwd(), '.scan-debug');
            fs.mkdirSync(dir, { recursive: true });

            if (payload.titleCrop?.startsWith('data:image/png;base64,')) {
              fs.writeFileSync(
                path.join(dir, 'last-title.png'),
                Buffer.from(payload.titleCrop.split(',')[1], 'base64')
              );
            }
            if (payload.footerCrop?.startsWith('data:image/png;base64,')) {
              fs.writeFileSync(
                path.join(dir, 'last-footer.png'),
                Buffer.from(payload.footerCrop.split(',')[1], 'base64')
              );
            }
            if (payload.rawFrame?.startsWith('data:image/jpeg;base64,')) {
              fs.writeFileSync(
                path.join(dir, 'last-frame.jpg'),
                Buffer.from(payload.rawFrame.split(',')[1], 'base64')
              );
            }

            const logEntry = {
              ts: new Date().toISOString(),
              device: payload.device,
              videoSize: payload.videoSize,
              cameraLabel: payload.cameraLabel,
              mirror: payload.mirror,
              rotateDeg: payload.rotateDeg,
              zoom: payload.zoom,
              pan: payload.pan,
              deskMode: payload.deskMode,
              rawTitle: payload.rawTitle,
              titleConf: payload.titleConf,
              rawFooter: payload.rawFooter,
              footerConf: payload.footerConf,
              parsedFooter: payload.parsedFooter,
              matched: payload.matched,
              matchSource: payload.matchSource,
              titleRect: payload.titleRect,
              footerRect: payload.footerRect,
            };
            const logPath = path.join(dir, 'latest.jsonl');
            try {
              const st = fs.existsSync(logPath) ? fs.statSync(logPath) : null;
              if (st && st.size > 2_000_000) {
                const tail = fs.readFileSync(logPath, 'utf8').split('\n').slice(-200).join('\n') + '\n';
                fs.writeFileSync(logPath, tail);
              }
            } catch {
              // ignore rotation errors
            }
            fs.appendFileSync(logPath, JSON.stringify(logEntry) + '\n');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });
    },
  };
}

function sigilPvpRelayPlugin() {
  return {
    name: 'sigil-pvp-relay',
    configureServer(server) {
      server.middlewares.use('/__pvp/room', (req, res) => {
        const url = (() => {
          try {
            return new URL(req.url || '/', 'http://localhost');
          } catch {
            return null;
          }
        })();
        res.setHeader('Content-Type', 'application/json');
        const rawId = url
          ? (url.searchParams.get('id') || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12)
          : '';
        if (!rawId || WIN_RESERVED_IDS.test(rawId)) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: 'Invalid session id' }));
          return;
        }
        const dir = path.resolve(process.cwd(), '.pvp-rooms');
        const roomFile = path.join(dir, `${rawId}.json`);
        fs.mkdirSync(dir, { recursive: true });

        const readRoom = () => {
          try {
            if (!fs.existsSync(roomFile)) {
              return { id: rawId, players: {}, tokens: {}, game: null, rules: null };
            }
            const parsed = JSON.parse(fs.readFileSync(roomFile, 'utf8'));
            return {
              id: rawId,
              players: parsed.players || {},
              tokens: parsed.tokens || {},
              game: parsed.game || null,
              rules: parsed.rules || null,
            };
          } catch {
            return { id: rawId, players: {}, tokens: {}, game: null, rules: null };
          }
        };

        if (req.method === 'GET') {
          const room = readRoom();
          // Prune stale disconnected players (> 30 min)
          const now = Date.now();
          for (const [pid, p] of Object.entries(room.players || {})) {
            if (!p?.updatedAt || now - p.updatedAt > 1000 * 60 * 30) {
              delete room.players[pid];
            }
          }
          const playerCount = Object.keys(room.players || {}).length;
          res.end(
            JSON.stringify({
              ok: true,
              exists: playerCount > 0,
              playerCount,
              id: rawId,
              players: room.players || {},
              game: room.game || null,
              rules: room.rules || null,
            })
          );
          return;
        }

        if (req.method === 'POST') {
          const chunks = [];
          let byteLen = 0;
          let tooLarge = false;
          req.on('data', (chunk) => {
            byteLen += chunk.length;
            if (byteLen > 500_000) {
              tooLarge = true;
              chunks.length = 0;
              return;
            }
            chunks.push(chunk);
          });
          req.on('end', () => {
            if (tooLarge) {
              res.statusCode = 413;
              res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
              return;
            }
            try {
              const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
              const room = readRoom();
              room.id = rawId;
              const safePlayers = Object.create(null);
              for (const [k, v] of Object.entries(room.players || {})) {
                if (isSafePlayerId(k)) safePlayers[k] = v;
              }
              room.players = safePlayers;

              const safeTokens = Object.create(null);
              for (const [k, v] of Object.entries(room.tokens || {})) {
                if (isSafePlayerId(k) && typeof v === 'string') safeTokens[k] = v;
              }
              room.tokens = safeTokens;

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
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Invalid or missing player token' }));
                  return;
                }
                if (room.players[pid] || Object.keys(room.players).length < maxAllowed) {
                  const { playerToken: _pt, ...safeSnap } = payload.snapshot;
                  void _pt;
                  room.players[pid] = { ...safeSnap, updatedAt: Date.now() };
                }
              } else if (payload.playerId && isSafePlayerId(payload.playerId) && !payload.action && !payload.rules) {
                const pid = payload.playerId;
                if (!verifyOrBindToken(pid)) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Invalid or missing player token' }));
                  return;
                }
                if (room.players[pid] || Object.keys(room.players).length < maxAllowed) {
                  const { playerToken: _pt, ...safeSnap } = payload;
                  void _pt;
                  room.players[pid] = { ...safeSnap, updatedAt: Date.now() };
                }
              }

              // Store session rules set by the host (excludes deck bracket)
              if (payload.rules && typeof payload.rules === 'object') {
                const hostId = room.game?.hostId;
                if (hostId && (!clientToken || !tokensMatch(room.tokens[hostId], clientToken))) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Only host can change rules' }));
                  return;
                }
                const { bracket: _omit, ...cleanRules } = payload.rules;
                void _omit;
                const mp = [2, 3, 4].includes(Number(cleanRules.maxPlayers)) ? Number(cleanRules.maxPlayers) : 2;
                room.rules = {
                  format: cleanRules.format || 'Commander',
                  startingLife: Number(cleanRules.startingLife) || 40,
                  maxPlayers: mp,
                  strictRules: cleanRules.strictRules !== false,
                  casterOn: Boolean(cleanRules.casterOn),
                  arenaTheme: cleanRules.arenaTheme === 'light' ? 'light' : 'dark',
                  creatorName: cleanRules.creatorName || 'Host',
                  updatedAt: Date.now(),
                };
              }

              // Initialize shared synchronized game state once a player joins
              const pids = Object.keys(room.players);
              if (!room.game && pids.length > 0) {
                room.game = {
                  seq: 1,
                  turn: 1,
                  hostId: pids[0],
                  activePlayerId: pids[0],
                  playerOrder: [...pids],
                  phase: 'main', // 'main' | 'combat_block'
                  attackers: [],
                  defenderId: null,
                  lastEvent: 'Match initialized',
                  updatedAt: Date.now(),
                };
              }

              // Authoritative round-robin turn / phase actions (supports 2, 3, and 4 players!)
              if (payload.action && room.game && isSafePlayerId(payload.playerId)) {
                const actorId = payload.playerId;
                if (!verifyOrBindToken(actorId)) {
                  res.statusCode = 403;
                  res.end(JSON.stringify({ ok: false, error: 'Invalid or missing player token' }));
                  return;
                }
                const g = room.game;
                const order = (g.playerOrder || []).filter((id) => room.players[id]);
                for (const id of pids) {
                  if (!order.includes(id)) order.push(id);
                }
                g.playerOrder = order;
                const actorIdx = order.indexOf(actorId);
                const nextId =
                  order.length > 1 ? order[(Math.max(0, actorIdx) + 1) % order.length] : actorId;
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
                    payload.defenderId && room.players[payload.defenderId] && payload.defenderId !== actorId
                      ? payload.defenderId
                      : defaultTarget;
                  g.phase = 'combat_block';
                  g.attackers = Array.isArray(payload.attackers) ? payload.attackers : [];
                  g.defenderId = chosenDef;
                  g.seq += 1;
                  g.lastEvent = `${room.players[actorId]?.playerName || 'Player'} attacks ${room.players[chosenDef]?.playerName || 'Opponent'}!`;
                  g.updatedAt = Date.now();
                } else if (payload.action === 'resolve_combat' && (g.defenderId === actorId || !room.players[g.defenderId]) && g.phase === 'combat_block') {
                  g.phase = 'main';
                  g.attackers = [];
                  g.defenderId = null;
                  g.seq += 1;
                  g.lastEvent = payload.summary || 'Combat resolved';
                  g.updatedAt = Date.now();
                } else if (payload.action === 'reset_game' && order.includes(actorId)) {
                  if (g.hostId && room.players[g.hostId] && g.hostId !== actorId) {
                    res.statusCode = 403;
                    res.end(JSON.stringify({ ok: false, error: 'Only host can reset match' }));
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

              const tmpFile = `${roomFile}.${process.pid}.${Date.now()}.tmp`;
              fs.writeFileSync(tmpFile, JSON.stringify(room));
              fs.renameSync(tmpFile, roomFile);
              res.end(
                JSON.stringify({
                  ok: true,
                  id: rawId,
                  players: room.players,
                  game: room.game,
                  rules: room.rules || null,
                })
              );
            } catch (err) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
      });
    },
  };
}

const CASTER_LOCAL_VOICES = new Set([
  'en-US-AndrewMultilingualNeural',
  'en-US-BrianMultilingualNeural',
  'en-US-GuyNeural',
  'en-US-ChristopherNeural',
  'en-US-RogerNeural',
  'en-US-AriaNeural',
]);

// Minimal natural prosody only (zero destructive pitch warping!)
const CASTER_LOCAL_PACING = {
  entrance: { rate: '+4%', pitch: '+0Hz' },
  hype: { rate: '+10%', pitch: '+2Hz' },
  dramatic: { rate: '+4%', pitch: '+0Hz' },
  victory: { rate: '+6%', pitch: '+2Hz' },
  defeat: { rate: '-6%', pitch: '-2Hz' },
  calm: { rate: '+2%', pitch: '+0Hz' },
};

const OPENAI_SENTIMENT_INSTRUCTIONS = {
  entrance:
    'Speak like a booming, electric WWE Royal Rumble ring announcer introducing a surprise legend walking through the curtain. Big dramatic anticipation, natural breath, rising stadium energy, zero robotic tone.',
  hype:
    'Speak like an ecstatic, breathless pro-wrestling play-by-play commentator losing his mind over a huge play! High authentic vocal energy, real inflection, passionate crowd-level excitement.',
  dramatic:
    'Speak like a stunned ringside commentator witnessing a shocking knockout or elimination! Urgent, intense, dramatic pauses, authentic human shock.',
  victory:
    'Speak like a triumphant championship announcer calling the final bell! Celebratory roar, huge smile in the voice, thrilling climax.',
  defeat:
    'Speak like a sympathetic, disappointed ringside commentator reacting to a tough upset loss. Slower cadence, softer tone, genuine emotion.',
  calm:
    'Speak like a smooth, warm, charismatic sports commentator narrating setup between big moments. Conversational and natural.',
};

const ELEVEN_SENTIMENT_SETTINGS = {
  entrance: { stability: 0.30, similarity_boost: 0.78, style: 0.78, use_speaker_boost: true },
  hype: { stability: 0.25, similarity_boost: 0.76, style: 0.88, use_speaker_boost: true },
  dramatic: { stability: 0.32, similarity_boost: 0.78, style: 0.72, use_speaker_boost: true },
  victory: { stability: 0.28, similarity_boost: 0.78, style: 0.85, use_speaker_boost: true },
  defeat: { stability: 0.52, similarity_boost: 0.80, style: 0.45, use_speaker_boost: true },
  calm: { stability: 0.48, similarity_boost: 0.78, style: 0.32, use_speaker_boost: true },
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sigilCasterTtsPlugin() {
  const inflight = new Map();
  let activePyJobs = 0;
  const MAX_PY_JOBS = 3;
  return {
    name: 'sigil-caster-tts',
    configureServer(server) {
      server.middlewares.use('/__caster/tts', async (req, res) => {
        const reqOrigin = String(req.headers.origin || '');
        if (!isAllowedDevOrigin(reqOrigin)) {
          res.statusCode = 403;
          res.end('Origin not allowed');
          return;
        }
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          if (reqOrigin) res.setHeader('Access-Control-Allow-Origin', reqOrigin);
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.end();
          return;
        }

        let payload = {};
        if (req.method === 'POST') {
          try {
            payload = await readJsonBody(req);
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }));
            return;
          }
        } else if (req.method === 'GET') {
          const url = new URL(req.url || '/', 'http://localhost');
          payload = {
            text: url.searchParams.get('text') || '',
            sentiment: url.searchParams.get('sentiment') || 'calm',
            engine: url.searchParams.get('engine') || 'local',
            voice: url.searchParams.get('voice') || 'en-US-AndrewMultilingualNeural',
          };
        } else {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }

        const text = String(payload.text || '').trim().slice(0, 360);
        const sentiment = OPENAI_SENTIMENT_INSTRUCTIONS[String(payload.sentiment || 'calm').toLowerCase()]
          ? String(payload.sentiment).toLowerCase()
          : 'calm';
        const engine = ['local', 'openai', 'elevenlabs'].includes(payload.engine)
          ? payload.engine
          : 'local';
        const apiKey = String(payload.apiKey || '').trim();
        const voice = String(payload.voice || '').trim();

        if (!text) {
          res.statusCode = 400;
          res.end('Missing text');
          return;
        }

        const sendMp3 = (buf) => {
          res.setHeader('Content-Type', 'audio/mpeg');
          res.setHeader('Cache-Control', 'no-store');
          if (reqOrigin) res.setHeader('Access-Control-Allow-Origin', reqOrigin);
          res.end(buf);
        };

        // 1. OpenAI gpt-4o-mini-tts (True natural-language sentiment instructions!)
        if (engine === 'openai') {
          const allowHostKey = isLoopbackAddr(req.socket.remoteAddress);
          const keyToUse = apiKey || (allowHostKey ? process.env.OPENAI_API_KEY || '' : '');
          if (!keyToUse) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Missing OpenAI API key' }));
            return;
          }
          try {
            const oaRes = await fetch('https://api.openai.com/v1/audio/speech', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${keyToUse}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: 'gpt-4o-mini-tts',
                voice: OPENAI_VOICES.has(voice) ? voice : 'onyx',
                input: text,
                instructions: OPENAI_SENTIMENT_INSTRUCTIONS[sentiment],
                response_format: 'mp3',
              }),
            });
            if (!oaRes.ok) {
              const errTxt = await oaRes.text();
              res.statusCode = oaRes.status;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: errTxt.slice(0, 240) }));
              return;
            }
            sendMp3(Buffer.from(await oaRes.arrayBuffer()));
            return;
          } catch (err) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
            return;
          }
        }

        // 2. ElevenLabs (Studio human emotional acting!)
        if (engine === 'elevenlabs') {
          const allowHostKey = isLoopbackAddr(req.socket.remoteAddress);
          const keyToUse = apiKey || (allowHostKey ? process.env.ELEVENLABS_API_KEY || '' : '');
          if (!keyToUse) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Missing ElevenLabs API key' }));
            return;
          }
          const voiceId = /^[A-Za-z0-9]{10,40}$/.test(voice) ? voice : 'pNInz6obpgDQGcFmaJgB';
          try {
            const elRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
              method: 'POST',
              headers: {
                'xi-api-key': keyToUse,
                'Content-Type': 'application/json',
                Accept: 'audio/mpeg',
              },
              body: JSON.stringify({
                text,
                model_id: 'eleven_multilingual_v2',
                voice_settings: ELEVEN_SENTIMENT_SETTINGS[sentiment],
              }),
            });
            if (!elRes.ok) {
              const errTxt = await elRes.text();
              res.statusCode = elRes.status;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: errTxt.slice(0, 240) }));
              return;
            }
            sendMp3(Buffer.from(await elRes.arrayBuffer()));
            return;
          } catch (err) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
            return;
          }
        }

        // 3. Local Free Neural (edge-tts, zero destructive pitch warping, cached in .caster-cache/)
        const safeVoice = CASTER_LOCAL_VOICES.has(voice) ? voice : 'en-US-AndrewMultilingualNeural';
        const pacing = CASTER_LOCAL_PACING[sentiment] || CASTER_LOCAL_PACING.calm;
        const cacheDir = path.resolve(process.cwd(), '.caster-cache');
        fs.mkdirSync(cacheDir, { recursive: true });
        const key = crypto
          .createHash('sha1')
          .update(`v2|${safeVoice}|${pacing.rate}|${pacing.pitch}|${text}`)
          .digest('hex');
        const mp3Path = path.join(cacheDir, `${key}.mp3`);

        const sendCached = () => {
          fs.readFile(mp3Path, (err, buf) => {
            if (err) {
              res.statusCode = 500;
              res.end('Failed reading audio');
              return;
            }
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.end(buf);
          });
        };

        if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 256) {
          sendCached();
          return;
        }

        if (inflight.has(key)) {
          inflight.get(key).then(sendCached).catch((err) => {
            res.statusCode = 503;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: String(err?.message || 'TTS voice busy — try again') }));
          });
          return;
        }

        const fallbackVoices = [
          safeVoice,
          'en-US-GuyNeural',
          'en-US-ChristopherNeural',
          'en-US-BrianMultilingualNeural',
          'en-US-AndrewMultilingualNeural',
        ].filter((v, i, arr) => arr.indexOf(v) === i);

        const pyScript = [
          'import asyncio, sys, edge_tts',
          'text, rate, pitch, out, *voices = sys.argv[1:]',
          'async def run():',
          '  last_err = None',
          '  for v in voices:',
          '    for attempt in range(2):',
          '      try:',
          '        c = edge_tts.Communicate(text, voice=v, rate=rate, pitch=pitch)',
          '        await c.save(out)',
          '        return',
          '      except Exception as e:',
          '        last_err = f"{type(e).__name__} ({v}): {e}"',
          '        await asyncio.sleep(0.35)',
          '  raise RuntimeError(last_err or "All voices failed")',
          'asyncio.run(run())',
        ].join('\n');

        if (activePyJobs >= MAX_PY_JOBS) {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Caster voice queue busy — retrying shortly' }));
          return;
        }

        const job = new Promise((resolve, reject) => {
          activePyJobs += 1;
          const tmpPath = `${mp3Path}.${process.pid}.${Date.now()}.tmp`;
          execFile(
            'python',
            ['-c', pyScript, text, pacing.rate, pacing.pitch, tmpPath, ...fallbackVoices],
            { timeout: 22000, windowsHide: true },
            (err, _stdout, stderr) => {
              if (err || !fs.existsSync(tmpPath) || fs.statSync(tmpPath).size < 256) {
                try {
                  fs.unlinkSync(tmpPath);
                } catch {
                  // ignore
                }
                const detail = String(stderr || err?.message || 'Empty audio').trim().slice(0, 180);
                reject(new Error(detail));
                return;
              }
              try {
                fs.renameSync(tmpPath, mp3Path);
              } catch {
                try {
                  fs.copyFileSync(tmpPath, mp3Path);
                  fs.unlinkSync(tmpPath);
                } catch (e2) {
                  reject(e2);
                  return;
                }
              }
              resolve();
            }
          );
        }).finally(() => {
          activePyJobs = Math.max(0, activePyJobs - 1);
          inflight.delete(key);
        });

        inflight.set(key, job);
        job.then(sendCached).catch((err) => {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
        });
      });
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [
    react(),
    tailwindcss(),
    ...(useHttps ? [basicSsl()] : []),
    sigilScanDebugPlugin(),
    sigilPvpRelayPlugin(),
    sigilCasterTtsPlugin(),
  ],
  server: {
    host: true,
    watch: {
      ignored: ['**/.scan-debug/**', '**/.pvp-rooms/**', '**/.caster-cache/**'],
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('xlsx')) return 'vendor-xlsx';
          if (id.includes('tesseract')) return 'vendor-tesseract';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
        },
      },
    },
  },
});
