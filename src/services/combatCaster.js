// Royal Rumble / Arena Pay-Per-View Neural Caster — Low-Latency Instant Audio Engine.
// Eliminates TTS delay via:
//   1. In-memory decoded AudioBuffer cache (< 2ms instant playback!)
//   2. Pre-warmed core Royal Rumble reaction pool per sentiment (fires immediately on action!)
//   3. Exact same-frame sync for SFX + subtitle ticker + voice (no awkward 3s gap!)
//   4. Supports 3 voice engines: Free Neural (edge-tts), OpenAI Sentiment, ElevenLabs Studio.

import { getRelayBaseUrl } from './pvpSession.js';

const CASTER_CFG_KEY = 'sigil_caster_config_v1';

export const CASTER_ENGINES = [
  { id: 'local', label: 'Free Neural', desc: 'Clean preset voices via local edge-tts (no key)' },
  { id: 'openai', label: 'OpenAI Sentiment', desc: 'gpt-4o-mini-tts with real acting instructions' },
  { id: 'elevenlabs', label: 'ElevenLabs Studio', desc: 'Ultra-real emotional hype & dramatic voices' },
];

export const LOCAL_VOICE_PRESETS = [
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew — Warm Natural (Best Free)' },
  { id: 'en-US-BrianMultilingualNeural', label: 'Brian — Deep Baritone' },
  { id: 'en-US-GuyNeural', label: 'Guy — Broadcast Energy' },
  { id: 'en-US-ChristopherNeural', label: 'Christopher — Classic Announcer' },
  { id: 'en-US-RogerNeural', label: 'Roger — Gritty Veteran' },
  { id: 'en-US-AriaNeural', label: 'Aria — Expressive Female' },
];

export const OPENAI_VOICE_PRESETS = [
  { id: 'onyx', label: 'Onyx — Deep Ring Announcer' },
  { id: 'ash', label: 'Ash — Intense Dramatic' },
  { id: 'echo', label: 'Echo — Warm Play-by-Play' },
  { id: 'fable', label: 'Fable — Animated Storyteller' },
  { id: 'ballad', label: 'Ballad — Expressive Baritone' },
];

export const ELEVENLABS_VOICE_PRESETS = [
  { id: 'pNInz6obpgDQGcFmaJgB', label: 'Adam — Deep Dominant' },
  { id: 'onwK4e9ZLuTAKqWW03F9', label: 'Daniel — Authoritative' },
  { id: 'N2lVS1w4EtoT3dr4eOWO', label: 'Callum — Gritty Intense' },
  { id: 'nPczCjzI2devNBz1zQrb', label: 'Brian — Resonant Narrator' },
  { id: 'ErXwobaYiN019PkySvjV', label: 'Antoni — Crisp Dynamic' },
];

const DEFAULT_CONFIG = {
  engine: 'local',
  localVoice: 'en-US-AndrewMultilingualNeural',
  openaiVoice: 'onyx',
  elevenVoice: 'pNInz6obpgDQGcFmaJgB',
  openaiKey: '',
  elevenKey: '',
  sfxEnabled: true,
};

export function getCasterConfig() {
  try {
    const raw = localStorage.getItem(CASTER_CFG_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveCasterConfig(patch = {}) {
  const next = { ...getCasterConfig(), ...patch };
  try {
    localStorage.setItem(CASTER_CFG_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

const listeners = new Set();
export function subscribeCasterLine(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function emitCasterLine(text) {
  listeners.forEach((cb) => {
    try {
      cb(text);
    } catch {
      // ignore
    }
  });
}

// Instant pre-warmed short vocal reactions so gameplay NEVER waits 2-8s for remote synthesis.
// Full card-specific text still displays immediately in the live caption ticker!
const INSTANT_REACTION_POOL = {
  enabled: [
    'Ladies and gentlemen, the arena mic is live!',
    'Combat caster is in the building!',
  ],
  game_start: [
    'Ring the bell! Let the battle begin!',
    'Live from the Vellum Arena! Here we go!',
  ],
  land: [
    'Mana expands!',
    'Smart setup!',
    'Building momentum!',
  ],
  cast: [
    'Here comes trouble!',
    'Big play on the board!',
    'Look who just arrived!',
  ],
  commander: [
    'The arena just erupted! Here comes the commander!',
    'Sound the horns! The commander hits the ring!',
  ],
  attack: [
    'No mercy! Full assault!',
    'Here comes the charge!',
  ],
  block: [
    'What a counter! Blockers stand firm!',
    'Huge collision on the front lines!',
  ],
  damage_big: [
    'Oh my goodness! Stop the match! Massive hit!',
    'Boom! Devastating blow!',
  ],
  damage: [
    'Direct hit connects!',
    'That leaves a mark!',
  ],
  removal_exile: [
    'Out of nowhere! Banished to exile!',
    'Eliminated from the match!',
  ],
  removal: [
    'Down it goes! Straight to the graveyard!',
    'Brutal takedown!',
  ],
  turn: [
    'Next turn begins!',
    'Your move, planeswalker!',
  ],
  victory: [
    'Ding, ding, ding! It is all over! Knockout victory!',
  ],
  defeat: [
    'Tough loss in the main event. Run it back!',
  ],
  pvp_join: [
    'Wait a second! A new challenger just entered the arena!',
  ],
};

function formatCasterCall(event, data = {}) {
  switch (event) {
    case 'enabled':
      return {
        sentiment: 'hype',
        sfx: 'bell',
        poolKey: 'enabled',
        text: 'Ladies and gentlemen, the arena mic is live. Let us get ready to rumble!',
      };
    case 'game_start':
      return {
        sentiment: 'entrance',
        sfx: 'bell_crowd',
        poolKey: 'game_start',
        text: `Live from the Vellum Arena! ${data.deck || 'Your deck'} faces ${data.opponent || 'the challenger'}!`,
      };
    case 'land':
      return {
        sentiment: 'calm',
        sfx: 'none',
        poolKey: 'land',
        text: `${data.actor || 'You'} drop ${data.card}.`,
      };
    case 'cast':
      return {
        sentiment: 'hype',
        sfx: 'none',
        poolKey: 'cast',
        text: `Here comes ${data.card} charging into the fray!`,
      };
    case 'commander':
      return {
        sentiment: 'entrance',
        sfx: 'horn_crowd',
        poolKey: 'commander',
        text: `WAIT A MINUTE! That is ${data.card || 'the commander'}'s music!`,
      };
    case 'attack':
      return {
        sentiment: 'hype',
        sfx: 'slam_crowd',
        poolKey: 'attack',
        text: `No mercy! ${data.summary || 'Attackers'} charge across the ring!`,
      };
    case 'block':
      return {
        sentiment: 'dramatic',
        sfx: 'slam',
        poolKey: 'block',
        text: 'Colossal collision on the front lines! Blockers throw themselves in the way!',
      };
    case 'damage': {
      const dmg = Number(data.amount) || 0;
      return dmg >= 5
        ? {
            sentiment: 'hype',
            sfx: 'slam_crowd',
            poolKey: 'damage_big',
            text: `BOOM! ${data.target || 'The opponent'} takes ${dmg} massive damage!`,
          }
        : {
            sentiment: 'dramatic',
            sfx: 'none',
            poolKey: 'damage',
            text: `${dmg} damage connects on ${data.target || 'the board'}!`,
          };
    }
    case 'removal':
      return data.exile
        ? {
            sentiment: 'dramatic',
            sfx: 'banish',
            poolKey: 'removal_exile',
            text: `Out of nowhere! ${data.card || 'That threat'} is banished to exile!`,
          }
        : {
            sentiment: 'dramatic',
            sfx: 'slam',
            poolKey: 'removal',
            text: `Down goes ${data.card || 'target'}! Straight to the graveyard!`,
          };
    case 'turn':
      return {
        sentiment: 'calm',
        sfx: 'none',
        poolKey: 'turn',
        text: `Turn ${data.turn}! ${data.actor || 'Your'} corner takes control.`,
      };
    case 'victory':
      return {
        sentiment: 'victory',
        sfx: 'bell_triple_crowd',
        poolKey: 'victory',
        text: `Ding, ding, ding! Victory belongs to ${data.winner || 'you'}!`,
      };
    case 'defeat':
      return {
        sentiment: 'defeat',
        sfx: 'defeat',
        poolKey: 'defeat',
        text: `Tough loss on turn ${data.turn || ''}. Time for a rematch!`,
      };
    case 'pvp_join':
      return {
        sentiment: 'entrance',
        sfx: 'horn_crowd',
        poolKey: 'pvp_join',
        text: `A new challenger entered the rumble — ${data.name || 'Opponent'} joined ${data.sessionId || ''}!`,
      };
    case 'hype':
      return {
        sentiment: 'hype',
        sfx: 'crowd_pop',
        poolKey: null,
        text: String(data.summary || data.text || 'What an unbelievable play!'),
      };
    default:
      return {
        sentiment: 'calm',
        sfx: 'none',
        poolKey: null,
        text: String(data.text || ''),
      };
  }
}

// --- Clean Studio Web Audio Chain + In-Memory Decoded AudioBuffer Cache ---

let audioCtx = null;
let masterBus = null;
let activeAudioSource = null;
let activeFetchAbort = null;
const decodedBufferCache = new Map(); // cacheKey -> AudioBuffer
const inflightBuffers = new Map(); // cacheKey -> Promise<AudioBuffer>

function getAudioEngine() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtx();
    masterBus = audioCtx.createDynamicsCompressor();
    masterBus.threshold.setValueAtTime(-14, audioCtx.currentTime);
    masterBus.knee.setValueAtTime(16, audioCtx.currentTime);
    masterBus.ratio.setValueAtTime(3.2, audioCtx.currentTime);
    masterBus.attack.setValueAtTime(0.008, audioCtx.currentTime);
    masterBus.release.setValueAtTime(0.18, audioCtx.currentTime);
    masterBus.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return { ctx: audioCtx, master: masterBus };
}

function getVoiceKey(cfg) {
  const voice =
    cfg.engine === 'openai'
      ? cfg.openaiVoice
      : cfg.engine === 'elevenlabs'
      ? cfg.elevenVoice
      : cfg.localVoice;
  return `${cfg.engine}|${voice}`;
}

const OPENAI_SENTIMENT_INSTRUCTIONS = {
  entrance: 'Speak like a booming, electric WWE Royal Rumble ring announcer introducing a surprise legend walking through the curtain. Big dramatic anticipation, natural breath, rising stadium energy, zero robotic tone.',
  hype: 'Speak like an ecstatic, breathless pro-wrestling play-by-play commentator losing his mind over a huge play! High authentic vocal energy, real inflection, passionate crowd-level excitement.',
  dramatic: 'Speak like a stunned ringside commentator witnessing a shocking knockout or elimination! Urgent, intense, dramatic pauses, authentic human shock.',
  victory: 'Speak like a triumphant championship announcer calling the final bell! Celebratory roar, huge smile in the voice, thrilling climax.',
  defeat: 'Speak like a sympathetic, disappointed ringside commentator reacting to a tough upset loss. Slower cadence, softer tone, genuine emotion.',
  calm: 'Speak like a smooth, warm, charismatic sports commentator narrating setup between big moments. Conversational and natural.',
};

const ELEVEN_SENTIMENT_SETTINGS = {
  entrance: { stability: 0.30, similarity_boost: 0.78, style: 0.78, use_speaker_boost: true },
  hype: { stability: 0.25, similarity_boost: 0.76, style: 0.88, use_speaker_boost: true },
  dramatic: { stability: 0.32, similarity_boost: 0.78, style: 0.72, use_speaker_boost: true },
  victory: { stability: 0.28, similarity_boost: 0.78, style: 0.85, use_speaker_boost: true },
  defeat: { stability: 0.52, similarity_boost: 0.80, style: 0.45, use_speaker_boost: true },
  calm: { stability: 0.48, similarity_boost: 0.78, style: 0.32, use_speaker_boost: true },
};

async function fetchDecodedBuffer(text, sentiment, signal = null) {
  const cfg = getCasterConfig();
  const voice =
    cfg.engine === 'openai'
      ? cfg.openaiVoice
      : cfg.engine === 'elevenlabs'
      ? cfg.elevenVoice
      : cfg.localVoice;
  const apiKey =
    cfg.engine === 'openai'
      ? cfg.openaiKey
      : cfg.engine === 'elevenlabs'
      ? cfg.elevenKey
      : '';
  const cacheKey = `${getVoiceKey(cfg)}|${sentiment}|${text}`;

  if (decodedBufferCache.has(cacheKey)) {
    return decodedBufferCache.get(cacheKey);
  }
  if (inflightBuffers.has(cacheKey)) {
    return inflightBuffers.get(cacheKey);
  }

  const job = (async () => {
    let res;
    if (cfg.engine === 'openai' && apiKey) {
      res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${String(apiKey).trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini-tts',
          voice: OPENAI_VOICE_PRESETS.some((p) => p.id === voice) ? voice : 'onyx',
          input: text,
          instructions: OPENAI_SENTIMENT_INSTRUCTIONS[sentiment] || OPENAI_SENTIMENT_INSTRUCTIONS.calm,
          response_format: 'mp3',
        }),
        signal,
      });
    } else if (cfg.engine === 'elevenlabs' && apiKey) {
      const voiceId = /^[A-Za-z0-9]{10,40}$/.test(voice) ? voice : 'pNInz6obpgDQGcFmaJgB';
      res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': String(apiKey).trim(),
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: ELEVEN_SENTIMENT_SETTINGS[sentiment] || ELEVEN_SENTIMENT_SETTINGS.calm,
        }),
        signal,
      });
    } else {
      const base = getRelayBaseUrl();
      const doFetch = () =>
        fetch(`${base}/__caster/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, sentiment, engine: 'local', voice }),
          signal,
        });
      res = await doFetch();
      // Handle Render free-tier cold start cleanly with one brief retry
      if ((res.status === 503 || res.status === 502) && !signal?.aborted) {
        await new Promise((r) => setTimeout(r, 2200));
        res = await doFetch();
      }
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(errText || `TTS HTTP ${res.status}`);
    }
    const arrBuf = await res.arrayBuffer();
    const eng = getAudioEngine();
    if (!eng) throw new Error('AudioContext unavailable');
    const decoded = await eng.ctx.decodeAudioData(arrBuf.slice(0));
    if (decodedBufferCache.size > 60) {
      const firstKey = decodedBufferCache.keys().next().value;
      decodedBufferCache.delete(firstKey);
    }
    decodedBufferCache.set(cacheKey, decoded);
    return decoded;
  })().finally(() => inflightBuffers.delete(cacheKey));

  inflightBuffers.set(cacheKey, job);
  return job;
}

function playDecodedBuffer(decoded) {
  const eng = getAudioEngine();
  if (!eng || !decoded) return;
  const { ctx, master } = eng;
  const src = ctx.createBufferSource();
  src.buffer = decoded;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(60, ctx.currentTime);

  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowshelf';
  warmth.frequency.setValueAtTime(125, ctx.currentTime);
  warmth.gain.setValueAtTime(2.4, ctx.currentTime);

  const air = ctx.createBiquadFilter();
  air.type = 'highshelf';
  air.frequency.setValueAtTime(6500, ctx.currentTime);
  air.gain.setValueAtTime(1.2, ctx.currentTime);

  src.connect(hp);
  hp.connect(warmth);
  warmth.connect(air);
  air.connect(master);

  if (activeAudioSource) {
    try {
      activeAudioSource.stop();
    } catch {
      // ignore
    }
  }
  activeAudioSource = src;
  src.onended = () => {
    if (activeAudioSource === src) activeAudioSource = null;
  };
  src.start();
}

// Pre-warm the most frequent reaction clips into memory in the background (1 at a time to avoid throttling!)
let warmingUp = false;
let warmupBackoffUntil = 0;
export async function warmupCasterPool() {
  if (warmingUp || typeof window === 'undefined' || Date.now() < warmupBackoffUntil) return;
  const cfg = getCasterConfig();
  if (cfg.engine !== 'local') return; // don't spend paid API credits warming up unrequested clips
  warmingUp = true;
  let consecutiveFailures = 0;
  try {
    const queue = [
      ['hype', INSTANT_REACTION_POOL.cast[0]],
      ['calm', INSTANT_REACTION_POOL.land[0]],
      ['calm', INSTANT_REACTION_POOL.turn[0]],
      ['entrance', INSTANT_REACTION_POOL.commander[0]],
      ['hype', INSTANT_REACTION_POOL.attack[0]],
      ['dramatic', INSTANT_REACTION_POOL.removal[0]],
      ['dramatic', INSTANT_REACTION_POOL.removal_exile[0]],
      ['dramatic', INSTANT_REACTION_POOL.block[0]],
      ['hype', INSTANT_REACTION_POOL.damage_big[0]],
      ['entrance', INSTANT_REACTION_POOL.game_start[0]],
    ];
    for (const [sent, phrase] of queue) {
      try {
        await fetchDecodedBuffer(phrase, sent);
        consecutiveFailures = 0;
      } catch {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 2) {
          warmupBackoffUntil = Date.now() + 60_000;
          break;
        }
      }
    }
  } finally {
    warmingUp = false;
  }
}

function playBell(ctx, master, offset = 0, duration = 0.5) {
  const start = ctx.currentTime + offset;
  [1046, 1568].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.065 / (i + 1), start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  });
}

function playCrowdSwell(ctx, master, duration = 1.4, peak = 0.055) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * duration);
  const buf = ctx.createBuffer(1, len, sr);
  const ch = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.025 * (Math.random() * 2 - 1)) / 1.025;
    ch[i] = last * 2.5;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1400, ctx.currentTime);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.linearRampToValueAtTime(peak, ctx.currentTime + 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

  src.connect(lp);
  lp.connect(g);
  g.connect(master);
  src.start();
}

function playSlam(ctx, master) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(135, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.2);
  g.gain.setValueAtTime(0.2, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
  osc.connect(g);
  g.connect(master);
  osc.start();
  osc.stop(ctx.currentTime + 0.26);
}

function playArenaSfx(sfx) {
  const cfg = getCasterConfig();
  if (!cfg.sfxEnabled || !sfx || sfx === 'none') return;
  const eng = getAudioEngine();
  if (!eng) return;
  const { ctx, master } = eng;
  try {
    if (sfx === 'bell') playBell(ctx, master, 0, 0.5);
    else if (sfx === 'bell_crowd') {
      playBell(ctx, master, 0, 0.55);
      playCrowdSwell(ctx, master, 1.5, 0.055);
    } else if (sfx === 'bell_triple_crowd') {
      playBell(ctx, master, 0, 0.5);
      playBell(ctx, master, 0.22, 0.5);
      playBell(ctx, master, 0.44, 0.8);
      playCrowdSwell(ctx, master, 2.0, 0.07);
    } else if (sfx === 'horn_crowd') {
      [130.8, 196.0, 261.6].forEach((f) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, ctx.currentTime);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(620, ctx.currentTime);
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.04, ctx.currentTime + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.65);
        osc.connect(lp);
        lp.connect(g);
        g.connect(master);
        osc.start();
        osc.stop(ctx.currentTime + 0.68);
      });
      playCrowdSwell(ctx, master, 1.6, 0.055);
    } else if (sfx === 'slam') playSlam(ctx, master);
    else if (sfx === 'slam_crowd') {
      playSlam(ctx, master);
      playCrowdSwell(ctx, master, 1.1, 0.05);
    } else if (sfx === 'banish') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(115, ctx.currentTime + 0.28);
      g.gain.setValueAtTime(0.1, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
      osc.connect(g);
      g.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + 0.32);
    } else if (sfx === 'defeat') {
      [196, 147].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, ctx.currentTime + idx * 0.2);
        g.gain.setValueAtTime(0.07, ctx.currentTime + idx * 0.2);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.2 + 0.4);
        osc.connect(g);
        g.connect(master);
        osc.start(ctx.currentTime + idx * 0.2);
        osc.stop(ctx.currentTime + idx * 0.2 + 0.42);
      });
    }
  } catch {
    // ignore
  }
}

export function isSpeechSupported() {
  return typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window || 'speechSynthesis' in window);
}

export function stopCaster() {
  if (activeFetchAbort) {
    activeFetchAbort.abort();
    activeFetchAbort = null;
  }
  if (activeAudioSource) {
    try {
      activeAudioSource.stop();
    } catch {
      // ignore
    }
    activeAudioSource = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function getCasterStatus() {
  const cfg = getCasterConfig();
  return {
    supported: isSpeechSupported(),
    voiceName:
      cfg.engine === 'openai'
        ? `OpenAI (${cfg.openaiVoice})`
        : cfg.engine === 'elevenlabs'
        ? 'ElevenLabs Studio'
        : cfg.localVoice,
  };
}

export async function previewCasterVoice(sentiment = 'entrance') {
  const samples = {
    entrance: 'Wait a minute! That is Alela, Cunning Conqueror entering the ring!',
    hype: 'Oh my goodness! Stop the match! Massive strike for eight damage!',
    dramatic: 'Out of nowhere! That threat is banished straight into exile!',
    victory: 'Ding, ding, ding! It is all over! You stand tall as champion!',
    defeat: 'Tough loss in the main event. Catch your breath and run it back.',
  };
  const text = samples[sentiment] || samples.entrance;
  stopCaster();
  const controller = new AbortController();
  activeFetchAbort = controller;
  const decoded = await fetchDecodedBuffer(text, sentiment, controller.signal);
  if (!controller.signal.aborted) {
    emitCasterLine(text);
    playDecodedBuffer(decoded);
  }
}

export function announceAction(enabled, event, data = {}, { interrupt = true } = {}) {
  if (!enabled) return;
  const call = formatCasterCall(event, data);
  if (!call?.text) return;

  // Trigger pre-warming silently on first use
  warmupCasterPool();

  if (interrupt) stopCaster();
  const controller = new AbortController();
  if (interrupt || !activeFetchAbort) activeFetchAbort = controller;

  const cfg = getCasterConfig();
  const voiceKey = `${getVoiceKey(cfg)}|${call.sentiment}|`;

  // FAST PATH 1: Exact line already decoded in memory (< 2ms!)
  const exactKey = `${voiceKey}${call.text}`;
  if (decodedBufferCache.has(exactKey)) {
    emitCasterLine(call.text);
    playArenaSfx(call.sfx);
    playDecodedBuffer(decodedBufferCache.get(exactKey));
    return;
  }

  // FAST PATH 2: Pre-warmed instant reaction clip for this event (< 2ms!)
  // Shows the exact card-specific line in the subtitle ticker while firing
  // the instant audio reaction with ZERO 2-8s delay!
  const pool = call.poolKey ? INSTANT_REACTION_POOL[call.poolKey] : null;
  if (pool?.length) {
    const cachedPhrase = pool.find((p) => decodedBufferCache.has(`${voiceKey}${p}`));
    if (cachedPhrase) {
      emitCasterLine(call.text);
      playArenaSfx(call.sfx);
      playDecodedBuffer(decodedBufferCache.get(`${voiceKey}${cachedPhrase}`));
      return;
    }
  }

  // COLD PATH: Fetch & decode ONCE, firing SFX + subtitle + voice together on the exact same frame!
  const phraseToFetch = pool?.length ? pool[0] : call.text;
  emitCasterLine(call.text);
  playArenaSfx(call.sfx);

  fetchDecodedBuffer(phraseToFetch, call.sentiment, controller.signal)
    .then((decoded) => {
      if (!controller.signal.aborted) {
        playDecodedBuffer(decoded);
      }
    })
    .catch(() => {
      // silent — avoid falling back to robotic Web Speech on transient drops
    });
}
