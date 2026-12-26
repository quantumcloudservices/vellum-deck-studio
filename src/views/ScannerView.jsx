import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Upload,
  Sparkles,
  Plus,
  Minus,
  Trash2,
  Check,
  Loader2,
  Volume2,
  VolumeX,
  RefreshCw,
  Image as ImageIcon,
  Layers,
  ScanLine,
  Search,
  FlipHorizontal2,
  RotateCw,
  MonitorDown,
  DollarSign,
  ExternalLink,
  ShoppingBag,
  BookOpen,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { MarketLogo } from '../components/MarketLogo.jsx';
import { PrintPickerModal } from '../components/PrintPickerModal.jsx';
import { formatUSD, normalizeScryfallCard } from '../services/scryfall.js';
import {
  analyzeCardPlayability,
  getExternalLinks,
  getMarketBreakdown,
} from '../services/cardInsights.js';

let sharedScanAudioCtx = null;
function playScanChime(isHit = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedScanAudioCtx || sharedScanAudioCtx.state === 'closed') {
      sharedScanAudioCtx = new AudioCtx();
    }
    const ctx = sharedScanAudioCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const notes = isHit ? [660, 990, 1320] : [660];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = ctx.currentTime + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(isHit ? 0.1 : 0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  } catch {
    // ignore
  }
}

function cleanOcrTitle(raw = '') {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/[^A-Za-z0-9,'\- ]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 3);
  if (!lines.length) return '';
  const best = lines.sort((a, b) => b.length - a.length)[0];
  return best.replace(/\s+[A-Z0-9]{1,2}$/, '').slice(0, 48).trim();
}

// Normalize common OCR digit/letter confusions for MTG footers
function fixDigits(str) {
  return str
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8')
    .replace(/Z/g, '2');
}

function fixSetCode(str) {
  // MTG set codes are 3-4 chars, mostly uppercase letters (digits allowed at end like MH3, M21, 2X2)
  const chars = str.split('');
  return chars
    .map((ch, i) => {
      if (i < 2) {
        if (ch === '0') return 'O';
        if (ch === '1') return 'I';
        if (ch === '5') return 'S';
        if (ch === '8') return 'B';
      }
      return ch;
    })
    .join('');
}

function editDistance(a = '', b = '') {
  const s1 = a.toUpperCase();
  const s2 = b.toUpperCase();
  const dp = Array.from({ length: s1.length + 1 }, () => Array(s2.length + 1).fill(0));
  for (let i = 0; i <= s1.length; i++) dp[i][0] = i;
  for (let j = 0; j <= s2.length; j++) dp[0][j] = j;
  for (let i = 1; i <= s1.length; i++) {
    for (let j = 1; j <= s2.length; j++) {
      dp[i][j] =
        s1[i - 1] === s2[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[s1.length][s2.length];
}

// Parses BOTH 1-line ("BLB 0187") AND modern 2-line ("R 0313\nDMU • EN") footers, including full-art!
function parseFooterPrintInfo(raw = '') {
  const text = raw.toUpperCase().replace(/[^A-Z0-9/★*•\n ]/g, ' ').replace(/[ \t]+/g, ' ').trim();
  const foilHint = text.includes('★') || text.includes('*');
  const flat = text.replace(/\n/g, ' ');

  // Extract collector number (ignore trailing "/281" total and 4-digit copyright years like 2024/2025/2026)
  let collectorNumber = null;
  const slashMatch = flat.match(/\b([0-9OILS]{1,4})\s*\/\s*[0-9OILS]{2,4}\b/);
  if (slashMatch) {
    const fixed = fixDigits(slashMatch[1]);
    if (/^\d{1,4}$/.test(fixed)) collectorNumber = String(parseInt(fixed, 10));
  } else {
    const tokens = flat.split(/\s+/);
    const numCandidates = [];
    for (const tok of tokens) {
      if (tok.length < 2 || tok.length > 4) continue;
      // Must be mostly digits after confusion cleanup
      if (!/[0-9]/.test(tok)) continue;
      const fixed = fixDigits(tok);
      if (/^\d{1,4}$/.test(fixed)) {
        const val = parseInt(fixed, 10);
        // Ignore copyright years (1993-2030) when 4 digits and >= 1993
        if (fixed.length === 4 && val >= 1993 && val <= 2030) continue;
        // Prefer padded 3-4 digit numbers (e.g. "0313", "0187") or 1-3 digit numbers
        numCandidates.push({ val: String(val), len: fixed.length });
      }
    }
    if (numCandidates.length > 0) {
      numCandidates.sort((a, b) => b.len - a.len);
      collectorNumber = numCandidates[0].val;
    }
  }

  // Extract 3-4 char set code (skip noise words & language tags)
  const skipCodes = new Set([
    'EN', 'JP', 'FR', 'DE', 'ES', 'IT', 'PT', 'RU', 'KO', 'ZH', 'ZHT', 'ZHS',
    'MTG', 'WOTC', 'CMC', 'THE', 'AND', 'FOR', 'NOT', 'ILL', 'LLC', 'INC', 'WIZ', 'COM',
  ]);
  const codeCandidates = [...flat.matchAll(/\b([A-Z0-9]{3,5})\b/g)]
    .map((m) => m[1])
    // Skip pure numbers or digit-heavy tokens (like "0187", "0003", "O1O7") before fixing set-code letters!
    .filter((rawTok) => {
      if (/^\d+$/.test(rawTok)) return false;
      const allowAlnumSet = new Set(['2X2', '2XM', '40K', '30A', '10E', '9ED', '8ED', '7ED', 'PLIST']);
      const digitLike = (rawTok.match(/[0-9]/g) || []).length;
      if (digitLike >= 2 && !allowAlnumSet.has(rawTok)) return false;
      const fixed = fixSetCode(rawTok);
      return !skipCodes.has(fixed) && (/[A-Z]{2,}/.test(fixed) || allowAlnumSet.has(rawTok));
    })
    .map((rawTok) => fixSetCode(rawTok));

  const setCode = codeCandidates[0] || null;
  return { setCode, collectorNumber, foilHint, rawText: flat };
}

const LOOKUP_CACHE = new Map();

async function fetchExactPrint(setCode, collectorNumber) {
  if (!setCode || !collectorNumber) return null;
  const key = `exact:${setCode.toLowerCase()}/${collectorNumber}`;
  if (LOOKUP_CACHE.has(key)) return LOOKUP_CACHE.get(key);
  try {
    const res = await fetch(
      `https://api.scryfall.com/cards/${encodeURIComponent(setCode.toLowerCase())}/${encodeURIComponent(collectorNumber)}`
    );
    if (!res.ok) return null;
    const card = normalizeScryfallCard(await res.json());
    LOOKUP_CACHE.set(key, card);
    return card;
  } catch {
    return null;
  }
}

async function fuzzyLookupScryfall(query) {
  const cleaned = query.trim().toLowerCase();
  if (cleaned.length < 3) return null;
  const key = `fuzzy:${cleaned}`;
  if (LOOKUP_CACHE.has(key)) return LOOKUP_CACHE.get(key);
  try {
    const res = await fetch(
      `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(query.trim())}`
    );
    if (!res.ok) return null;
    const card = normalizeScryfallCard(await res.json());
    LOOKUP_CACHE.set(key, card);
    return card;
  } catch {
    return null;
  }
}

// Match card's exact printing by collector number (+ fuzzy set-code distance tie-breaker for full-art/typos!)
async function refinePrintByCollectorNumber(cardName, collectorNumber, setCode = null) {
  if (!cardName || !collectorNumber) return null;
  const safeName = String(cardName).replace(/["\\]/g, '').trim();
  if (!safeName) return null;
  const q = `!"${safeName}" cn:${collectorNumber}`;
  const key = `refine:${q}::${setCode || ''}`;
  if (LOOKUP_CACHE.has(key)) return LOOKUP_CACHE.get(key);
  try {
    const res = await fetch(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints`
    );
    if (!res.ok) return null;
    const json = await res.json();
    const list = (json.data || []).map(normalizeScryfallCard);
    if (list.length === 0) return null;
    let best = list[0];
    if (setCode && list.length > 1) {
      best = [...list].sort(
        (a, b) => editDistance(a.set, setCode) - editDistance(b.set, setCode)
      )[0];
    }
    LOOKUP_CACHE.set(key, best);
    return best;
  } catch {
    return null;
  }
}

// Mathematically exact inverse-transform mapper from DOM guide box -> raw <video> pixels.
// Uses the UNTRANSFORMED parent container so zoom is NEVER double-multiplied, and cleanly
// inverts scale(zoom) translate(panX%, panY%) scaleX(-1) rotate(180deg) + object-cover.
function mapDomRectToVideoRect(
  domRect,
  videoEl,
  { isMirroredView = false, rotateDeg = 0, zoom = 1, panX = 0, panY = 0 } = {}
) {
  const container = videoEl.parentElement;
  if (!container) return null;
  const cRect = container.getBoundingClientRect();
  const cW = cRect.width;
  const cH = cRect.height;
  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  if (!vw || !vh || !cW || !cH) return null;

  const videoAspect = vw / vh;
  const elemAspect = cW / cH;
  const renderW = videoAspect > elemAspect ? cH * videoAspect : cW;
  const scaleToVid = vw / renderW;

  // Guide box center relative to container center
  let gx = (domRect.left + domRect.right) / 2 - (cRect.left + cRect.right) / 2;
  let gy = (domRect.top + domRect.bottom) / 2 - (cRect.top + cRect.bottom) / 2;

  // Invert CSS transform: scale(zoom) translate(panX%, panY%) scaleX(flip) rotate(rot)
  gx /= zoom;
  gy /= zoom;
  gx -= (panX / 100) * cW;
  gy -= (panY / 100) * cH;
  if (isMirroredView) gx = -gx;
  if (rotateDeg === 180) {
    gx = -gx;
    gy = -gy;
  }

  const sw = Math.max(10, Math.round((domRect.width / zoom) * scaleToVid));
  const sh = Math.max(10, Math.round((domRect.height / zoom) * scaleToVid));
  const vx = vw / 2 + gx * scaleToVid;
  const vy = vh / 2 + gy * scaleToVid;

  const sx = Math.max(0, Math.min(vw - sw, Math.round(vx - sw / 2)));
  const sy = Math.max(0, Math.min(vh - sh, Math.round(vy - sh / 2)));
  return { sx, sy, sw, sh };
}

// Auto-polarizing preprocessor: detects dark borders (inverts white-on-black text)
// vs. bright full-art/borderless corners (keeps dark-on-light text crisp!).
function makePreprocessedCanvas(source, sx, sy, sw, sh, outW, outH, { flipH = false, rotateDeg = 0, autoInvert = false } = {}) {
  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d', { willReadFrequently: true });

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  if (flipH) ctx.scale(-1, 1);
  if (rotateDeg === 180) ctx.rotate(Math.PI);
  ctx.drawImage(source, sx, sy, sw, sh, -outW / 2, -outH / 2, outW, outH);
  ctx.restore();

  try {
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const d = imgData.data;
    const grays = new Uint8Array(outW * outH);
    let min = 255;
    let max = 0;
    let sum = 0;

    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      grays[p] = g;
      sum += g;
      if (g < min) min = g;
      if (g > max) max = g;
    }

    const avg = sum / grays.length;
    const shouldInvert = autoInvert && avg < 128; // dark border -> invert to black text on white!
    const span = Math.max(32, max - min);
    for (let p = 0, i = 0; p < grays.length; p++, i += 4) {
      // Smooth contrast stretch (preserves thin serif strokes like t/r/i instead of jagged clipping!)
      let norm = ((grays[p] - min) / span) * 255;
      if (shouldInvert) norm = 255 - norm;
      // Gentle S-curve contrast boost
      norm = Math.max(0, Math.min(255, (norm - 128) * 1.35 + 128));
      d[i] = d[i + 1] = d[i + 2] = norm;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // ignore
  }
  return c;
}

const DEMO_CARDS = ['Sol Ring', 'Lightning Bolt', 'Counterspell', 'Birds of Paradise'];

export function ScannerView({
  binders = [],
  decks = [],
  ownedMap = {},
  onCacheCards,
  onSelectPrint,
  onCommitBatch,
  onCommitBatchToDeck,
  onAddToWishlist,
  onNotify,
}) {
  const binderNames = binders.length ? binders.map((b) => b.name) : ['Staples', 'Trade Binder'];

  // Scan Mode: 'collection' | 'deck' | 'price'
  const [scanMode, setScanMode] = useState('collection');
  const [targetDeckId, setTargetDeckId] = useState(decks[0]?.id || '');
  const [alsoAddToVault, setAlsoAddToVault] = useState(true);
  const [hitThreshold, setHitThreshold] = useState(5); // 0 = off; highlights cards >= $threshold
  const [rightTab, setRightTab] = useState('queue'); // 'queue' | 'insight'
  const [mobilePane, setMobilePane] = useState('camera'); // 'camera' | 'queue' | 'insight' (zero-scroll mobile tabs!)
  const [inspectedCard, setInspectedCard] = useState(null); // card shown in Market & Combo Guide panel

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [facingMode, setFacingMode] = useState('environment');
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [mirrorMode, setMirrorMode] = useState('auto'); // 'auto' | 'normal' | 'mirrored'
  const [detectedMirror, setDetectedMirror] = useState(false);
  const [deskMode, setDeskMode] = useState(false); // Insta360 DeskView / flat-table steady-capture mode
  const [rotateDeg, setRotateDeg] = useState(0); // 0 | 180 (upside-down desk cards!)
  const [zoom, setZoom] = useState(1); // 1.0 - 5.0x zoom for mounted overhead cams
  const [panX, setPanX] = useState(0); // % offset (-35 to +35) when zoomed in
  const [panY, setPanY] = useState(0);
  const [hwZoomRange, setHwZoomRange] = useState(null); // { min, max, step } when camera supports native zoom
  const [isSteady, setIsSteady] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [ocrStatus, setOcrStatus] = useState('');
  const [lastDetectedText, setLastDetectedText] = useState('');
  const [lastPrintRead, setLastPrintRead] = useState('');
  const [lastMatchSource, setLastMatchSource] = useState('');
  const [titleCropPreview, setTitleCropPreview] = useState('');
  const [footerCropPreview, setFooterCropPreview] = useState('');
  const [scanLog, setScanLog] = useState([]);
  const [showDiagnostics, setShowDiagnostics] = useState(false); // collapsed by default — keeps UI spotless!
  const [manualQuery, setManualQuery] = useState('');

  const [defaultBinder, setDefaultBinder] = useState(binderNames[0] || 'Staples');
  const [defaultCondition, setDefaultCondition] = useState('NM');
  const [defaultFoil, setDefaultFoil] = useState(false);

  const [queue, setQueue] = useState([]);
  const [pickingPrintForId, setPickingPrintForId] = useState(null);
  const [lastScannedItem, setLastScannedItem] = useState(null); // live HUD pill for mobile camera view

  const videoRef = useRef(null);
  const titleGuideRef = useRef(null);
  const footerGuideRef = useRef(null);
  const queueSectionRef = useRef(null);
  const streamRef = useRef(null);
  const titleWorkerRef = useRef(null);
  const footerWorkerRef = useRef(null);
  const detectedMirrorRef = useRef(false);
  const lastMatchedNameRef = useRef('');
  const lastMatchedAtRef = useRef(0);
  const busyRef = useRef(false);
  const prevThumbRef = useRef(null);
  const steadyTicksRef = useRef(0);
  const snappedWhileSteadyRef = useRef(false);

  const isMirroredView = mirrorMode === 'mirrored' || (mirrorMode === 'auto' && detectedMirror);

  useEffect(() => {
    return () => {
      stopCamera();
      titleWorkerRef.current?.terminate?.().catch(() => {});
      footerWorkerRef.current?.terminate?.().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (cameraActive) startCamera(facingMode);
  }, [facingMode]);

  // Continuous Auto-Scan OR Desk Mode steady-frame auto-trigger
  useEffect(() => {
    if (!cameraActive || (!autoScan && !deskMode)) return;

    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || busyRef.current) return;

      if (deskMode) {
        // Measure tiny frame-to-frame motion delta; auto-snap once card rests steady on desk!
        const tiny = document.createElement('canvas');
        tiny.width = 48;
        tiny.height = 36;
        const tctx = tiny.getContext('2d', { willReadFrequently: true });
        tctx.drawImage(video, 0, 0, 48, 36);
        const cur = tctx.getImageData(0, 0, 48, 36).data;
        if (prevThumbRef.current) {
          let diff = 0;
          for (let i = 0; i < cur.length; i += 8) {
            diff += Math.abs(cur[i] - prevThumbRef.current[i]);
          }
          const avgDiff = diff / (cur.length / 8);
          if (avgDiff < 5.5) {
            steadyTicksRef.current += 1;
            setIsSteady(true);
            if (steadyTicksRef.current >= 2 && !snappedWhileSteadyRef.current && autoScan) {
              snappedWhileSteadyRef.current = true;
              captureAndReadFrame(true);
            }
          } else {
            steadyTicksRef.current = 0;
            snappedWhileSteadyRef.current = false;
            setIsSteady(false);
          }
        }
        prevThumbRef.current = new Uint8ClampedArray(cur);
      } else if (autoScan) {
        captureAndReadFrame(true);
      }
    }, deskMode ? 420 : 2100);

    return () => clearInterval(timer);
  }, [cameraActive, autoScan, deskMode, defaultBinder, defaultCondition, defaultFoil, soundOn, mirrorMode, rotateDeg, zoom]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraActive(false);
    setAutoScan(false);
    setIsSteady(false);
  };

  // Dedicated fast workers with single-flight lock so concurrent calls never spawn duplicate WASM workers
  const workersInitRef = useRef(null);
  const getWorkers = async () => {
    if (titleWorkerRef.current && footerWorkerRef.current) {
      return { titleWorker: titleWorkerRef.current, footerWorker: footerWorkerRef.current };
    }
    if (workersInitRef.current) return workersInitRef.current;
    workersInitRef.current = (async () => {
      setOcrStatus('loading');
      try {
        const { createWorker, PSM } = await import('tesseract.js');
        if (!titleWorkerRef.current) {
          const tw = await createWorker('eng');
          await tw.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_LINE,
            tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789,'- ",
          });
          titleWorkerRef.current = tw;
        }
        if (!footerWorkerRef.current) {
          const fw = await createWorker('eng');
          await fw.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
            tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/★*• ',
          });
          footerWorkerRef.current = fw;
        }
        setOcrStatus('');
        return { titleWorker: titleWorkerRef.current, footerWorker: footerWorkerRef.current };
      } finally {
        workersInitRef.current = null;
      }
    })();
    return workersInitRef.current;
  };

  const startCamera = async (mode = facingMode, deviceId = selectedDeviceId) => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available here. Upload card photos or use quick lookup below.');
      return;
    }
    try {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      const videoConstraints = deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        : { facingMode: { ideal: mode }, width: { ideal: 1920 }, height: { ideal: 1080 } };
      const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if (navigator.mediaDevices.enumerateDevices) {
        const all = await navigator.mediaDevices.enumerateDevices();
        const cams = all.filter((d) => d.kind === 'videoinput');
        setVideoDevices(cams);
        const activeTrack = stream.getVideoTracks()[0];
        const activeId = activeTrack?.getSettings?.().deviceId;
        if (activeId) setSelectedDeviceId(activeId);

        // Detect native hardware zoom capability (crisper than digital zoom on 4K webcams!)
        const caps = activeTrack?.getCapabilities?.();
        if (caps?.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
          setHwZoomRange({ min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1 });
        } else {
          setHwZoomRange(null);
        }

        // Auto-enable Desk Mode helper when user selects Insta360 DeskView virtual cam
        const activeLabel = (activeTrack?.label || '').toLowerCase();
        if (activeLabel.includes('deskview')) {
          setDeskMode(true);
        }
      }
      detectedMirrorRef.current = false;
      setDetectedMirror(false);
      setCameraActive(true);
      getWorkers().catch(() => {});
    } catch {
      setCameraError('Camera permission denied or no camera detected. You can upload photos or use quick lookup below.');
      setCameraActive(false);
    }
  };

  const pushCardToQueue = (card, { isAuto = false, foilHint = false, forceQueue = false } = {}) => {
    const now = Date.now();
    if (isAuto && card.name === lastMatchedNameRef.current && now - lastMatchedAtRef.current < 4200) {
      return false;
    }
    lastMatchedNameRef.current = card.name;
    lastMatchedAtRef.current = now;
    onCacheCards?.([card]);
    setInspectedCard(card);

    const finalFoil = defaultFoil || foilHint;
    const estUnit = finalFoil ? card.usdFoil ?? (card.usd || 0) * 1.65 : card.usd || 0;
    const isHit = hitThreshold > 0 && estUnit >= hitThreshold;

    if (soundOn) playScanChime(isHit);
    if (navigator.vibrate) navigator.vibrate(isHit ? [30, 40, 30] : 25);

    const previewEntry = {
      id: `preview-${Date.now()}`,
      card,
      qty: 1,
      foil: finalFoil,
      condition: defaultCondition,
      binder: defaultBinder,
      isPriceCheck: scanMode === 'price',
    };

    // In Price Check mode, update floating mobile HUD AND inspect panel WITHOUT cluttering the queue
    if (scanMode === 'price' && !forceQueue) {
      setLastScannedItem(previewEntry);
      setRightTab('insight');
      return true;
    }

    const itemId = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let createdOrUpdated = {
      id: itemId,
      card,
      qty: 1,
      foil: finalFoil,
      condition: defaultCondition,
      binder: defaultBinder,
    };

    setQueue((prev) => {
      const idx = prev.findIndex(
        (item) =>
          item.card.name === card.name &&
          item.card.set === card.set &&
          String(item.card.collectorNumber) === String(card.collectorNumber) &&
          item.foil === finalFoil &&
          item.condition === defaultCondition &&
          item.binder === defaultBinder
      );
      if (idx >= 0) {
        const copy = [...prev];
        const updated = { ...copy[idx], qty: copy[idx].qty + 1 };
        copy[idx] = updated;
        createdOrUpdated = updated;
        return copy;
      }
      return [createdOrUpdated, ...prev];
    });
    setLastScannedItem(createdOrUpdated);
    return true;
  };

  // Hybrid zoom: uses camera hardware zoom up to 4x (sharpest 4K pixels)
  // AND layers digital CSS/crop zoom above 4x so 5x–8x actually zooms closer!
  const hwZoomCap = 4;
  const hwPart = hwZoomRange ? Math.min(zoom, hwZoomCap) : 1;
  const digitalZoom = hwZoomRange ? (zoom > hwZoomCap ? zoom / hwZoomCap : 1) : zoom;

  const applyZoom = (val) => {
    const next = Math.max(1, Math.min(8, Number(val)));
    setZoom(next);
    if (next <= hwZoomCap) {
      setPanX(0);
      setPanY(0);
    }
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (track && hwZoomRange) {
      const ratio = Math.min(1, (next - 1) / (hwZoomCap - 1));
      const target = hwZoomRange.min + ratio * (hwZoomRange.max - hwZoomRange.min);
      track.applyConstraints({ advanced: [{ zoom: target }] }).catch(() => {});
    }
  };

  const isLikelyRearCamera = () => {
    const active = videoDevices.find((d) => d.deviceId === selectedDeviceId);
    const label = (active?.label || '').toLowerCase();
    return label.includes('back') || label.includes('rear') || label.includes('environment');
  };

  const recordLog = (entry) => {
    setScanLog((prev) => [{ id: Date.now() + Math.random(), ...entry }, ...prev].slice(0, 5));
  };

  const captureAndReadFrame = async (isAuto = false) => {
    const video = videoRef.current;
    const titleEl = titleGuideRef.current;
    const footerEl = footerGuideRef.current;
    if (!video || !titleEl || !footerEl || video.readyState < 2 || busyRef.current) return;

    busyRef.current = true;
    try {
      const { titleWorker, footerWorker } = await getWorkers();
      setOcrStatus('scanning');

      const tryMirroredFirst =
        mirrorMode === 'mirrored' || (mirrorMode === 'auto' && detectedMirrorRef.current);

      const effectivePanX = digitalZoom > 1 ? panX : 0;
      const effectivePanY = digitalZoom > 1 ? panY : 0;
      const mapOpts = {
        isMirroredView,
        rotateDeg,
        zoom: digitalZoom,
        panX: effectivePanX,
        panY: effectivePanY,
      };
      const titleRect = mapDomRectToVideoRect(titleEl.getBoundingClientRect(), video, mapOpts);
      const footerRect = mapDomRectToVideoRect(footerEl.getBoundingClientRect(), video, mapOpts);
      if (!titleRect || !footerRect) {
        setOcrStatus('miss');
        return;
      }

      // Higher-res upscaled crop canvases keep thin MTG serif letters razor sharp for Tesseract
      const titleCanvas = makePreprocessedCanvas(
        video,
        titleRect.sx,
        titleRect.sy,
        titleRect.sw,
        titleRect.sh,
        600,
        120,
        { flipH: isMirroredView, rotateDeg, autoInvert: true }
      );
      const footerCanvas = makePreprocessedCanvas(
        video,
        footerRect.sx,
        footerRect.sy,
        footerRect.sw,
        footerRect.sh,
        520,
        150,
        { flipH: isMirroredView, rotateDeg, autoInvert: true }
      );

      const titlePng = titleCanvas.toDataURL('image/png');
      const footerPng = footerCanvas.toDataURL('image/png');
      setTitleCropPreview(titlePng);
      setFooterCropPreview(footerPng);

      // Capture a compact JPEG snapshot of the raw full frame for live dev diagnostics
      let rawFrameJpg = null;
      if (import.meta.env.DEV) {
        try {
          const snap = document.createElement('canvas');
          snap.width = 640;
          snap.height = Math.round((video.videoHeight / video.videoWidth) * 640) || 360;
          snap.getContext('2d').drawImage(video, 0, 0, snap.width, snap.height);
          rawFrameJpg = snap.toDataURL('image/jpeg', 0.65);
        } catch {
          // ignore
        }
      }

      const [tRes, fRes] = await Promise.all([
        titleWorker.recognize(titleCanvas),
        footerWorker.recognize(footerCanvas),
      ]);

      let rawTitle = cleanOcrTitle(tRes?.data?.text || '');
      let titleConf = tRes?.data?.confidence || 0;
      let footerInfo = parseFooterPrintInfo(fRes?.data?.text || '');

      let [exactCard, fuzzyCard] = await Promise.all([
        footerInfo.setCode && footerInfo.collectorNumber
          ? fetchExactPrint(footerInfo.setCode, footerInfo.collectorNumber)
          : Promise.resolve(null),
        rawTitle.length >= 3 ? fuzzyLookupScryfall(rawTitle) : Promise.resolve(null),
      ]);

      // Auto-detect backwards desktop webcam (skip on rear phone cams!)
      const canFlipAuto = mirrorMode === 'auto' && !isLikelyRearCamera();
      if (canFlipAuto && !exactCard && (!fuzzyCard || titleConf < 60)) {
        const oppMirror = !isMirroredView;
        const oppTitleCanvas = makePreprocessedCanvas(
          video,
          titleRect.sx,
          titleRect.sy,
          titleRect.sw,
          titleRect.sh,
          420,
          96,
          { flipH: oppMirror, rotateDeg, autoInvert: true }
        );
        const oppRes = await titleWorker.recognize(oppTitleCanvas);
        const oppTitle = cleanOcrTitle(oppRes?.data?.text || '');
        const oppMatch = oppTitle.length >= 3 ? await fuzzyLookupScryfall(oppTitle) : null;

        if (oppMatch && (!fuzzyCard || (oppRes?.data?.confidence || 0) > titleConf + 8)) {
          rawTitle = oppTitle;
          fuzzyCard = oppMatch;
          setTitleCropPreview(oppTitleCanvas.toDataURL('image/png'));
          detectedMirrorRef.current = oppMirror;
          setDetectedMirror(oppMirror);
        }
      }

      // Priority:
      // 1) Title + collector number refinement (safest against full-art set-code misreads!)
      // 2) Exact set + collector number match (when title matches or title wasn't readable)
      // 3) Fuzzy title match
      let finalCard = null;
      let matchSource = '';

      if (fuzzyCard && footerInfo.collectorNumber) {
        const refined = await refinePrintByCollectorNumber(
          fuzzyCard.name,
          footerInfo.collectorNumber,
          footerInfo.setCode
        );
        if (refined) {
          finalCard = refined;
          matchSource = 'title+cn';
        }
      }

      if (!finalCard && exactCard) {
        finalCard = exactCard;
        matchSource = 'exact-print';
      } else if (!finalCard && fuzzyCard) {
        finalCard = fuzzyCard;
        matchSource = 'title';
      }

      setLastDetectedText(finalCard?.name || rawTitle);
      setLastPrintRead(
        [footerInfo.setCode, footerInfo.collectorNumber ? `#${footerInfo.collectorNumber}` : null]
          .filter(Boolean)
          .join(' ') || footerInfo.rawText.slice(0, 20)
      );
      setLastMatchSource(matchSource);

      recordLog({
        rawTitle: rawTitle || '—',
        rawFooter: footerInfo.rawText || '—',
        matched: finalCard ? `${finalCard.name} (${finalCard.set} #${finalCard.collectorNumber})` : 'No match',
        source: matchSource || 'miss',
      });

      // Stream live OCR telemetry & cropped PNGs to local dev bridge for inspection
      if (import.meta.env.DEV) {
        const activeCam = videoDevices.find((d) => d.deviceId === selectedDeviceId);
        fetch('/__scan-log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device: /iphone|ipad|android|mobile/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
            cameraLabel: activeCam?.label || 'unknown',
            videoSize: `${video.videoWidth}x${video.videoHeight}`,
            mirror: isMirroredView,
            rotateDeg,
            zoom,
            pan: [panX, panY],
            deskMode,
            rawTitle,
            titleConf: Math.round(titleConf),
            rawFooter: fRes?.data?.text || '',
            footerConf: Math.round(fRes?.data?.confidence || 0),
            parsedFooter: footerInfo,
            matched: finalCard ? `${finalCard.name} (${finalCard.set} #${finalCard.collectorNumber})` : null,
            matchSource: matchSource || 'miss',
            titleRect,
            footerRect,
            titleCrop: titlePng,
            footerCrop: footerPng,
            rawFrame: rawFrameJpg,
          }),
        }).catch(() => {});
      }

      if (finalCard) {
        pushCardToQueue(finalCard, { isAuto, foilHint: footerInfo.foilHint });
        setOcrStatus('matched');
        setTimeout(() => setOcrStatus(''), 1200);
      } else {
        setOcrStatus('miss');
      }
    } catch {
      setOcrStatus('miss');
    } finally {
      busyRef.current = false;
    }
  };

  const handleFileUpload = async (e) => {
    const files = [...(e.target.files || [])];
    if (!files.length || busyRef.current) return;
    busyRef.current = true;
    try {
      const { titleWorker, footerWorker } = await getWorkers();

      for (const file of files) {
        await new Promise((resolve) => {
          const img = new Image();
          img.onload = async () => {
            try {
              setOcrStatus('scanning');
              const titleCanvas = makePreprocessedCanvas(
                img,
                img.width * 0.05,
                img.height * 0.04,
                img.width * 0.85,
                img.height * 0.11,
                420,
                96,
                { autoInvert: true }
              );
              const footerCanvas = makePreprocessedCanvas(
                img,
                img.width * 0.03,
                img.height * 0.88,
                img.width * 0.52,
                img.height * 0.11,
                380,
                120,
                { autoInvert: true }
              );
              setTitleCropPreview(titleCanvas.toDataURL('image/png'));
              setFooterCropPreview(footerCanvas.toDataURL('image/png'));

              const [tRes, fRes] = await Promise.all([
                titleWorker.recognize(titleCanvas),
                footerWorker.recognize(footerCanvas),
              ]);
              const rawTitle = cleanOcrTitle(tRes?.data?.text || '');
              const footer = parseFooterPrintInfo(fRes?.data?.text || '');

              const [exactCard, fuzzyCard] = await Promise.all([
                footer.setCode && footer.collectorNumber
                  ? fetchExactPrint(footer.setCode, footer.collectorNumber)
                  : Promise.resolve(null),
                rawTitle.length >= 3 ? fuzzyLookupScryfall(rawTitle) : Promise.resolve(null),
              ]);

              let finalCard = null;
              let source = '';
              if (fuzzyCard && footer.collectorNumber) {
                finalCard = await refinePrintByCollectorNumber(fuzzyCard.name, footer.collectorNumber, footer.setCode);
                if (finalCard) source = 'title+cn';
              }
              if (!finalCard && exactCard) {
                finalCard = exactCard;
                source = 'exact-print';
              } else if (!finalCard && fuzzyCard) {
                finalCard = fuzzyCard;
                source = 'title';
              }

              recordLog({
                rawTitle: rawTitle || '—',
                rawFooter: footer.rawText || '—',
                matched: finalCard ? `${finalCard.name} (${finalCard.set} #${finalCard.collectorNumber})` : 'No match',
                source: source || 'miss',
              });

              if (finalCard) {
                setLastDetectedText(finalCard.name);
                setLastPrintRead(`${finalCard.set} #${finalCard.collectorNumber}`);
                setLastMatchSource(source);
                pushCardToQueue(finalCard, { isAuto: false, foilHint: footer.foilHint });
                setOcrStatus('matched');
              } else {
                setOcrStatus('miss');
              }
            } finally {
              URL.revokeObjectURL(img.src);
              resolve();
            }
          };
          img.onerror = () => {
            URL.revokeObjectURL(img.src);
            resolve();
          };
          img.src = URL.createObjectURL(file);
        });
      }
    } finally {
      busyRef.current = false;
      e.target.value = '';
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    setOcrStatus('scanning');
    const direct = manualQuery.trim().match(/^([a-z0-9]{3,5})\s+#?([a-z0-9★\-]{1,6})$/i);
    let match = null;
    if (direct) match = await fetchExactPrint(direct[1], direct[2]);
    if (!match) match = await fuzzyLookupScryfall(manualQuery.trim());
    if (match) {
      pushCardToQueue(match, { isAuto: false });
      setLastDetectedText(match.name);
      setLastPrintRead(`${match.set} #${match.collectorNumber}`);
      setLastMatchSource(direct ? 'exact-print' : 'title');
      setManualQuery('');
      setOcrStatus('matched');
      setTimeout(() => setOcrStatus(''), 1000);
    } else {
      setOcrStatus('miss');
      onNotify?.(`No card matched "${manualQuery}"`);
    }
  };

  const handleDemoBulkScan = async () => {
    setOcrStatus('scanning');
    for (const name of DEMO_CARDS) {
      const card = await fuzzyLookupScryfall(name);
      if (card) pushCardToQueue(card, { isAuto: false });
    }
    setOcrStatus('matched');
    setTimeout(() => setOcrStatus(''), 1200);
    onNotify?.('Loaded 4 sample cards into the scan queue');
  };

  const handleCommit = () => {
    if (queue.length === 0) return;
    if (scanMode === 'deck' && targetDeckId && decks.some((d) => d.id === targetDeckId) && onCommitBatchToDeck) {
      onCommitBatchToDeck(targetDeckId, queue, alsoAddToVault);
    } else {
      onCommitBatch(queue);
    }
    setQueue([]);
    setLastScannedItem(null);
  };

  const getDeckNeeds = (cardName) => {
    const owned = ownedMap[cardName] || 0;
    return decks
      .map((d) => {
        const req = d.cards
          .filter((c) => c.name === cardName && c.board !== 'sideboard' && !c.proxy)
          .reduce((s, c) => s + c.qty, 0);
        return req > owned ? { deck: d.name, missing: req - owned } : null;
      })
      .filter(Boolean);
  };

  const hitCount = queue.reduce((s, item) => {
    const unit = item.foil ? item.card.usdFoil ?? (item.card.usd || 0) * 1.65 : item.card.usd || 0;
    return s + (hitThreshold > 0 && unit >= hitThreshold ? item.qty : 0);
  }, 0);

  const totalBatchCopies = queue.reduce((s, item) => s + item.qty, 0);
  const totalBatchValue = queue.reduce((s, item) => {
    const unit = item.foil ? item.card.usdFoil ?? (item.card.usd || 0) * 1.65 : item.card.usd || 0;
    return s + unit * item.qty;
  }, 0);
  const avgCardValue = totalBatchCopies > 0 ? totalBatchValue / totalBatchCopies : 0;
  const targetDeckObj = decks.find((d) => d.id === targetDeckId);

  const printTarget =
    queue.find((item) => item.id === pickingPrintForId) ||
    (lastScannedItem && lastScannedItem.id === pickingPrintForId ? lastScannedItem : null);

  const videoTransform = [
    digitalZoom !== 1 ? `scale(${digitalZoom})` : '',
    digitalZoom > 1 && (panX !== 0 || panY !== 0) ? `translate(${panX}%, ${panY}%)` : '',
    isMirroredView ? 'scaleX(-1)' : '',
    rotateDeg ? `rotate(${rotateDeg}deg)` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="animate-view space-y-4 lg:space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-3 lg:pb-5">
        <div className="hidden sm:block">
          <h1 className="text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Bulk Scanner
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
            Supports regular & full-art cards, 2-line collector footers, and flat-table Desk Mode for overhead webcams.
          </p>
        </div>

        {/* Mobile compact title row */}
        <div className="flex sm:hidden items-center justify-between w-full">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] leading-none">
            Scanner
          </h1>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSoundOn((v) => !v)}
              className="p-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] cursor-pointer"
              title={soundOn ? 'Mute scan chime' : 'Enable scan chime'}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={handleDemoBulkScan}
              className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium cursor-pointer"
            >
              Sample
            </button>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          <button
            onClick={() => {
              const next = !deskMode;
              setDeskMode(next);
              if (next && zoom < 2) applyZoom(2.5);
              if (next && !cameraActive) return;
              // Automatically jump to a DeskView virtual camera if the OS exposes one!
              const dv = videoDevices.find((d) => /deskview|overhead/i.test(d.label || ''));
              if (next && dv && dv.deviceId !== selectedDeviceId) {
                setSelectedDeviceId(dv.deviceId);
                startCamera(facingMode, dv.deviceId);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-[12.5px] font-medium transition-colors cursor-pointer ${
              deskMode
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
            title="Steady-frame auto-capture for top-down Insta360 DeskView scanning"
          >
            <MonitorDown className="w-3.5 h-3.5" />
            Desk Mode
          </button>
          <button
            onClick={() => setSoundOn((v) => !v)}
            className="p-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
            title={soundOn ? 'Mute scan chime' : 'Enable scan chime'}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            onClick={handleDemoBulkScan}
            className="px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Sample Batch
          </button>
        </div>
      </div>

      {/* Zero-Scroll Mobile Pane Switcher (Camera / Queue / Value & Combos) */}
      <div className="lg:hidden grid grid-cols-3 gap-1 p-1 rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] text-[12px] font-medium">
        <button
          onClick={() => setMobilePane('camera')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
            mobilePane === 'camera'
              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
              : 'text-[var(--ink-muted)]'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          Camera
        </button>
        <button
          onClick={() => {
            setMobilePane('queue');
            setRightTab('queue');
          }}
          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
            mobilePane === 'queue'
              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
              : 'text-[var(--ink-muted)]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Queue ({totalBatchCopies})
        </button>
        <button
          onClick={() => {
            setMobilePane('insight');
            setRightTab('insight');
          }}
          className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
            mobilePane === 'insight'
              ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
              : 'text-[var(--ink-muted)]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Value
        </button>
      </div>

      {/* Desk Mode Helper Banner */}
      {deskMode && (
        <div className="space-y-3 px-4 py-3.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[var(--ink-secondary)]">
              <strong className="text-[var(--ink)]">Desk Mode active:</strong> Browsers can’t tilt the Insta360 gimbal directly — switch to <strong>DeskView</strong> inside Insta360 Link Controller once, then use Zoom & Pan below to fill the frame cleanly.
            </div>
            <span
              className={`font-mono-num text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                isSteady
                  ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                  : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
              }`}
            >
              {isSteady ? 'Steady' : 'Moving'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--line)] font-mono-num text-[11.5px]">
            {/* Zoom Presets + Slider (1x to 8x) */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[var(--ink-muted)]">
                Zoom {zoom.toFixed(1)}× {hwZoomRange ? '(HW)' : ''}
              </span>
              <input
                type="range"
                min={1}
                max={8}
                step={0.1}
                value={zoom}
                onChange={(e) => applyZoom(e.target.value)}
                className="w-28 accent-[var(--ink)] cursor-pointer"
              />
              {[1, 2, 3, 4, 6, 8].map((z) => (
                <button
                  key={z}
                  onClick={() => applyZoom(z)}
                  className={`px-2 py-0.5 rounded-full border cursor-pointer ${
                    Math.abs(zoom - z) < 0.25
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'border-[var(--line)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>

            {/* Pan Controls (when digitally zoomed > 1x) */}
            {digitalZoom > 1 && (
              <div className="flex items-center gap-1.5">
                <span className="text-[var(--ink-muted)] mr-0.5">Pan</span>
                <button onClick={() => setPanX((x) => Math.min(35, x + 5))} className="px-2 py-0.5 rounded border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer">←</button>
                <button onClick={() => setPanX((x) => Math.max(-35, x - 5))} className="px-2 py-0.5 rounded border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer">→</button>
                <button onClick={() => setPanY((y) => Math.min(35, y + 5))} className="px-2 py-0.5 rounded border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer">↑</button>
                <button onClick={() => setPanY((y) => Math.max(-35, y - 5))} className="px-2 py-0.5 rounded border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer">↓</button>
                {(panX !== 0 || panY !== 0) && (
                  <button
                    onClick={() => { setPanX(0); setPanY(0); }}
                    className="ml-1 text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer"
                  >
                    Center
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Camera Viewfinder + Bulk Queue (zero-scroll pane switch on mobile!) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        <div className={`lg:col-span-7 space-y-3 lg:space-y-4 ${mobilePane !== 'camera' ? 'hidden lg:block' : ''}`}>
          {/* Scan Destination Mode + Defaults */}
          <div className="space-y-2.5 p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[12.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12px]">
                {[
                  ['collection', 'To Collection'],
                  ['deck', 'To Deck'],
                  ['price', 'Price Check'],
                ].map(([mode, label]) => (
                  <button
                    key={mode}
                    onClick={() => {
                      setScanMode(mode);
                      setRightTab(mode === 'price' ? 'insight' : 'queue');
                    }}
                    className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                      scanMode === mode
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11.5px] font-mono-num text-[var(--ink-secondary)]">
                Pull ≥
                <select
                  value={hitThreshold}
                  onChange={(e) => setHitThreshold(Number(e.target.value))}
                  className="px-2 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] cursor-pointer"
                >
                  <option value={0}>Off</option>
                  <option value={2}>{formatUSD(2)}</option>
                  <option value={5}>{formatUSD(5)}</option>
                  <option value={10}>{formatUSD(10)}</option>
                  <option value={25}>{formatUSD(25)}</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--line)]">
              {scanMode === 'deck' ? (
                <>
                  <select
                    value={targetDeckId}
                    onChange={(e) => setTargetDeckId(e.target.value)}
                    className="pl-2.5 pr-6 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-medium cursor-pointer max-w-[225px] truncate"
                  >
                    {decks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.format})
                      </option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={alsoAddToVault}
                      onChange={(e) => setAlsoAddToVault(e.target.checked)}
                      className="accent-[var(--ink)] w-3.5 h-3.5"
                    />
                    Also add to Vault
                  </label>
                </>
              ) : (
                <select
                  value={defaultBinder}
                  onChange={(e) => setDefaultBinder(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] cursor-pointer"
                >
                  {binderNames.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              )}
              <select
                value={defaultCondition}
                onChange={(e) => setDefaultCondition(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num cursor-pointer"
              >
                {['NM', 'LP', 'MP', 'HP'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <button
                onClick={() => setDefaultFoil((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                  defaultFoil
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--bg)] border-[var(--line-strong)] text-[var(--ink-secondary)]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Foil
              </button>
            </div>
          </div>

          {/* Camera Viewport — compact max-h on mobile so camera + live HUD fit above bottom bar without scrolling! */}
          <div className="relative rounded-2xl overflow-hidden border border-[var(--line)] bg-[#0f1012] aspect-[4/3] max-h-[44dvh] lg:max-h-none w-full lg:aspect-[16/9] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ transform: videoTransform || 'none' }}
              className={`w-full h-full object-cover transition-transform duration-200 ${
                cameraActive ? 'opacity-100' : 'opacity-0'
              }`}
            />

            {/* Mobile Top-Right Live Queue Chip (switches pane instantaneously — zero scrolling!) */}
            {queue.length > 0 && (
              <button
                onClick={() => {
                  setMobilePane('queue');
                  setRightTab('queue');
                }}
                className="lg:hidden absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 border border-white/20 text-white text-[11.5px] font-mono-num backdrop-blur-md cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                {totalBatchCopies} · {formatUSD(totalBatchValue)}
              </button>
            )}

            {/* Dual Alignment Frame Overlay: Tighter Title (avoids mana pips) + Raised Set # (avoids desk mat!) */}
            {cameraActive && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="relative h-[74%] sm:h-[72%] aspect-[63/88] rounded-[14px] border border-white/60 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  <div
                    ref={titleGuideRef}
                    className={`absolute top-[4%] left-[5.5%] right-[22%] h-[8.5%] rounded-[5px] border border-white/90 bg-white/10 overflow-hidden ${
                      ocrStatus === 'scanning' ? 'scan-laser' : ''
                    }`}
                  >
                    <span className="absolute -top-4 left-0 font-mono-num text-[9px] uppercase tracking-[0.08em] text-white/80">
                      Title
                    </span>
                  </div>

                  {/* Bottom-Left Set # box tucked snugly inside the bottom black border */}
                  <div
                    ref={footerGuideRef}
                    className={`absolute bottom-[3%] left-[3.5%] w-[56%] h-[10%] rounded-[4px] border border-[#dcc072]/95 bg-[#dcc072]/15 overflow-hidden ${
                      ocrStatus === 'scanning' ? 'scan-laser' : ''
                    }`}
                  >
                    <span className="absolute -top-4 left-0 font-mono-num text-[9px] uppercase tracking-[0.08em] text-[#dcc072] whitespace-nowrap">
                      Set # (1 or 2 lines)
                    </span>
                  </div>

                  <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-num text-[10.5px] text-white/90">
                    {ocrStatus === 'loading'
                      ? 'Warming up dual OCR…'
                      : ocrStatus === 'scanning'
                      ? 'Reading title & set #…'
                      : ocrStatus === 'matched'
                      ? `Matched: ${lastDetectedText}`
                      : ocrStatus === 'miss'
                      ? 'Hold steady & fill the frame'
                      : deskMode
                      ? autoScan
                        ? isSteady
                          ? 'Steady — swap card to scan next'
                          : 'Waiting for card to settle…'
                        : 'Desk Mode ready · click Snap or Auto-Scan'
                      : 'Fill the card frame · tap Snap'}
                  </span>
                </div>
              </div>
            )}

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 text-white/90 space-y-4">
                <div className="w-12 h-12 rounded-2xl border border-white/20 bg-white/10 flex items-center justify-center">
                  <ScanLine className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <div className="text-[16px] font-semibold">Camera Bulk Scanner</div>
                  <p className="text-[12.5px] text-white/70">
                    {cameraError || 'Dual-zone auto-polarizing OCR reads regular and full-art cards, 2-line footers, and flat DeskView layouts.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => startCamera(facingMode)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#15171a] text-[13px] font-medium hover:bg-white/90 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Enable Camera
                  </button>
                  <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/12 border border-white/25 text-white text-[13px] font-medium hover:bg-white/20 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Upload Photos
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      capture="environment"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Camera Action Controls */}
          {cameraActive && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => captureAndReadFrame(false)}
                    disabled={ocrStatus === 'scanning' || ocrStatus === 'loading'}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {ocrStatus === 'scanning' || ocrStatus === 'loading' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Camera className="w-4 h-4" />
                    )}
                    Snap Card
                  </button>
                  <button
                    onClick={() => {
                      snappedWhileSteadyRef.current = false;
                      setAutoScan((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border text-[13px] font-medium cursor-pointer transition-colors ${
                      autoScan
                        ? 'bg-[var(--positive-soft)] border-[var(--positive)] text-[var(--positive)]'
                        : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${autoScan ? 'bg-[var(--positive)] animate-pulse' : 'bg-[var(--ink-muted)]'}`} />
                    {autoScan ? (deskMode ? 'Steady Auto On' : 'Auto-Scan On') : 'Auto-Scan'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {videoDevices.length > 1 && (
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedDeviceId(nextId);
                        startCamera(facingMode, nextId);
                      }}
                      className="px-2.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11.5px] max-w-[155px] truncate cursor-pointer"
                      aria-label="Select camera"
                    >
                      {videoDevices.map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || `Camera ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => setRotateDeg((r) => (r === 0 ? 180 : 0))}
                    className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-full border text-[11px] font-mono-num cursor-pointer ${
                      rotateDeg === 180
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                        : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                    }`}
                    title="Rotate 180° for upside-down desk cards"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    {rotateDeg}°
                  </button>
                  <button
                    onClick={() => {
                      const next =
                        mirrorMode === 'auto'
                          ? 'mirrored'
                          : mirrorMode === 'mirrored'
                          ? 'normal'
                          : 'auto';
                      setMirrorMode(next);
                      if (next !== 'auto') {
                        detectedMirrorRef.current = next === 'mirrored';
                        setDetectedMirror(next === 'mirrored');
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-full border text-[11px] font-mono-num cursor-pointer ${
                      isMirroredView
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                        : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                    }`}
                    title="Cycle horizontal flip: Auto / Mirrored / Normal"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    {mirrorMode === 'auto'
                      ? detectedMirror
                        ? 'Auto: Flip'
                        : 'Auto'
                      : mirrorMode === 'mirrored'
                      ? 'Mirrored'
                      : 'Normal'}
                  </button>
                  <button
                    onClick={() => {
                      setSelectedDeviceId('');
                      setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'));
                    }}
                    className="p-2.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] cursor-pointer"
                    title="Flip camera"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={stopCamera}
                    className="p-2.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--danger)] cursor-pointer"
                    title="Stop camera"
                  >
                    <CameraOff className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Dual Live OCR Crop Previews + Collapsed-by-default Diagnostics */}
              {(titleCropPreview || footerCropPreview || scanLog.length > 0) && (
                <div className="glass-panel rounded-xl border border-[var(--line)] overflow-hidden">
                  {(titleCropPreview || footerCropPreview) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 text-[11.5px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {titleCropPreview && (
                          <img src={titleCropPreview} alt="Title crop" className="h-8 max-w-[105px] rounded border border-[var(--line)] bg-white object-contain shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">
                            Title · {isMirroredView ? 'Un-mirrored' : 'Forward'}
                          </div>
                          <div className="font-mono-num text-[var(--ink)] font-medium truncate">
                            {lastDetectedText || '—'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 min-w-0 sm:border-l border-[var(--line)] sm:pl-2.5">
                        {footerCropPreview && (
                          <img src={footerCropPreview} alt="Print number crop" className="h-8 max-w-[105px] rounded border border-[var(--line)] bg-white object-contain shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono-num uppercase text-[var(--ink-muted)]">
                            Set # · {lastMatchSource === 'exact-print' ? 'Exact' : lastMatchSource === 'title+cn' ? 'Refined' : 'Auto'}
                          </div>
                          <div className="font-mono-num text-[var(--ink)] font-medium truncate">
                            {lastPrintRead || '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {scanLog.length > 0 && (
                    <div className="border-t border-[var(--line)]">
                      <button
                        onClick={() => setShowDiagnostics((v) => !v)}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-[10.5px] font-mono-num text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]/50 transition-colors cursor-pointer"
                      >
                        <span>{showDiagnostics ? 'Hide OCR Log' : `OCR Log (${scanLog.length})`}</span>
                        <span>{showDiagnostics ? '▲' : '▼'}</span>
                      </button>
                      {showDiagnostics && (
                        <div className="px-3 pb-2.5 pt-1 space-y-1 max-h-[120px] overflow-y-auto text-[10.5px] font-mono-num border-t border-[var(--line)]/60">
                          {scanLog.map((l) => (
                            <div key={l.id} className="flex items-center justify-between gap-2 text-[var(--ink-secondary)]">
                              <span className="truncate">
                                T: <strong>{l.rawTitle}</strong> · F: <strong>{l.rawFooter}</strong>
                              </span>
                              <span className={`shrink-0 ${l.source === 'miss' ? 'text-[var(--danger)]' : 'text-[var(--positive)]'}`}>
                                {l.matched}
                              </span>
                            </div>
                          ))}
                          <button onClick={() => setScanLog([])} className="text-[10px] underline text-[var(--ink-muted)] hover:text-[var(--ink)] pt-1 cursor-pointer">
                            Clear log
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Mobile Last-Read Card Strip — directly below viewfinder (never covers camera/buttons!) */}
          {lastScannedItem && (
            <div className="lg:hidden flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] animate-modal">
              <div
                onClick={() => {
                  setInspectedCard(lastScannedItem.card);
                  setRightTab('insight');
                  setMobilePane('insight');
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
              >
                <CardArtwork
                  card={lastScannedItem.card}
                  variant="thumb"
                  foil={lastScannedItem.foil}
                  className="w-9 h-12 rounded-[4px] shrink-0 border border-[var(--line)]"
                />
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold truncate leading-tight text-[var(--ink)]">
                    {lastScannedItem.card.name}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono-num text-[var(--ink-muted)]">
                    <span>{lastScannedItem.isPriceCheck ? 'Check' : `${lastScannedItem.qty}×`}</span>
                    <span>·</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPickingPrintForId(lastScannedItem.id);
                      }}
                      className="underline text-[var(--ink)] cursor-pointer"
                    >
                      {lastScannedItem.card.set} #{lastScannedItem.card.collectorNumber}
                    </button>
                    <span>·</span>
                    <span className="text-[var(--positive)] font-semibold">
                      {formatUSD(
                        (lastScannedItem.foil
                          ? lastScannedItem.card.usdFoil ?? (lastScannedItem.card.usd || 0) * 1.65
                          : lastScannedItem.card.usd || 0) * lastScannedItem.qty
                      )}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => {
                    setInspectedCard(lastScannedItem.card);
                    setRightTab('insight');
                    setMobilePane('insight');
                  }}
                  className="px-2 py-1.5 rounded-lg border border-[var(--line-strong)] text-[11px] font-medium text-[var(--ink)] cursor-pointer"
                >
                  Value
                </button>
                {!lastScannedItem.isPriceCheck && (
                  <button
                    onClick={() => {
                      const id = lastScannedItem.id;
                      setQueue((prev) =>
                        prev
                          .map((q) => (q.id === id ? { ...q, qty: q.qty - 1 } : q))
                          .filter((q) => q.qty > 0)
                      );
                      setLastScannedItem((cur) =>
                        cur && cur.id === id ? (cur.qty > 1 ? { ...cur, qty: cur.qty - 1 } : null) : cur
                      );
                    }}
                    className="p-1.5 rounded-lg border border-[var(--line)] text-[var(--ink-muted)] cursor-pointer"
                    title="Undo last scan"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Fast Lookup Input */}
          <form onSubmit={handleManualAdd} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder='Type exact print "MH3 224" or card name…'
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] placeholder:text-[var(--ink-muted)]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] text-[13px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Add
            </button>
          </form>
        </div>

        {/* Right Column: Scan Queue OR Market Value & Combo Guide */}
        <aside ref={queueSectionRef} className={`lg:col-span-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] flex flex-col overflow-hidden scroll-mt-20 ${mobilePane === 'camera' ? 'hidden lg:flex' : 'flex'}`}>
          {/* Tab Header (desktop only — mobile uses top Camera / Queue / Value bar) */}
          <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between gap-2">
            <div className="hidden lg:inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12px]">
              <button
                onClick={() => setRightTab('queue')}
                className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                  rightTab === 'queue'
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                Queue ({totalBatchCopies})
              </button>
              <button
                onClick={() => setRightTab('insight')}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                  rightTab === 'insight'
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                <BookOpen className="w-3 h-3" />
                Value & Combos
              </button>
            </div>
            <span className="lg:hidden text-[14px] font-semibold text-[var(--ink)]">
              {rightTab === 'queue' ? `Scan Queue (${totalBatchCopies})` : 'Value & Combos'}
            </span>
            {rightTab === 'queue' && queue.length > 0 && (
              <button
                onClick={() => {
                  setQueue([]);
                  setLastScannedItem(null);
                }}
                className="text-[12px] text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {rightTab === 'insight' ? (
            <div className="p-4 overflow-y-auto max-h-[680px] space-y-4">
              {!inspectedCard ? (
                <div className="py-14 px-4 text-center space-y-2 text-[var(--ink-muted)]">
                  <DollarSign className="w-6 h-6 mx-auto opacity-60" />
                  <div className="text-[13.5px] font-medium text-[var(--ink)]">
                    Scan any card to inspect value & combos
                  </div>
                  <p className="text-[12px]">
                    Compares TCGplayer, Card Kingdom, Cardmarket, buylist trade-in value, ownership alerts, and combo partners.
                  </p>
                </div>
              ) : (() => {
                const mkt = getMarketBreakdown(inspectedCard, defaultFoil);
                const info = analyzeCardPlayability(inspectedCard);
                const links = getExternalLinks(inspectedCard);
                const owned = ownedMap[inspectedCard.name] || 0;
                const needs = getDeckNeeds(inspectedCard.name);
                return (
                  <>
                    {/* Header Card */}
                    <div className="flex items-start gap-3.5 pb-4 border-b border-[var(--line)]">
                      <CardArtwork
                        card={inspectedCard}
                        variant="thumb"
                        foil={defaultFoil}
                        className="w-16 h-[90px] rounded-md shrink-0 border border-[var(--line)]"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[15.5px] font-semibold leading-tight text-[var(--ink)]">
                            {inspectedCard.name}
                          </h3>
                          <span
                            className={`font-mono-num text-[10px] uppercase px-1.5 py-0.5 rounded-full shrink-0 ${
                              mkt.tier.tone === 'positive'
                                ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                                : mkt.tier.tone === 'warning'
                                ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
                            }`}
                          >
                            {mkt.tier.label}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-muted)] font-mono-num">
                          {inspectedCard.set} #{inspectedCard.collectorNumber} · {inspectedCard.rarity}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          <span
                            className={`font-mono-num text-[10.5px] px-2 py-0.5 rounded-full ${
                              owned > 0
                                ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                                : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                            }`}
                          >
                            Owned: {owned}
                          </span>
                          {needs.map((n) => (
                            <span
                              key={n.deck}
                              className="font-mono-num text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-[var(--warning)]"
                            >
                              {n.deck} needs {n.missing}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Market Price Comparison */}
                    <div className="space-y-2">
                      <div className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                        Market Estimate {defaultFoil ? '(Foil)' : '(Regular)'}
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono-num text-center">
                        {[
                          ['tcgplayer', 'TCGplayer', mkt.tcg],
                          ['cardkingdom', 'Card Kingdom', mkt.ck],
                          ['cardmarket', 'Cardmarket', mkt.cm],
                        ].map(([logoKey, vendor, price]) => {
                          const isLow = price === Math.min(mkt.tcg, mkt.ck, mkt.cm);
                          return (
                            <div
                              key={vendor}
                              className={`p-2 rounded-lg border transition-all ${
                                isLow
                                  ? 'border-[var(--positive)] bg-[var(--positive-soft)]/50'
                                  : 'border-[var(--line)] bg-[var(--bg)]/50'
                              }`}
                            >
                              <div className="flex items-center justify-center gap-1 text-[10px] text-[var(--ink-muted)]">
                                <MarketLogo vendor={logoKey} size="xs" />
                                <span className="truncate">{vendor === 'Card Kingdom' ? 'CK' : vendor === 'Cardmarket' ? 'CM' : 'TCG'}</span>
                              </div>
                              <div className={`text-[13px] font-semibold mt-1 animate-price-pop ${isLow ? 'text-[var(--positive)]' : 'text-[var(--ink)]'}`}>
                                {formatUSD(price)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between text-[11.5px] font-mono-num px-1 text-[var(--ink-muted)]">
                        <span>Buylist cash est.: <strong className="text-[var(--ink-secondary)]">{formatUSD(mkt.buylistEst)}</strong></span>
                        <span>Trade credit: <strong className="text-[var(--ink-secondary)]">{formatUSD(mkt.tradeEst)}</strong></span>
                      </div>
                    </div>

                    {/* Playability Rating & Roles */}
                    <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                          Playability Guide
                        </span>
                        <span className="font-mono-num text-[11.5px] font-semibold text-[var(--ink)]">
                          {info.rating}/10 · {info.tierLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {info.roles.map((r) => (
                          <span
                            key={r}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink)] font-medium"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Combos & Synergy Pairs */}
                    <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                      <div className="text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                        Combos & Build-Around Ideas
                      </div>
                      {info.combos.length > 0 ? (
                        <div className="space-y-2">
                          {info.combos.map((c, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]/50 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono-num text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] font-medium">
                                  {c.tag}
                                </span>
                              </div>
                              <div className="text-[12px] font-medium text-[var(--ink)]">
                                Pair with: {c.partners.join(' · ')}
                              </div>
                              <div className="text-[11.5px] text-[var(--ink-secondary)] leading-snug">
                                {c.result}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : info.suggestedSynergies.length > 0 ? (
                        <div className="text-[12px] text-[var(--ink-secondary)]">
                          Strong synergy partners:{' '}
                          <strong className="text-[var(--ink)]">{info.suggestedSynergies.join(', ')}</strong>
                        </div>
                      ) : (
                        <div className="text-[12px] text-[var(--ink-muted)]">
                          No curated combo recorded locally — check Commander Spellbook below for live community lines.
                        </div>
                      )}
                    </div>

                    {/* Quick Buyer / Research Actions */}
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--line)]">
                      <a href={links.spellbook} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[var(--line)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] transition-colors">
                        Combos <ExternalLink className="w-3 h-3" />
                      </a>
                      <a href={links.edhrec} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] transition-colors">
                        <MarketLogo vendor="edhrec" size="xs" /> EDHREC
                      </a>
                      <a href={links.tcgplayer} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] transition-colors">
                        <MarketLogo vendor="tcgplayer" size="xs" /> TCG
                      </a>
                      <a href={links.cardkingdom} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] transition-colors">
                        <MarketLogo vendor="cardkingdom" size="xs" /> CK
                      </a>
                      <a href={links.cardmarket} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] transition-colors">
                        <MarketLogo vendor="cardmarket" size="xs" /> CM
                      </a>
                      <button
                        onClick={() => onAddToWishlist?.(inspectedCard.name)}
                        className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line-strong)] text-[11px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        Buy List
                      </button>
                      <button
                        onClick={() => {
                          setScanMode('collection');
                          pushCardToQueue(inspectedCard, { isAuto: false, forceQueue: true });
                          setRightTab('queue');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-medium cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Queue
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            <>
              {/* Running Session Stats */}
              {queue.length > 0 && (
                <div className="grid grid-cols-3 gap-2 px-4 py-2.5 border-b border-[var(--line)] bg-[var(--bg)]/45 font-mono-num text-[11px]">
                  <div>
                    <div className="text-[var(--ink-muted)] text-[10px]">Total Est.</div>
                    <div className="font-semibold text-[var(--ink)]">{formatUSD(totalBatchValue)}</div>
                  </div>
                  <div>
                    <div className="text-[var(--ink-muted)] text-[10px]">Avg / Buylist</div>
                    <div className="text-[var(--ink-secondary)]">
                      {formatUSD(avgCardValue)} / {formatUSD(totalBatchValue * 0.58)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[var(--ink-muted)] text-[10px]">Pulls ≥{formatUSD(hitThreshold)}</div>
                    <div className={hitCount > 0 ? 'font-semibold text-[var(--positive)]' : 'text-[var(--ink-muted)]'}>
                      {hitCount} {hitCount === 1 ? 'hit' : 'hits'}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex-1 max-h-[420px] overflow-y-auto divide-y divide-[var(--line)]">
                {queue.length === 0 ? (
                  <div className="py-14 px-6 text-center space-y-2 text-[var(--ink-muted)]">
                    <Layers className="w-6 h-6 mx-auto opacity-60" />
                    <div className="text-[13.5px] font-medium text-[var(--ink)]">Queue is empty</div>
                    <p className="text-[12px]">
                      {scanMode === 'deck'
                        ? `Scanned cards will be added straight into ${targetDeckObj?.name || 'your deck'}.`
                        : 'Scanned cards stack here with ownership alerts, pull highlights, and collector # editing.'}
                    </p>
                  </div>
                ) : (
                  queue.map((item) => {
                    const unit = item.foil ? item.card.usdFoil ?? (item.card.usd || 0) * 1.65 : item.card.usd || 0;
                    const isHit = hitThreshold > 0 && unit >= hitThreshold;
                    const owned = ownedMap[item.card.name] || 0;
                    const needs = getDeckNeeds(item.card.name);
                    return (
                      <div
                        key={item.id}
                        className={`p-3.5 flex items-center gap-3 hover:bg-[var(--surface-subtle)]/45 ${
                          isHit ? 'bg-[var(--positive-soft)]/25' : ''
                        }`}
                      >
                        <CardArtwork
                          card={item.card}
                          variant="thumb"
                          foil={item.foil}
                          className="w-10 h-14 rounded-[4px] shrink-0 border border-[var(--line)]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium truncate text-[var(--ink)]">
                              {isHit && <span className="text-[var(--positive)] mr-1">★</span>}
                              {item.card.name}
                            </span>
                            <span className="font-mono-num text-[12px] font-medium shrink-0">
                              {formatUSD(unit * item.qty)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <button
                              onClick={() => setPickingPrintForId(item.id)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] font-mono-num text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
                              title="Switch printing / collector number"
                            >
                              <ImageIcon className="w-2.5 h-2.5" />
                              {item.card.set} #{item.card.collectorNumber}
                            </button>
                            <select
                              value={item.condition}
                              onChange={(e) =>
                                setQueue((prev) =>
                                  prev.map((q) => (q.id === item.id ? { ...q, condition: e.target.value } : q))
                                )
                              }
                              className="font-mono-num bg-transparent border border-[var(--line)] rounded px-1 py-0.5 cursor-pointer"
                            >
                              {['NM', 'LP', 'MP', 'HP'].map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                            <button
                              onClick={() =>
                                setQueue((prev) =>
                                  prev.map((q) => (q.id === item.id ? { ...q, foil: !q.foil } : q))
                                )
                              }
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border cursor-pointer ${
                                item.foil
                                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                                  : 'border-[var(--line)] text-[var(--ink-muted)]'
                              }`}
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              Foil
                            </button>
                            {owned > 0 && (
                              <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                Own {owned}
                              </span>
                            )}
                            {needs.length > 0 && (
                              <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded bg-[var(--warning-soft)] text-[var(--warning)]">
                                Needed
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <div className="inline-flex items-center rounded border border-[var(--line-strong)]">
                            <button
                              onClick={() =>
                                setQueue((prev) =>
                                  prev
                                    .map((q) => (q.id === item.id ? { ...q, qty: q.qty - 1 } : q))
                                    .filter((q) => q.qty > 0)
                                )
                              }
                              className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                            >
                              <Minus className="w-2.5 h-2.5" />
                            </button>
                            <span className="font-mono-num text-[11.5px] px-1.5 font-medium">{item.qty}</span>
                            <button
                              onClick={() =>
                                setQueue((prev) =>
                                  prev.map((q) => (q.id === item.id ? { ...q, qty: q.qty + 1 } : q))
                                )
                              }
                              className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                            >
                              <Plus className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                setInspectedCard(item.card);
                                setRightTab('insight');
                                setMobilePane('insight');
                              }}
                              className="text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                              title="Value & combo guide"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                              className="text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                              title="Remove"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="p-4 border-t border-[var(--line)] bg-[var(--bg)]/40">
                <button
                  disabled={queue.length === 0}
                  onClick={handleCommit}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {scanMode === 'deck'
                    ? `Add ${totalBatchCopies} to ${targetDeckObj?.name || 'Deck'}`
                    : `Add ${totalBatchCopies} ${totalBatchCopies === 1 ? 'Card' : 'Cards'} to Vault`}
                </button>
              </div>
            </>
          )}
        </aside>
      </div>

      <PrintPickerModal
        cardName={printTarget?.card.name || null}
        currentSet={printTarget?.card.set || ''}
        currentCollectorNumber={printTarget?.card.collectorNumber || ''}
        currentFoil={Boolean(printTarget?.foil)}
        onClose={() => setPickingPrintForId(null)}
        onSelectPrint={(print, isFoilSelected) => {
          const nextFoil = isFoilSelected !== undefined ? Boolean(isFoilSelected) : Boolean(printTarget?.foil);
          setQueue((prev) =>
            prev.map((item) =>
              item.id === pickingPrintForId ? { ...item, card: print, foil: nextFoil } : item
            )
          );
          setLastScannedItem((cur) =>
            cur && cur.id === pickingPrintForId ? { ...cur, card: print, foil: nextFoil } : cur
          );
          onSelectPrint?.(print);
          onNotify?.(
            `Set ${print.name} to ${print.set} #${print.collectorNumber} (${nextFoil ? 'Foil' : 'Non-Foil'})`
          );
        }}
      />
    </div>
  );
}
