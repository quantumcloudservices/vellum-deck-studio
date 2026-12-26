import { parseManaCost } from './scryfall.js';

const COLOR_KEYS = ['W', 'U', 'B', 'R', 'G', 'C'];

const LAND_SUBTYPE_COLOR = {
  plains: 'W',
  island: 'U',
  swamp: 'B',
  mountain: 'R',
  forest: 'G',
};

const KNOWN_MANA_ROCKS = {
  'sol ring': { colors: ['C'], amount: 2, isAnyColor: false },
  'mana crypt': { colors: ['C'], amount: 2, isAnyColor: false },
  'mana vault': { colors: ['C'], amount: 3, isAnyColor: false },
  'arcane signet': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'command tower': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'exotic orchard': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'city of brass': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'mana confluence': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'chromatic lantern': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'fellwar stone': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'birds of paradise': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'llanowar elves': { colors: ['G'], amount: 1, isAnyColor: false },
  'elvish mystic': { colors: ['G'], amount: 1, isAnyColor: false },
  'noble hierarch': { colors: ['G', 'W', 'U'], amount: 1, isAnyColor: false },
  'ignoble hierarch': { colors: ['B', 'R', 'G'], amount: 1, isAnyColor: false },
  'bloom tender': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 2, isAnyColor: true },
  'mind stone': { colors: ['C'], amount: 1, isAnyColor: false },
  'thought vessel': { colors: ['C'], amount: 1, isAnyColor: false },
  'reliquary tower': { colors: ['C'], amount: 1, isAnyColor: false },
  'ancient tomb': { colors: ['C'], amount: 2, isAnyColor: false },
  'thran dynamo': { colors: ['C'], amount: 3, isAnyColor: false },
  'gilded lotus': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 3, isAnyColor: true },
  'relic of legends': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'mox diamond': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'chrome mox': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'mox opal': { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true },
  'talisman of progress': { colors: ['W', 'U', 'C'], amount: 1, isAnyColor: false },
  'talisman of dominance': { colors: ['U', 'B', 'C'], amount: 1, isAnyColor: false },
  'talisman of indulgence': { colors: ['B', 'R', 'C'], amount: 1, isAnyColor: false },
  'talisman of impulse': { colors: ['R', 'G', 'C'], amount: 1, isAnyColor: false },
  'talisman of unity': { colors: ['G', 'W', 'C'], amount: 1, isAnyColor: false },
  'talisman of hierarchy': { colors: ['W', 'B', 'C'], amount: 1, isAnyColor: false },
  'talisman of creativity': { colors: ['U', 'R', 'C'], amount: 1, isAnyColor: false },
  'talisman of resilience': { colors: ['B', 'G', 'C'], amount: 1, isAnyColor: false },
  'talisman of conviction': { colors: ['R', 'W', 'C'], amount: 1, isAnyColor: false },
  'talisman of curiosity': { colors: ['G', 'U', 'C'], amount: 1, isAnyColor: false },
  'azorius signet': { colors: ['W', 'U'], amount: 1, isAnyColor: false },
  'dimir signet': { colors: ['U', 'B'], amount: 1, isAnyColor: false },
  'rakdos signet': { colors: ['B', 'R'], amount: 1, isAnyColor: false },
  'gruul signet': { colors: ['R', 'G'], amount: 1, isAnyColor: false },
  'selesnya signet': { colors: ['G', 'W'], amount: 1, isAnyColor: false },
  'orzhov signet': { colors: ['W', 'B'], amount: 1, isAnyColor: false },
  'izzet signet': { colors: ['U', 'R'], amount: 1, isAnyColor: false },
  'golgari signet': { colors: ['B', 'G'], amount: 1, isAnyColor: false },
  'boros signet': { colors: ['R', 'W'], amount: 1, isAnyColor: false },
  'simic signet': { colors: ['G', 'U'], amount: 1, isAnyColor: false },
};

/**
 * Parses a Scryfall manaCost string into colored requirements, hybrid options, and generic cost.
 */
export function parseManaCostDetailed(manaCost = '', extraGeneric = 0) {
  const tokens = parseManaCost(manaCost);
  const colored = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  const hybrid = []; // array of color arrays, e.g. [['W','U']]
  const phyrexian = []; // array of color keys payable with 2 life, e.g. ['G']
  let generic = Math.max(0, Number(extraGeneric) || 0);
  let xCount = 0;

  for (const raw of tokens) {
    const sym = raw.replace(/[{}]/g, '').toUpperCase();
    if (!sym) continue;
    if (sym === 'X') {
      xCount += 1;
    } else if (/^\d+$/.test(sym)) {
      generic += parseInt(sym, 10);
    } else if (COLOR_KEYS.includes(sym)) {
      colored[sym] += 1;
    } else if (sym.includes('/')) {
      const parts = sym.split('/').filter(Boolean);
      if (parts.includes('P')) {
        // Phyrexian mana: pay 1 colored mana OR 2 life
        const col = parts.find((p) => COLOR_KEYS.includes(p));
        if (col) phyrexian.push(col);
        else generic += 1;
      } else if (/^2\/[WUBRG]$/.test(sym)) {
        // Twobrid mana ({2/W}): counts as generic 2 fallback (or 1 colored)
        generic += 2;
      } else {
        const opts = parts.filter((p) => COLOR_KEYS.includes(p));
        if (opts.length) hybrid.push(opts);
        else generic += 1;
      }
    }
  }

  const coloredTotal = Object.values(colored).reduce((a, b) => a + b, 0);
  return {
    colored,
    hybrid,
    phyrexian,
    generic,
    xCount,
    total: coloredTotal + hybrid.length + phyrexian.length + generic,
  };
}

/**
 * Determines what mana a battlefield permanent can tap to produce.
 * Returns null if it is not a mana source.
 */
export function getPermanentManaSource(card, deckColors = []) {
  if (!card) return null;
  const nameLow = (card.name || '').toLowerCase();
  const typeLow = (card.typeLine || '').toLowerCase();
  const textLow = (card.oracleText || '').toLowerCase();
  const isLand = typeLow.includes('land') || card.superType === 'Land';

  if (KNOWN_MANA_ROCKS[nameLow]) {
    const known = KNOWN_MANA_ROCKS[nameLow];
    if (nameLow === 'arcane signet' || nameLow === 'command tower') {
      const cols = deckColors?.length ? deckColors.filter((c) => COLOR_KEYS.includes(c) && c !== 'C') : known.colors;
      return {
        colors: cols.length ? cols : ['C'],
        amount: known.amount,
        isAnyColor: cols.length >= 5,
      };
    }
    return { ...known };
  }

  // Extract colors from basic land subtypes (covers basics, duals, shocks, triomes, surveils)
  const colors = new Set();
  for (const [subtype, col] of Object.entries(LAND_SUBTYPE_COLOR)) {
    if (new RegExp(`\\b${subtype}\\b`).test(typeLow)) {
      colors.add(col);
    }
  }

  // Check oracle text for "Add {X}" mana abilities
  let amount = 1;
  let isAnyColor = false;
  if (
    /add one mana of any color|add mana of any color|add one mana of any type|color in your commander/.test(
      textLow
    )
  ) {
    if (isLand || /\{t\}/.test(textLow)) {
      isAnyColor = true;
      ['W', 'U', 'B', 'R', 'G'].forEach((c) => colors.add(c));
    }
  }

  if (isLand || (/\{t\}/.test(textLow) && /add\s+\{[wubrgc]\}/.test(textLow))) {
    const lines = textLow.split(/\r?\n/);
    for (const ln of lines) {
      if (/\bsacrifice\b/.test(ln) && !/\btreasure\b/.test(ln)) continue;
      if (!isLand && !/\{t\}/.test(ln)) continue;
      const addBlocks = ln.match(/add\s+(?:\{[wubrgc]\}\s*(?:or\s+)?)+/g) || [];
      for (const blk of addBlocks) {
        const syms = (blk.match(/\{([wubrgc])\}/gi) || []).map((s) =>
          s.replace(/[{}]/g, '').toUpperCase()
        );
        if (!blk.includes(' or ') && syms.length > 1) {
          amount = Math.max(amount, syms.length);
        }
        syms.forEach((s) => colors.add(s));
      }
    }
  }

  if (colors.size === 0) {
    if (isLand) {
      // Fallback: unknown land taps for colorless (fetchlands/utility lands still contribute usefully)
      if (textLow.includes('search your library') && textLow.includes('land')) {
        return { colors: ['W', 'U', 'B', 'R', 'G'], amount: 1, isAnyColor: true };
      }
      return { colors: ['C'], amount: 1, isAnyColor: false };
    }
    return null;
  }

  return {
    colors: [...colors],
    amount,
    isAnyColor,
  };
}

/**
 * Formats a detailed parsed mana cost into a readable string like "{2}{U}{U}".
 */
export function formatShortfall(missing = []) {
  if (!missing.length) return '';
  return missing.map((m) => (m === 'generic' ? '1' : m)).join(' ');
}

/**
 * Determines whether the player can pay a card's mana cost using:
 *   1. Floating manaPool
 *   2. Untapped mana-producing permanents (lands, rocks, dorks without summoning sickness)
 *   3. Treasure tokens (if available)
 *
 * Returns { playable, plan, shortfallLabel, missingPips, totalAvailable, totalCost }.
 */
export function evaluateManaPayment({
  manaCost,
  extraGeneric = 0,
  manaPool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 },
  battlefield = [],
  treasureCount = 0,
  getCard,
  deckColors = [],
  life = 40,
}) {
  const req = parseManaCostDetailed(manaCost, extraGeneric);

  // Collect usable untapped mana sources (creatures need no summoning sickness unless haste)
  const sources = [];
  for (const item of battlefield) {
    if (item.tapped || item.phasedOut) continue;
    const card = getCard(item.name);
    const isCreature = (card.typeLine || '').toLowerCase().includes('creature') || card.superType === 'Creature';
    const hasHaste = (card.oracleText || '').toLowerCase().includes('haste');
    if (isCreature && item.summoningSick && !hasHaste) continue;
    const src = getPermanentManaSource(card, deckColors);
    if (src) {
      sources.push({
        uid: item.uid,
        name: item.name,
        colors: src.colors,
        amount: src.amount,
        isAnyColor: src.isAnyColor,
        isLand: item.isLand,
      });
    }
  }

  // Sort sources so least-flexible sources get tapped first (basics before duals before 5-color!)
  sources.sort((a, b) => {
    const flexA = a.isAnyColor ? 10 : a.colors.length;
    const flexB = b.isAnyColor ? 10 : b.colors.length;
    if (flexA !== flexB) return flexA - flexB;
    return b.amount - a.amount;
  });

  const poolLeft = { ...manaPool };
  const poolUsed = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  const usedSourceUids = new Set();
  let treasuresUsed = 0;
  let lifeCost = 0;

  const totalPool = COLOR_KEYS.reduce((s, k) => s + (poolLeft[k] || 0), 0);
  const totalSourceMana = sources.reduce((s, src) => s + src.amount, 0);
  const totalAvailable = totalPool + totalSourceMana + treasureCount;

  const missingPips = [];

  // Step 1: Build ordered pip list: specific colored first, then hybrid, then generic
  // Surplus mana from any-color multi-mana sources (e.g., Gilded Lotus) stays flexible
  let anyLeft = 0;

  const consumeSpecific = (color) => {
    if (poolLeft[color] > 0) {
      poolLeft[color] -= 1;
      poolUsed[color] += 1;
      return true;
    }
    if (color !== 'C' && anyLeft > 0) {
      anyLeft -= 1;
      return true;
    }
    const idx = sources.findIndex(
      (s) => !usedSourceUids.has(s.uid) && (s.isAnyColor || s.colors.includes(color))
    );
    if (idx >= 0) {
      const s = sources[idx];
      usedSourceUids.add(s.uid);
      if (s.amount > 1) {
        if (s.isAnyColor) {
          anyLeft += s.amount - 1;
        } else {
          const extraColor = s.colors[0] || 'C';
          poolLeft[extraColor] = (poolLeft[extraColor] || 0) + (s.amount - 1);
        }
      }
      return true;
    }
    if (color !== 'C' && treasuresUsed < treasureCount) {
      treasuresUsed += 1;
      return true;
    }
    return false;
  };

  // Colored pips
  for (const col of COLOR_KEYS) {
    for (let i = 0; i < req.colored[col]; i++) {
      if (!consumeSpecific(col)) {
        missingPips.push(col);
      }
    }
  }

  // Phyrexian pips ({W/P}, {U/P}, {B/P}, {R/P}, {G/P}): spend colored mana first, else 2 life
  for (const col of req.phyrexian || []) {
    if (!consumeSpecific(col)) {
      if (life - lifeCost >= 2) {
        lifeCost += 2;
      } else {
        missingPips.push(`${col}/P`);
      }
    }
  }

  // Hybrid pips
  for (const opts of req.hybrid) {
    let paid = false;
    for (const col of opts) {
      if (poolLeft[col] > 0) {
        poolLeft[col] -= 1;
        poolUsed[col] += 1;
        paid = true;
        break;
      }
    }
    if (!paid && anyLeft > 0) {
      anyLeft -= 1;
      paid = true;
    }
    if (!paid) {
      const idx = sources.findIndex(
        (s) =>
          !usedSourceUids.has(s.uid) &&
          (s.isAnyColor || opts.some((col) => s.colors.includes(col)))
      );
      if (idx >= 0) {
        const s = sources[idx];
        usedSourceUids.add(s.uid);
        if (s.amount > 1) {
          if (s.isAnyColor) {
            anyLeft += s.amount - 1;
          } else {
            const extraColor = s.colors[0] || 'C';
            poolLeft[extraColor] = (poolLeft[extraColor] || 0) + (s.amount - 1);
          }
        }
        paid = true;
      }
    }
    if (!paid && treasuresUsed < treasureCount) {
      treasuresUsed += 1;
      paid = true;
    }
    if (!paid) {
      missingPips.push(opts.join('/'));
    }
  }

  // Generic mana
  let genericLeft = req.generic;
  // Spend flexible any-color surplus first (e.g., Gilded Lotus leftover for {2}{U})
  while (genericLeft > 0 && anyLeft > 0) {
    anyLeft -= 1;
    genericLeft -= 1;
  }
  // Use floating pool first (prefer colorless, then colored)
  const genericPoolOrder = ['C', 'W', 'U', 'B', 'R', 'G'];
  for (const col of genericPoolOrder) {
    while (genericLeft > 0 && poolLeft[col] > 0) {
      poolLeft[col] -= 1;
      poolUsed[col] += 1;
      genericLeft -= 1;
    }
  }

  // Tap remaining least-flexible sources (prefer higher amount when generic >= 2, e.g., Sol Ring)
  while (genericLeft > 0) {
    const remaining = sources.filter((s) => !usedSourceUids.has(s.uid));
    if (!remaining.length) break;
    let pick;
    if (genericLeft >= 2) {
      pick = remaining.find((s) => s.amount >= 2 && s.colors.length === 1 && s.colors[0] === 'C') || remaining[0];
    } else {
      pick = remaining[0];
    }
    usedSourceUids.add(pick.uid);
    if (pick.amount >= genericLeft) {
      const leftover = pick.amount - genericLeft;
      if (leftover > 0) {
        if (pick.isAnyColor) {
          anyLeft += leftover;
        } else {
          const extraColor = pick.colors.find((c) => COLOR_KEYS.includes(c)) || 'C';
          poolLeft[extraColor] = (poolLeft[extraColor] || 0) + leftover;
        }
      }
      genericLeft = 0;
    } else {
      genericLeft -= pick.amount;
    }
  }

  // Preserve any unspent any-color surplus into colorless pool slot for downstream display
  if (anyLeft > 0) {
    poolLeft.C = (poolLeft.C || 0) + anyLeft;
  }
  while (genericLeft > 0 && treasuresUsed < treasureCount) {
    treasuresUsed += 1;
    genericLeft -= 1;
  }

  const playable = missingPips.length === 0 && genericLeft === 0;
  let shortfallLabel = '';
  if (!playable) {
    const parts = [];
    if (genericLeft > 0) parts.push(`${genericLeft} more`);
    if (missingPips.length) parts.push(missingPips.map((p) => `{${p}}`).join(''));
    shortfallLabel = `Need ${parts.join(' ')}`;
  }

  return {
    playable,
    req,
    totalCost: req.total,
    totalAvailable,
    missingPips,
    genericShort: genericLeft,
    lifeCost,
    shortfallLabel,
    plan: playable
      ? {
          poolLeft,
          poolUsed,
          tapUids: [...usedSourceUids],
          treasuresUsed,
          lifeCost,
        }
      : null,
  };
}
