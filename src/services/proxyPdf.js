// Studio-grade MTG Playtest Proxy PDF & Editable Cut-File Studio.
// Modeled on official Silhouette Studio Type-1 specs, CryCry tutorials,
// Alan-Cha's silhouette-card-maker, and Proxxied (proxxied.com):
// - Finish presets: Regular, Glossy Photo Paper, Rainbow Foil, Surge Foil, Clear Film Layer
// - True image pipeline: Brightness, Contrast, Saturation, Darken black borders/text, Mirror
// - Optional Foil / Underbase Mask layer page & Duplex Playtest Card Back pages (non-counterfeit)
// - Official Silhouette Studio Type-1 registration marks (Top-Left solid 5×5mm square,
//   Top-Right L-bracket, Bottom-Left L-bracket, Bottom-Right blank)
// - All grid presets (3×3, 4×2, 3×2, 2×3, 2×2) in both Portrait & Landscape (Letter & A4)
// - Dual-file Silhouette delivery: Print PDF + editable .DXF (Basic Ed. FREE) or .SVG (Designer+)
//   tailored to the EXACT card count & orientation of the selected page!
// jsPDF is dynamically imported on demand so the initial app bundle stays lean.

export const CARD_SIZES = {
  mtg: { id: 'mtg', label: 'MTG / Euro (63 × 88 mm)', w: 63.0, h: 88.0 },
  poker: { id: 'poker', label: 'Poker / 2.5×3.5" (63.5 × 88.9 mm)', w: 63.5, h: 88.9 },
};

export const PAPER_SIZES = {
  letter: { id: 'letter', label: 'US Letter (8.5 × 11")', short: 215.9, long: 279.4 },
  a4: { id: 'a4', label: 'A4 (210 × 297 mm)', short: 210.0, long: 297.0 },
};

export const GRID_PRESETS = {
  '3x3': { id: '3x3', label: '3×3 (9/pg)', cols: 3, rows: 3, defaultOrientation: 'portrait' },
  '4x2': { id: '4x2', label: '4×2 (8/pg)', cols: 4, rows: 2, defaultOrientation: 'landscape' },
  '3x2': { id: '3x2', label: '3×2 (6/pg)', cols: 3, rows: 2, defaultOrientation: 'portrait' },
  '2x3': { id: '2x3', label: '2×3 (6/pg)', cols: 2, rows: 3, defaultOrientation: 'portrait' },
  '2x2': { id: '2x2', label: '2×2 (4/pg)', cols: 2, rows: 2, defaultOrientation: 'portrait' },
};

export const CUTTER_MODES = [
  {
    id: 'manual',
    label: 'Manual Cutting (3×3)',
    desc: '9 cards/pg · Guillotine, rotary trimmer, or scissors',
  },
  {
    id: 'silhouette',
    label: 'Silhouette Cameo (4×2)',
    desc: '8 cards/pg · Delivers Print PDF + editable .DXF / .SVG cut file',
  },
  {
    id: 'cricut',
    label: 'Cricut / Full Frame (3×2)',
    desc: '6 cards/pg · Sensor border frame + editable .SVG cut file',
  },
];

export const PRINT_FINISHES = {
  regular: {
    id: 'regular',
    label: 'Regular',
    desc: 'Matte / plain cardstock',
    brightness: 0,
    contrast: 0,
    saturation: 0,
    darkenLevel: 'off',
    mirrorImage: false,
    includeMaskLayer: false,
  },
  glossy: {
    id: 'glossy',
    label: 'Glossy Paper',
    desc: 'Reduced ink to stop smearing',
    brightness: 3,
    contrast: 4,
    saturation: -15,
    darkenLevel: 'light',
    mirrorImage: false,
    includeMaskLayer: false,
  },
  foil: {
    id: 'foil',
    label: 'Rainbow Foil',
    desc: 'Brightened for metallic stock',
    brightness: 12,
    contrast: 10,
    saturation: 8,
    darkenLevel: 'light',
    mirrorImage: false,
    includeMaskLayer: true,
  },
  surge: {
    id: 'surge',
    label: 'Surge Foil',
    desc: 'High contrast + foil layer mask',
    brightness: 8,
    contrast: 14,
    saturation: 12,
    darkenLevel: 'strong',
    mirrorImage: false,
    includeMaskLayer: true,
  },
  clear_layer: {
    id: 'clear_layer',
    label: 'Clear Film Layer',
    desc: 'Mirrored ink + underbase mask',
    brightness: 10,
    contrast: 12,
    saturation: 10,
    darkenLevel: 'light',
    mirrorImage: true,
    includeMaskLayer: true,
  },
};

export const SILHOUETTE_REG_PRESETS = {
  proxxied: {
    id: 'proxxied',
    label: 'Minimum / Proxxied',
    desc: '0.394" inset · 0.394" len · 0.039" thick',
    insetMm: 10.0,
    lengthMm: 10.0,
    thicknessMm: 1.0,
  },
  studio_default: {
    id: 'studio_default',
    label: 'Silhouette Default',
    desc: '0.625" inset · 0.787" len · 0.020" thick',
    insetMm: 15.875,
    lengthMm: 20.0,
    thicknessMm: 0.5,
  },
};

export const BLEED_STYLES = [
  { id: 'mirror', label: 'Edge-Mirrored' },
  { id: 'black', label: 'Solid Black' },
  { id: 'white', label: 'Solid White' },
];

export const GUIDE_STYLES = [
  { id: 'crop', label: 'Crop Marks' },
  { id: 'grid', label: 'Full Grid' },
  { id: 'crosshair', label: 'Crosshairs' },
  { id: 'none', label: 'No Marks' },
];

export const DARKEN_LEVELS = [
  { id: 'off', label: 'Off' },
  { id: 'light', label: 'Light' },
  { id: 'strong', label: 'Strong' },
];

export const DPI_OPTIONS = [
  { id: 220, label: 'Standard (220 DPI · fast)' },
  { id: 300, label: 'High (300 DPI · crisp)' },
  { id: 420, label: 'Studio (420 DPI · sharpest)' },
];

export const MARK_COLORS = [
  { hex: '#888888', label: 'Soft Grey' },
  { hex: '#000000', label: 'Black' },
  { hex: '#d4d4d4', label: 'Light Grey' },
  { hex: '#ffffff', label: 'White' },
  { hex: '#d946ef', label: 'Magenta' },
];

export const DEFAULT_PROXY_SETTINGS = {
  paperSize: 'letter',
  cardSize: 'mtg',
  cutterMode: 'manual',
  orientation: 'portrait',
  gridPreset: '3x3',
  printFinish: 'regular',
  gapMm: 1.0,
  bleedMm: 0.5,
  bleedStyle: 'mirror',
  offsetXMm: 0,
  offsetYMm: 0,
  guideStyle: 'crop',
  guidePlacement: 'over',
  guideLengthMm: 3.2,
  markColor: '#888888',
  markWeightMm: 0.18,
  cornerRadiusMm: 3.0,
  showCornerArcs: true,
  // Silhouette Type-1 registration marks & editable file format
  regInsetMm: 10.0,
  regLengthMm: 10.0,
  regThicknessMm: 1.0,
  showRegHashZone: true,
  cutFileFormat: 'dxf', // 'dxf' (free Basic Ed.) | 'svg' (Designer Ed. / Cricut)
  // Proxxied / CryCry print & layer pipeline
  brightness: 0,
  contrast: 0,
  saturation: 0,
  darkenLevel: 'off', // 'off' | 'light' | 'strong'
  mirrorImage: false, // reverse film / clear vinyl layer print
  includeMaskLayer: false, // appends Foil / White-Underbase Mask layer page per sheet
  includeCardBacks: false, // appends duplex-ready non-counterfeit Playtest Back pages
  duplexFlip: 'short', // 'short' | 'long'
  dpi: 300,
  highRes: true,
  showCalibrationRuler: true,
  showWatermark: false,
};

export const PERSONAL_USE_NOTICE =
  'For personal playtesting and practice only. Test cards in real games before deciding whether to buy official singles — not for resale or sanctioned tournament play.';

export const mmToIn = (mm) => (Number(mm) / 25.4).toFixed(3);

export function applyCutterPreset(prev, mode) {
  if (mode === 'silhouette') {
    return {
      ...prev,
      cutterMode: 'silhouette',
      orientation: 'landscape',
      gridPreset: '4x2',
      gapMm: 0.5,
      bleedMm: 0.5,
      bleedStyle: 'mirror',
      guideStyle: 'none',
      cornerRadiusMm: 3.0,
      regInsetMm: 10.0,
      regLengthMm: 10.0,
      regThicknessMm: 1.0,
      cutFileFormat: 'dxf',
    };
  }
  if (mode === 'cricut') {
    return {
      ...prev,
      cutterMode: 'cricut',
      orientation: 'portrait',
      gridPreset: '3x2',
      gapMm: 2.0,
      bleedMm: 1.5,
      bleedStyle: 'mirror',
      guideStyle: 'none',
      cornerRadiusMm: 3.0,
      cutFileFormat: 'svg',
    };
  }
  return {
    ...prev,
    cutterMode: 'manual',
    orientation: 'portrait',
    gridPreset: '3x3',
    gapMm: 1.0,
    bleedMm: 0.5,
    bleedStyle: 'mirror',
    guideStyle: 'crop',
    cornerRadiusMm: 3.0,
  };
}

export function applyFinishPreset(prev, finishId) {
  const f = PRINT_FINISHES[finishId];
  if (!f) return { ...prev, printFinish: 'custom' };
  return {
    ...prev,
    printFinish: f.id,
    brightness: f.brightness,
    contrast: f.contrast,
    saturation: f.saturation,
    darkenLevel: f.darkenLevel,
    mirrorImage: f.mirrorImage,
    includeMaskLayer: f.includeMaskLayer,
  };
}

/**
 * Compute exact millimeter layout shared by preview, PDF, Cut DXF, and Cut SVG.
 */
export function computeProxyLayout(settings = {}) {
  const s = { ...DEFAULT_PROXY_SETTINGS, ...settings };
  const basePaper = PAPER_SIZES[s.paperSize] || PAPER_SIZES.letter;
  const cardDim = CARD_SIZES[s.cardSize] || CARD_SIZES.mtg;
  const grid = GRID_PRESETS[s.gridPreset] || GRID_PRESETS['3x3'];
  const orientation = s.orientation === 'landscape' ? 'landscape' : 'portrait';
  const paper = {
    id: basePaper.id,
    label: `${basePaper.label} · ${orientation === 'landscape' ? 'Landscape' : 'Portrait'}`,
    short: basePaper.short,
    long: basePaper.long,
    w: orientation === 'landscape' ? basePaper.long : basePaper.short,
    h: orientation === 'landscape' ? basePaper.short : basePaper.long,
  };

  const isAuto = s.cutterMode === 'silhouette' || s.cutterMode === 'cricut';
  const cols = grid.cols;
  const rows = grid.rows;
  const perPage = cols * rows;

  const gap = Math.max(0, Math.min(4, Number(s.gapMm) || 0));
  const rawBleed = Math.max(0, Math.min(3, Number(s.bleedMm) || 0));
  const maxInnerBleed = gap > 0 ? gap / 2 : 0;
  const offsetX = Math.max(-5, Math.min(5, Number(s.offsetXMm) || 0));
  const offsetY = Math.max(-5, Math.min(5, Number(s.offsetYMm) || 0));

  const gridW = cols * cardDim.w + (cols - 1) * gap;
  const gridH = rows * cardDim.h + (rows - 1) * gap;
  const startX = (paper.w - gridW) / 2 + offsetX;
  const startY = (paper.h - gridH) / 2 + offsetY;

  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = startX + c * (cardDim.w + gap);
      const y = startY + r * (cardDim.h + gap);
      slots.push({
        index: r * cols + c,
        row: r,
        col: c,
        x,
        y,
        w: cardDim.w,
        h: cardDim.h,
        bleedLeft: c === 0 ? rawBleed : Math.min(rawBleed, maxInnerBleed),
        bleedRight: c === cols - 1 ? rawBleed : Math.min(rawBleed, maxInnerBleed),
        bleedTop: r === 0 ? rawBleed : Math.min(rawBleed, maxInnerBleed),
        bleedBottom: r === rows - 1 ? rawBleed : Math.min(rawBleed, maxInnerBleed),
      });
    }
  }

  let reg = null;
  if (s.cutterMode === 'silhouette') {
    reg = {
      type: 'silhouette',
      inset: Math.max(8.0, Math.min(20.0, Number(s.regInsetMm) || 10.0)),
      armLen: Math.max(10.0, Math.min(25.0, Number(s.regLengthMm) || 10.0)),
      thick: Math.max(0.4, Math.min(1.2, Number(s.regThicknessMm) || 1.0)),
      squareSize: 5.0,
    };
  } else if (s.cutterMode === 'cricut') {
    const autoInset = Math.max(
      5.0,
      Math.min(9.0, +(Math.min((paper.w - gridW) / 2, (paper.h - gridH) / 2) - rawBleed - 1.5).toFixed(2))
    );
    reg = {
      type: 'cricut',
      inset: autoInset,
      thick: 0.55,
      armLen: 0,
      squareSize: 0,
    };
  }

  const warnings = [];
  if (startX - rawBleed < 0 || startY - rawBleed < 0 || startX + gridW + rawBleed > paper.w || startY + gridH + rawBleed > paper.h) {
    warnings.push('Card grid extends past page edge — switch Orientation, lower Gap/Bleed, or choose a smaller Grid.');
  }
  if (reg?.type === 'silhouette') {
    const sqEnd = reg.inset + reg.squareSize;
    const minCardTop = startY - rawBleed;
    const maxCardBottom = startY + gridH + rawBleed;
    const minCardLeft = startX - rawBleed;
    const maxCardRight = startX + gridW + rawBleed;
    if (minCardLeft < sqEnd && minCardTop < sqEnd) {
      warnings.push('Top-left card touches the black Silhouette square — lower Inset, reduce Gap/Bleed, or pick 4×2 Landscape / 2×3 Portrait.');
    }
    if (maxCardRight > paper.w - reg.inset - reg.armLen && minCardTop < reg.inset + reg.armLen) {
      if (maxCardRight > paper.w - reg.inset || minCardTop < reg.inset + reg.thick) {
        warnings.push('Top-right card enters the L-bracket mark — lower Length/Inset or switch Grid.');
      }
    }
    if (minCardLeft < reg.inset + reg.armLen && maxCardBottom > paper.h - reg.inset - reg.armLen) {
      if (minCardLeft < reg.inset + reg.thick || maxCardBottom > paper.h - reg.inset) {
        warnings.push('Bottom-left card enters the L-bracket mark — lower Length/Inset or switch Grid.');
      }
    }
    if (minCardLeft < reg.inset || maxCardRight > paper.w - reg.inset || minCardTop < reg.inset || maxCardBottom > paper.h - reg.inset) {
      warnings.push('Cards cross the registration boundary — adjust Inset, Gap, or Orientation.');
    }
  } else if (reg?.type === 'cricut') {
    if (
      startX - rawBleed < reg.inset ||
      startY - rawBleed < reg.inset ||
      startX + gridW + rawBleed > paper.w - reg.inset ||
      startY + gridH + rawBleed > paper.h - reg.inset
    ) {
      warnings.push('Cards extend outside the Cricut sensor frame — reduce Gap/Bleed or switch Grid.');
    }
  }

  return {
    paper,
    orientation,
    cardDim,
    isAuto,
    cols,
    rows,
    perPage,
    gap,
    rawBleed,
    offsetX,
    offsetY,
    gridW,
    gridH,
    startX,
    startY,
    slots,
    reg,
    warnings,
  };
}

function hexToRgb(hex = '#888888') {
  const clean = String(hex).replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((ch) => ch + ch).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [136, 136, 136];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function resolveImageCandidates(card, highRes = true) {
  const list = [];
  const norm = card?.imageNormal || card?.imageSmall || '';
  if (highRes && norm.includes('/normal/')) {
    list.push(norm.replace('/normal/', '/large/'));
  }
  if (norm) list.push(norm);
  if (card?.imageSmall && card.imageSmall !== norm) list.push(card.imageSmall);
  return list;
}

async function loadCorsImage(url, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      img.src = '';
      reject(new Error('Image load timeout'));
    }, timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}

async function fetchCardImage(card, highRes) {
  const candidates = resolveImageCandidates(card, highRes);
  for (const url of candidates) {
    try {
      return await loadCorsImage(url);
    } catch {
      // try next resolution candidate
    }
  }
  return null;
}

/**
 * Proxxied-style pixel darkening for near-black borders and crisp rules text.
 */
function applyDarkenPass(ctx, w, h, level) {
  if (!level || level === 'off') return;
  const thresh = level === 'strong' ? 92 : 64;
  const factor = level === 'strong' ? 0.45 : 0.65;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < thresh) {
      d[i] = Math.round(d[i] * factor);
      d[i + 1] = Math.round(d[i + 1] * factor);
      d[i + 2] = Math.round(d[i + 2] * factor);
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Render one card image (front artwork, foil/underbase mask, or clean playtest back).
 */
async function renderCardDataUrl(card, slot, settings, imgCache, mode = 'front') {
  const dpi = Number(settings.dpi) || 300;
  // Convert DPI to px/mm (capped modestly on mobile/large sheets for smooth export)
  const pxPerMm = Math.max(7.5, Math.min(16.0, dpi / 25.4));
  const totalWmm = slot.w + slot.bleedLeft + slot.bleedRight;
  const totalHmm = slot.h + slot.bleedTop + slot.bleedBottom;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(totalWmm * pxPerMm));
  canvas.height = Math.max(1, Math.round(totalHmm * pxPerMm));
  const ctx = canvas.getContext('2d');

  const bx = Math.round(slot.bleedLeft * pxPerMm);
  const by = Math.round(slot.bleedTop * pxPerMm);
  const cw = Math.round(slot.w * pxPerMm);
  const ch = Math.round(slot.h * pxPerMm);

  // --- Mode: Playtest Card Back (clean non-counterfeit geometric Vellum back) ---
  if (mode === 'back') {
    ctx.fillStyle = '#14161a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const pad = Math.round(pxPerMm * 3.8);
    ctx.strokeStyle = '#3c4048';
    ctx.lineWidth = Math.max(2, Math.round(pxPerMm * 0.55));
    ctx.strokeRect(bx + pad, by + pad, cw - pad * 2, ch - pad * 2);
    ctx.strokeStyle = '#2a2d34';
    ctx.lineWidth = Math.max(1, Math.round(pxPerMm * 0.25));
    const pad2 = Math.round(pxPerMm * 6.0);
    ctx.strokeRect(bx + pad2, by + pad2, cw - pad2 * 2, ch - pad2 * 2);

    // Center minimalist diamond emblem
    const cx = bx + cw / 2;
    const cy = by + ch / 2;
    const dr = Math.round(cw * 0.16);
    ctx.strokeStyle = '#c8cdd6';
    ctx.lineWidth = Math.max(2, Math.round(pxPerMm * 0.45));
    ctx.beginPath();
    ctx.moveTo(cx, cy - dr);
    ctx.lineTo(cx + dr, cy);
    ctx.lineTo(cx, cy + dr);
    ctx.lineTo(cx - dr, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#d8dce4';
    ctx.font = `bold ${Math.round(pxPerMm * 3.6)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VELLUM', cx, cy + dr + Math.round(pxPerMm * 7.5));
    ctx.fillStyle = '#7c828f';
    ctx.font = `${Math.round(pxPerMm * 2.1)}px sans-serif`;
    ctx.fillText('PLAYTEST COPY · NOT FOR SALE', cx, cy + dr + Math.round(pxPerMm * 12));
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  // --- Mode: Foil / White-Underbase Mask Layer ---
  if (mode === 'mask') {
    // Solid opaque white-underbase rectangle inside frame, black outer bleed/border,
    // leaving art window softly dimmed so metallic foil pops through on Surge / Rainbow foil!
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const frameInset = Math.round(pxPerMm * 3.2);
    ctx.fillStyle = '#000000';
    ctx.fillRect(bx + frameInset, by + frameInset, cw - frameInset * 2, ch - frameInset * 2);
    // Art window stays dark grey (allows metallic sheen through art)
    const artTop = by + Math.round(ch * 0.115);
    const artH = Math.round(ch * 0.44);
    const artX = bx + Math.round(cw * 0.08);
    const artW = Math.round(cw * 0.84);
    ctx.fillStyle = settings.printFinish === 'surge' ? '#6b7280' : '#4b5563';
    ctx.fillRect(artX, artTop, artW, artH);
    // Text box stays crisp opaque black (white underbase) so rules text stays razor sharp
    const tbTop = by + Math.round(ch * 0.625);
    const tbH = Math.round(ch * 0.285);
    ctx.fillStyle = '#000000';
    ctx.fillRect(artX, tbTop, artW, tbH);
    // Micro label in corner for layer identification
    ctx.save();
    if (settings.mirrorImage) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = '#555555';
    ctx.font = `${Math.round(pxPerMm * 1.9)}px sans-serif`;
    ctx.fillText(`MASK · ${(card?.name || '').slice(0, 24)}`, bx + Math.round(pxPerMm * 3.5), by + ch - Math.round(pxPerMm * 1.2));
    ctx.restore();
    return canvas.toDataURL('image/png');
  }

  // --- Mode: Front Artwork ---
  const key = `${card?.name || ''}|${card?.set || ''}|${card?.collectorNumber || ''}|${settings.highRes ? 'L' : 'N'}`;
  let img = imgCache.get(key);
  if (img === undefined) {
    img = await fetchCardImage(card, settings.highRes);
    imgCache.set(key, img);
  }

  ctx.fillStyle = settings.bleedStyle === 'white' ? '#ffffff' : '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  if (settings.mirrorImage) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }

  if (img) {
    const bVal = 100 + Math.max(-25, Math.min(30, Number(settings.brightness) || 0));
    const cVal = 100 + Math.max(-25, Math.min(35, Number(settings.contrast) || 0));
    const sVal = 100 + Math.max(-40, Math.min(30, Number(settings.saturation) || 0));
    const supportsCssFilter = typeof ctx.filter === 'string';
    if (supportsCssFilter) ctx.filter = `brightness(${bVal}%) contrast(${cVal}%) saturate(${sVal}%)`;

    ctx.drawImage(img, bx, by, cw, ch);

    if (settings.bleedStyle === 'mirror') {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const strip = Math.max(2, Math.round(iw * 0.008));

      if (slot.bleedLeft > 0 && bx > 0) ctx.drawImage(img, 0, 0, strip, ih, 0, by, bx, ch);
      if (slot.bleedRight > 0) ctx.drawImage(img, iw - strip, 0, strip, ih, bx + cw, by, canvas.width - (bx + cw), ch);
      if (slot.bleedTop > 0 && by > 0) ctx.drawImage(img, 0, 0, iw, strip, bx, 0, cw, by);
      if (slot.bleedBottom > 0) ctx.drawImage(img, 0, ih - strip, iw, strip, bx, by + ch, cw, canvas.height - (by + ch));
      if (bx > 0 && by > 0) ctx.drawImage(img, 0, 0, strip, strip, 0, 0, bx, by);
      if (canvas.width > bx + cw && by > 0) ctx.drawImage(img, iw - strip, 0, strip, strip, bx + cw, 0, canvas.width - (bx + cw), by);
      if (bx > 0 && canvas.height > by + ch) ctx.drawImage(img, 0, ih - strip, strip, strip, 0, by + ch, bx, canvas.height - (by + ch));
      if (canvas.width > bx + cw && canvas.height > by + ch) {
        ctx.drawImage(img, iw - strip, ih - strip, strip, strip, bx + cw, by + ch, canvas.width - (bx + cw), canvas.height - (by + ch));
      }
    }
    if (supportsCssFilter) {
      ctx.filter = 'none';
    } else if (bVal !== 100 || cVal !== 100 || sVal !== 100) {
      // Fallback pixel adjustment for older iOS Safari without CanvasRenderingContext2D.filter
      const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = id.data;
      const bf = bVal / 100;
      const cf = cVal / 100;
      const sf = sVal / 100;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i] * bf;
        let g = d[i + 1] * bf;
        let b = d[i + 2] * bf;
        r = (r - 128) * cf + 128;
        g = (g - 128) * cf + 128;
        b = (b - 128) * cf + 128;
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        d[i] = Math.max(0, Math.min(255, gray + (r - gray) * sf));
        d[i + 1] = Math.max(0, Math.min(255, gray + (g - gray) * sf));
        d[i + 2] = Math.max(0, Math.min(255, gray + (b - gray) * sf));
      }
      ctx.putImageData(id, 0, 0);
    }
    if (settings.darkenLevel && settings.darkenLevel !== 'off') {
      applyDarkenPass(ctx, canvas.width, canvas.height, settings.darkenLevel);
    }
  } else {
    ctx.fillStyle = '#f8f8f6';
    ctx.fillRect(bx, by, cw, ch);
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = Math.max(2, pxPerMm * 0.6);
    ctx.strokeRect(bx + 8, by + 8, cw - 16, ch - 16);
    ctx.fillStyle = '#111111';
    ctx.font = `bold ${Math.round(pxPerMm * 3.6)}px sans-serif`;
    ctx.fillText(String(card?.name || 'Card').slice(0, 26), bx + 20, by + Math.round(pxPerMm * 10));
    ctx.fillStyle = '#444444';
    ctx.font = `${Math.round(pxPerMm * 2.3)}px sans-serif`;
    ctx.fillText(String(card?.typeLine || '').slice(0, 34), bx + 20, by + Math.round(pxPerMm * 18));
    ctx.fillText('Offline playtest placeholder', bx + 20, by + ch - Math.round(pxPerMm * 8));
  }

  ctx.restore();

  if (settings.showWatermark) {
    ctx.save();
    ctx.translate(bx + cw / 2, by + ch - Math.round(pxPerMm * 6.5));
    const pw = Math.round(cw * 0.62);
    const ph = Math.round(pxPerMm * 4.4);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(pxPerMm * 2.15)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PLAYTEST COPY — NOT FOR SALE', 0, 0);
    ctx.restore();
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}

function drawRoundedCornerGuides(doc, slot, radiusMm) {
  if (!radiusMm || radiusMm <= 0) return;
  const r = Math.min(radiusMm, 4);
  const segs = 10;
  const corners = [
    { cx: slot.x + r, cy: slot.y + r, a0: Math.PI, a1: Math.PI * 1.5 },
    { cx: slot.x + slot.w - r, cy: slot.y + r, a0: Math.PI * 1.5, a1: Math.PI * 2 },
    { cx: slot.x + slot.w - r, cy: slot.y + slot.h - r, a0: 0, a1: Math.PI * 0.5 },
    { cx: slot.x + r, cy: slot.y + slot.h - r, a0: Math.PI * 0.5, a1: Math.PI },
  ];
  for (const k of corners) {
    let prevX = k.cx + Math.cos(k.a0) * r;
    let prevY = k.cy + Math.sin(k.a0) * r;
    for (let i = 1; i <= segs; i++) {
      const a = k.a0 + ((k.a1 - k.a0) * i) / segs;
      const nx = k.cx + Math.cos(a) * r;
      const ny = k.cy + Math.sin(a) * r;
      doc.line(prevX, prevY, nx, ny);
      prevX = nx;
      prevY = ny;
    }
  }
}

function drawGuidesForPage(doc, layout, activeSlots, settings) {
  const [mr, mg, mb] = hexToRgb(settings.markColor);
  doc.setDrawColor(mr, mg, mb);
  doc.setLineWidth(Math.max(0.1, Number(settings.markWeightMm) || 0.18));

  if (settings.showCornerArcs && settings.cornerRadiusMm > 0 && settings.guideStyle !== 'none') {
    doc.setLineDashPattern([0.9, 0.8], 0);
    for (const slot of activeSlots) {
      drawRoundedCornerGuides(doc, slot, settings.cornerRadiusMm);
    }
    doc.setLineDashPattern([], 0);
  }

  if (settings.guideStyle === 'none') return;

  if (settings.guideStyle === 'grid') {
    for (const slot of activeSlots) {
      doc.rect(slot.x, slot.y, slot.w, slot.h, 'S');
    }
    return;
  }

  const tick = Math.max(1.5, Math.min(8, Number(settings.guideLengthMm) || 3.2));
  const off = settings.guideStyle === 'crop' ? Math.max(0.8, layout.rawBleed + 0.4) : 0;

  if (settings.guideStyle === 'crop') {
    const minX = layout.startX;
    const maxX = layout.startX + layout.gridW;
    const minY = layout.startY;
    const maxY = layout.startY + layout.gridH;
    const xLines = new Set();
    const yLines = new Set();
    for (const slot of activeSlots) {
      xLines.add(+slot.x.toFixed(3));
      xLines.add(+(slot.x + slot.w).toFixed(3));
      yLines.add(+slot.y.toFixed(3));
      yLines.add(+(slot.y + slot.h).toFixed(3));
    }
    for (const x of xLines) {
      doc.line(x, Math.max(1.5, minY - off - tick), x, Math.max(1.5, minY - off));
      doc.line(x, Math.min(layout.paper.h - 3.5, maxY + off), x, Math.min(layout.paper.h - 3.5, maxY + off + tick));
    }
    for (const y of yLines) {
      doc.line(Math.max(1.5, minX - off - tick), y, Math.max(1.5, minX - off), y);
      doc.line(Math.min(layout.paper.w - 1.5, maxX + off), y, Math.min(layout.paper.w - 1.5, maxX + off + tick), y);
    }
    return;
  }

  const ch = Math.max(1.2, tick * 0.55);
  for (const slot of activeSlots) {
    const pts = [
      [slot.x, slot.y],
      [slot.x + slot.w, slot.y],
      [slot.x, slot.y + slot.h],
      [slot.x + slot.w, slot.y + slot.h],
    ];
    for (const [px, py] of pts) {
      doc.line(px - ch, py, px + ch, py);
      doc.line(px, py - ch, px, py + ch);
    }
  }
}

function drawRegistrationMarks(doc, layout) {
  if (!layout.reg) return;
  const { type, inset, thick, armLen, squareSize } = layout.reg;
  const { w, h } = layout.paper;

  doc.setDrawColor(0, 0, 0);
  doc.setFillColor(0, 0, 0);
  doc.setLineDashPattern([], 0);

  if (type === 'silhouette') {
    doc.rect(inset, inset, squareSize, squareSize, 'F');
    doc.setLineWidth(thick);
    doc.line(w - inset - armLen, inset, w - inset, inset);
    doc.line(w - inset, inset, w - inset, inset + armLen);
    doc.line(inset, h - inset - armLen, inset, h - inset);
    doc.line(inset, h - inset, inset + armLen, h - inset);
  } else if (type === 'cricut') {
    doc.setLineWidth(thick);
    doc.rect(inset, inset, w - inset * 2, h - inset * 2, 'S');
  }
}

function drawPageChrome(doc, layout, pageIndex, totalPages, deckName, settings, layerTag = 'FRONT') {
  const { w, h } = layout.paper;
  doc.setDrawColor(110, 110, 110);
  doc.setTextColor(95, 95, 95);
  doc.setLineDashPattern([], 0);

  if (settings.showCalibrationRuler) {
    const ry = layout.reg ? Math.max(2.6, layout.reg.inset - 3.6) : 3.2;
    const rx = layout.isAuto ? (w - 50) / 2 : Math.max(layout.startX, 14);
    doc.setLineWidth(0.22);
    doc.line(rx, ry, rx + 50, ry);
    for (let mm = 0; mm <= 50; mm += 10) {
      doc.line(rx + mm, ry - (mm % 50 === 0 ? 1.5 : 1.0), rx + mm, ry + 0.6);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.0);
    doc.text(`50 mm scale check (100% / Actual Size) · ${layerTag}`, rx + 52, ry + 0.7);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.0);
  const fy = layout.reg ? h - Math.max(2.2, layout.reg.inset / 2.2) : h - 2.3;
  const safeDeck = String(deckName || 'Deck').slice(0, 32);
  const finishLabel = PRINT_FINISHES[settings.printFinish]?.label || 'Custom';
  const footerText = `${safeDeck} · ${layerTag} Sheet ${pageIndex + 1}/${totalPages} (${finishLabel}) · PLAYTEST COPY — Personal testing & practice only. Not for sale or sanctioned play. · Vellum`;
  doc.text(footerText, w / 2, fy, { align: 'center' });
}

/**
 * Compute exact duplex-mirrored slot coordinates for back printing so front & back register cleanly.
 * - Portrait + Long Edge, or Landscape + Short Edge => flip horizontally (left ↔ right)
 * - Portrait + Short Edge, or Landscape + Long Edge => flip vertically (top ↔ bottom)
 */
export function getMirroredBackSlot(slot, paper, duplexFlip = 'short') {
  const isLandscape = paper.w > paper.h;
  const flipHorizontal =
    (duplexFlip === 'long' && !isLandscape) || (duplexFlip === 'short' && isLandscape);
  if (flipHorizontal) {
    return {
      ...slot,
      x: paper.w - slot.x - slot.w,
      bleedLeft: slot.bleedRight,
      bleedRight: slot.bleedLeft,
    };
  }
  return {
    ...slot,
    y: paper.h - slot.y - slot.h,
    bleedTop: slot.bleedBottom,
    bleedBottom: slot.bleedTop,
  };
}

/**
 * Generate and download the Print PDF (supports fronts + optional Foil Mask layer + optional Card Backs).
 */
export async function generateProxyPdf({
  cards = [],
  deckName = 'deck',
  settings = DEFAULT_PROXY_SETTINGS,
  onProgress,
}) {
  if (!cards.length) throw new Error('No cards selected to export.');
  const { jsPDF } = await import('jspdf');
  const s = { ...DEFAULT_PROXY_SETTINGS, ...settings };
  const layout = computeProxyLayout(s);
  const totalSheetSets = Math.ceil(cards.length / layout.perPage);
  const layersPerSheet = 1 + (s.includeMaskLayer ? 1 : 0) + (s.includeCardBacks ? 1 : 0);
  const totalPdfPages = totalSheetSets * layersPerSheet;

  const doc = new jsPDF({
    orientation: layout.orientation,
    unit: 'mm',
    format: [layout.paper.short, layout.paper.long],
    compress: true,
  });

  const imgCache = new Map();
  let pageAdded = false;

  const nextPage = () => {
    if (pageAdded) doc.addPage([layout.paper.short, layout.paper.long], layout.orientation);
    pageAdded = true;
  };

  for (let p = 0; p < totalSheetSets; p++) {
    const slice = cards.slice(p * layout.perPage, (p + 1) * layout.perPage);
    const activeSlots = slice.map((_, idx) => layout.slots[idx]);

    // 1. Front Artwork Sheet
    nextPage();
    if (s.guidePlacement === 'under') drawGuidesForPage(doc, layout, activeSlots, s);
    for (let i = 0; i < slice.length; i++) {
      const slot = layout.slots[i];
      const item = slice[i];
      onProgress?.({ done: p * layout.perPage + i, total: cards.length, cardName: item.name });
      const dataUrl = await renderCardDataUrl(item.card, slot, s, imgCache, 'front');
      const imgAlias = `f-${item.card?.name || item.name}-${item.card?.set || ''}-${item.card?.collectorNumber || ''}-${slot.bleedLeft.toFixed(1)}-${slot.bleedRight.toFixed(1)}-${slot.bleedTop.toFixed(1)}-${slot.bleedBottom.toFixed(1)}`;
      doc.addImage(
        dataUrl,
        'JPEG',
        slot.x - slot.bleedLeft,
        slot.y - slot.bleedTop,
        slot.w + slot.bleedLeft + slot.bleedRight,
        slot.h + slot.bleedTop + slot.bleedBottom,
        imgAlias,
        'FAST'
      );
    }
    if (s.guidePlacement !== 'under') drawGuidesForPage(doc, layout, activeSlots, s);
    drawRegistrationMarks(doc, layout);
    drawPageChrome(doc, layout, p, totalSheetSets, deckName, s, s.mirrorImage ? 'FRONT (MIRRORED)' : 'FRONT');

    // 2. Optional Foil / White-Underbase Mask Layer Sheet
    if (s.includeMaskLayer) {
      nextPage();
      for (let i = 0; i < slice.length; i++) {
        const slot = layout.slots[i];
        const maskUrl = await renderCardDataUrl(slice[i].card, slot, s, imgCache, 'mask');
        doc.addImage(
          maskUrl,
          'PNG',
          slot.x - slot.bleedLeft,
          slot.y - slot.bleedTop,
          slot.w + slot.bleedLeft + slot.bleedRight,
          slot.h + slot.bleedTop + slot.bleedBottom,
          `m-${p}-${i}`,
          'FAST'
        );
      }
      drawRegistrationMarks(doc, layout);
      drawPageChrome(doc, layout, p, totalSheetSets, deckName, s, 'FOIL / UNDERBASE MASK');
    }

    // 3. Optional Duplex Card Back Sheet (non-counterfeit Vellum playtest back)
    if (s.includeCardBacks) {
      nextPage();
      const backSlots = activeSlots.map((sl) => getMirroredBackSlot(sl, layout.paper, s.duplexFlip));
      const backUrlCache = new Map();
      for (const bSlot of backSlots) {
        const bKey = `${bSlot.bleedLeft.toFixed(2)}-${bSlot.bleedRight.toFixed(2)}-${bSlot.bleedTop.toFixed(2)}-${bSlot.bleedBottom.toFixed(2)}`;
        let backUrl = backUrlCache.get(bKey);
        if (!backUrl) {
          backUrl = await renderCardDataUrl(slice[0].card, bSlot, s, imgCache, 'back');
          backUrlCache.set(bKey, backUrl);
        }
        doc.addImage(
          backUrl,
          'JPEG',
          bSlot.x - bSlot.bleedLeft,
          bSlot.y - bSlot.bleedTop,
          bSlot.w + bSlot.bleedLeft + bSlot.bleedRight,
          bSlot.h + bSlot.bleedTop + bSlot.bleedBottom,
          `back-${bKey}`,
          'FAST'
        );
      }
      drawGuidesForPage(doc, layout, backSlots, s);
      drawPageChrome(doc, layout, p, totalSheetSets, deckName, s, `BACK (FLIP ${String(s.duplexFlip || 'short').toUpperCase()})`);
    }
  }

  onProgress?.({ done: cards.length, total: cards.length, cardName: '' });

  const slug = String(deckName || 'vellum')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'vellum';
  const finishSuffix = s.printFinish && s.printFinish !== 'regular' ? `-${s.printFinish}` : '';
  const filename = `vellum-proxies-${slug}-${s.paperSize}-${s.cutterMode}-${s.gridPreset}${finishSuffix}.pdf`;
  doc.save(filename);
  return { filename, pages: totalPdfPages, sheetSets: totalSheetSets, cards: cards.length };
}

/**
 * Build pure ASCII AutoCAD R2000 (AC1015) DXF in MILLIMETERS ($INSUNITS=4).
 * Opens natively in FREE Silhouette Studio Basic Edition with smooth vector rounded-rect
 * cut lines (bulge arcs = 0.41421356 for exact 90° corners!) + Registration Marks layer.
 * Note: DXF origin is bottom-left (y-up), so we flip y = paper.h - ySvg.
 */
export function buildProxyCutDxf({ settings = DEFAULT_PROXY_SETTINGS, cardCount = 8 }) {
  const s = { ...DEFAULT_PROXY_SETTINGS, ...settings };
  const layout = computeProxyLayout(s);
  const { w, h } = layout.paper;
  const count = Math.min(layout.perPage, Math.max(1, cardCount));
  const r = Math.max(0, Math.min(4, Number(s.cornerRadiusMm) || 0));
  const bulge = +(Math.tan(Math.PI / 8)).toFixed(8); // exact 90° quarter-circle arc

  const fy = (y) => (h - y).toFixed(4);
  const fx = (x) => x.toFixed(4);

  const entities = [];

  const addLine = (layer, color, x1, y1, x2, y2) => {
    entities.push(
      '0', 'LINE',
      '8', layer,
      '62', String(color),
      '10', fx(x1), '20', fy(y1), '30', '0.0',
      '11', fx(x2), '21', fy(y2), '31', '0.0'
    );
  };

  const addRoundedRect = (layer, color, x, y, rw, rh, rad) => {
    if (rad <= 0.01) {
      // Closed sharp rectangle (4 vertices)
      entities.push(
        '0', 'LWPOLYLINE',
        '8', layer,
        '62', String(color),
        '90', '4',
        '70', '1',
        '10', fx(x), '20', fy(y + rh),
        '10', fx(x + rw), '20', fy(y + rh),
        '10', fx(x + rw), '20', fy(y),
        '10', fx(x), '20', fy(y)
      );
      return;
    }
    // Counter-clockwise closed polyline in DXF y-up coords with 90° arc bulges
    const rr = Math.min(rad, rw / 2 - 0.1, rh / 2 - 0.1);
    const pts = [
      [x + rr, y + rh, 0],            // bottom edge start (heading right)
      [x + rw - rr, y + rh, bulge],   // bottom-right arc start
      [x + rw, y + rh - rr, 0],       // right edge start (heading up)
      [x + rw, y + rr, bulge],        // top-right arc start
      [x + rw - rr, y, 0],            // top edge start (heading left)
      [x + rr, y, bulge],             // top-left arc start
      [x, y + rr, 0],                 // left edge start (heading down)
      [x, y + rh - rr, bulge],        // bottom-left arc start
    ];
    entities.push(
      '0', 'LWPOLYLINE',
      '8', layer,
      '62', String(color),
      '90', String(pts.length),
      '70', '1'
    );
    for (const [px, py, b] of pts) {
      entities.push('10', fx(px), '20', fy(py));
      if (b !== 0) entities.push('42', String(b));
    }
  };

  // Registration marks layer (reference only — set to No Cut in Silhouette Studio!)
  if (layout.reg?.type === 'silhouette') {
    const { inset, armLen, squareSize } = layout.reg;
    // Top-Left square outline
    addRoundedRect('REGISTRATION_REF', 7, inset, inset, squareSize, squareSize, 0);
    // Top-Right L-bracket
    addLine('REGISTRATION_REF', 7, w - inset - armLen, inset, w - inset, inset);
    addLine('REGISTRATION_REF', 7, w - inset, inset, w - inset, inset + armLen);
    // Bottom-Left L-bracket
    addLine('REGISTRATION_REF', 7, inset, h - inset - armLen, inset, h - inset);
    addLine('REGISTRATION_REF', 7, inset, h - inset, inset + armLen, h - inset);
  } else if (layout.reg?.type === 'cricut') {
    addRoundedRect('REGISTRATION_REF', 7, layout.reg.inset, layout.reg.inset, w - layout.reg.inset * 2, h - layout.reg.inset * 2, 0);
  }

  // Exact card cut paths (Red color #1 in ACI)
  for (const slot of layout.slots.slice(0, count)) {
    addRoundedRect('CUT_PATHS', 1, slot.x, slot.y, slot.w, slot.h, r);
  }

  return [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1015',
    '9', '$INSUNITS', '70', '4', // 4 = millimeters
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '2',
    '0', 'LAYER', '2', 'CUT_PATHS', '70', '0', '62', '1', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'REGISTRATION_REF', '70', '0', '62', '7', '6', 'CONTINUOUS',
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...entities,
    '0', 'ENDSEC',
    '0', 'EOF',
    '',
  ].join('\n');
}

/**
 * Build a 1:1 millimeter companion SVG cut file aligned pixel-for-pixel to the PDF.
 */
export function buildProxyCutSvg({ settings = DEFAULT_PROXY_SETTINGS, cardCount = 8 }) {
  const s = { ...DEFAULT_PROXY_SETTINGS, ...settings };
  const layout = computeProxyLayout(s);
  const { w, h } = layout.paper;
  const count = Math.min(layout.perPage, Math.max(1, cardCount));
  const r = Math.max(0, Math.min(4, Number(s.cornerRadiusMm) || 0));

  const regLines = [];
  if (layout.reg?.type === 'silhouette') {
    const { inset, thick, armLen, squareSize } = layout.reg;
    regLines.push(
      `<!-- Top-Left solid square (Silhouette Type-1 primary anchor) -->`,
      `<rect x="${inset}" y="${inset}" width="${squareSize}" height="${squareSize}" fill="#000000" />`,
      `<!-- Top-Right L-bracket -->`,
      `<path d="M ${(w - inset - armLen).toFixed(2)} ${inset} L ${(w - inset).toFixed(2)} ${inset} L ${(w - inset).toFixed(2)} ${(inset + armLen).toFixed(2)}" fill="none" stroke="#000000" stroke-width="${thick}" />`,
      `<!-- Bottom-Left L-bracket -->`,
      `<path d="M ${inset} ${(h - inset - armLen).toFixed(2)} L ${inset} ${(h - inset).toFixed(2)} L ${(inset + armLen).toFixed(2)} ${(h - inset).toFixed(2)}" fill="none" stroke="#000000" stroke-width="${thick}" />`
    );
  } else if (layout.reg?.type === 'cricut') {
    const { inset, thick } = layout.reg;
    regLines.push(
      `<rect x="${inset}" y="${inset}" width="${(w - inset * 2).toFixed(2)}" height="${(h - inset * 2).toFixed(2)}" fill="none" stroke="#000000" stroke-width="${thick}" />`
    );
  }

  const cutRects = layout.slots
    .slice(0, count)
    .map(
      (slot) =>
        `<rect id="card-${slot.index + 1}" x="${slot.x.toFixed(3)}" y="${slot.y.toFixed(3)}" width="${slot.w}" height="${slot.h}" rx="${r}" ry="${r}" fill="none" stroke="#e11d48" stroke-width="0.2" />`
    )
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <!-- Vellum Deck Studio · 1:1 mm Cut Template (${s.paperSize.toUpperCase()} ${layout.orientation} / ${s.gridPreset} / ${count} cards / ${s.cutterMode}) -->
  <!-- Card Size: ${layout.cardDim.w}×${layout.cardDim.h}mm · Corner Radius: ${r}mm · Offset: (${layout.offsetX}, ${layout.offsetY})mm -->
  <!-- Personal playtesting & practice use only. Import at 100% / Actual Size (no scaling). -->
  <g id="registration-marks">
    ${regLines.join('\n    ')}
  </g>
  <g id="cut-paths">
    ${cutRects}
  </g>
</svg>`;
}

function triggerBlobDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function downloadProxyCutFile({
  deckName = 'deck',
  settings = DEFAULT_PROXY_SETTINGS,
  cardCount = 8,
  format = null,
}) {
  const s = { ...DEFAULT_PROXY_SETTINGS, ...settings };
  const layout = computeProxyLayout(s);
  const fmt = format || s.cutFileFormat || (s.cutterMode === 'silhouette' ? 'dxf' : 'svg');
  const count = Math.min(layout.perPage, Math.max(1, cardCount));
  const slug = String(deckName || 'vellum')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'vellum';
  const filename = `vellum-cut-${slug}-${s.paperSize}-${layout.orientation}-${s.gridPreset}-${count}cards.${fmt}`;
  if (fmt === 'dxf') {
    return triggerBlobDownload(filename, buildProxyCutDxf({ settings: s, cardCount: count }), 'application/dxf;charset=utf-8');
  }
  return triggerBlobDownload(filename, buildProxyCutSvg({ settings: s, cardCount: count }), 'image/svg+xml;charset=utf-8');
}
