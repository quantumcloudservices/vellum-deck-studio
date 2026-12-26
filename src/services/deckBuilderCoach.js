// Interactive Deck Builder Coach engine for Vellum Deck Studio.
// Classifies cards into baseline MTG building blocks (Lands, Ramp, Draw, Removal,
// Board Wipes, Protection, Core Synergy), extracts commander mechanics, scales
// targets by Commander Bracket (B1-B5) or 60-card format, reacts live to newly
// added cards, and fetches legal color-identity Scryfall suggestions.

import { normalizeScryfallCard } from './scryfall.js';

export const COACH_BRACKETS = [
  { id: 1, code: 'B1', label: 'Exhibition', desc: 'Ultra-casual themes, zero Game Changers, relaxed curve' },
  { id: 2, code: 'B2', label: 'Core', desc: 'Precon-to-upgraded pace, honest synergy, no fast mana' },
  { id: 3, code: 'B3', label: 'Upgraded', desc: 'Cohesive engines, strong removal, ≤3 Game Changers' },
  { id: 4, code: 'B4', label: 'Optimized', desc: 'Fast mana, efficient tutors, crisp low curve' },
  { id: 5, code: 'B5', label: 'cEDH', desc: 'Competitive wincons, free interaction, minimal lands' },
];

export const COACH_ARCHETYPES = [
  { id: 'auto', label: 'Auto-Detect (from Commander & list)' },
  { id: 'tokens', label: 'Go-Wide Tokens' },
  { id: 'spellslinger', label: 'Spellslinger / Flash / Control' },
  { id: 'aristocrats', label: 'Aristocrats / Sacrifice' },
  { id: 'tribal', label: 'Kindred / Tribal Aggro' },
  { id: 'ramp', label: 'Ramp / Big Mana' },
  { id: 'graveyard', label: 'Graveyard / Reanimator' },
  { id: 'counters', label: '+1/+1 Counters / Stompy' },
  { id: 'artifacts', label: 'Artifacts / Treasures' },
  { id: 'enchantments', label: 'Enchantress / Auras' },
  { id: 'voltron', label: 'Voltron / Equipment' },
  { id: 'poison', label: 'Poison / Infect / Toxic' },
  { id: 'mill', label: 'Mill / Theft / Exile-Cast' },
];

const GAME_CHANGERS = new Set([
  'rhystic study',
  'cyclonic rift',
  'fierce guardianship',
  'deadly rollick',
  'smothering tithe',
  'the one ring',
  'mana vault',
  'demonic tutor',
  'vampiric tutor',
  'imperial seal',
  'ancient tomb',
  'chrome mox',
  'mox diamond',
  'force of will',
  'force of negation',
  'opposition agent',
  'orcish bowmasters',
  'bolas\'s citadel',
  'jeska\'s will',
  'ad nauseam',
  'drannith magistrate',
  'tergrid, god of fright',
  'thassa\'s oracle',
  'underworld breach',
  'gaea\'s cradle',
  'mystical tutor',
  'enlightened tutor',
  'worldly tutor',
  'teferi\'s protection',
  'deflecting swat',
  'flawless maneuver',
  'sensei\'s divining top',
  'doubling season',
  'mana drain',
]);

const KNOWN_TRIBES = [
  'dragon', 'faerie', 'vampire', 'zombie', 'elf', 'goblin', 'angel', 'demon',
  'dinosaur', 'pirate', 'rogue', 'wizard', 'merfolk', 'sliver', 'knight',
  'spirit', 'rat', 'eldrazi', 'cat', 'dog', 'wolf', 'werewolf', 'ninja',
  'samurai', 'human', 'soldier', 'elemental', 'hydra', 'squirrel', 'bird',
  'frog', 'rabbit', 'otter', 'bat', 'mouse', 'phyrexian', 'cleric', 'druid',
  'shaman', 'warlock', 'assassin', 'horror', 'saproling', 'fungus', 'treefolk',
];

/**
 * Classifies one card into baseline deck-building roles (can belong to >1 role).
 */
export function classifyDeckRole(card) {
  if (!card) return ['synergy'];
  const roles = [];
  const tLow = (card.typeLine || '').toLowerCase();
  const oLow = (card.oracleText || '').toLowerCase();
  const nameLow = (card.name || '').toLowerCase();

  if (tLow.includes('land') || card.superType === 'Land') {
    roles.push('lands');
    // Utility lands like Ancient Tomb or fetchlands stay in 'lands' so counts remain clean
    return roles;
  }

  // Board wipes / sweepers (check before single-target removal)
  const isWipe =
    /\b(?:destroy|exile)\s+all\s+(?:creatures|nonland|artifacts|enchantments|permanents)/.test(oLow) ||
    /\ball creatures get -\d+\/-\d+/.test(oLow) ||
    /\bdeals?\s+\d+\s+damage\s+to\s+each\s+creature/.test(oLow) ||
    /return all nonland permanents|overload/.test(oLow) ||
    nameLow === 'cyclonic rift' ||
    nameLow === 'toxic deluge' ||
    nameLow === 'wrath of god' ||
    nameLow === 'blasphemous act';
  if (isWipe) roles.push('wipes');

  // Ramp & Mana Fixing
  const isRamp =
    /\{t\}:\s*add\b/.test(oLow) ||
    /search your library for (?:a|an|up to \w+)\s+(?:basic\s+)?(?:land|forest|island|swamp|mountain|plains)/.test(oLow) ||
    /\bcreate\b[^.]*\btreasure\b/.test(oLow) ||
    /spells you cast cost \{\d+\} less/.test(oLow) ||
    ['sol ring', 'arcane signet', 'mana crypt', 'mana vault', 'smothering tithe', 'dockside extortionist'].includes(nameLow);
  if (isRamp) roles.push('ramp');

  // Card Draw & Advantage
  const isDraw =
    /\bdraws?\s+(?:a|an|one|two|three|four|x|\d+)\s+cards?\b/.test(oLow) ||
    /\bdraw a card\b/.test(oLow) ||
    /whenever [^.]*draw a card/.test(oLow) ||
    /exile the top .* you may play/.test(oLow) ||
    /look at the top .* put (?:one|it|them) into your hand/.test(oLow) ||
    /\binvestigate\b/.test(oLow) ||
    ['rhystic study', 'mystic remora', 'esper sentinel', 'skullclamp', 'sylvan library', 'phyrexian arena', 'the one ring'].includes(nameLow);
  if (isDraw) roles.push('draw');

  // Single-target Removal & Interaction (includes counterspells & bounce)
  const isRemoval =
    /\b(?:destroy|exile)\s+target\b/.test(oLow) ||
    /\bcounter target\b/.test(oLow) ||
    /\breturn target (?:nonland |creature |permanent |spell )/.test(oLow) ||
    /deals?\s+\d+\s+damage\s+to\s+(?:target creature|any target)/.test(oLow) ||
    /target creature gets -\d+\/-\d+/.test(oLow);
  if (isRemoval) roles.push('removal');

  // Protection & Resilience
  const isProtection =
    /\bgains? (?:hexproof|indestructible|shroud|protection from)\b/.test(oLow) ||
    /\bphase out\b/.test(oLow) ||
    /\bregenerate\b/.test(oLow) ||
    /\bhas (?:hexproof|shroud)\b/.test(oLow) ||
    /\bcounter target (?:noncreature|instant|sorcery|spell that targets)/.test(oLow) ||
    ['teferi\'s protection', 'heroic intervention', 'lightning greaves', 'swiftfoot boots', 'flawless maneuver', 'deflecting swat', 'an offer you can\'t refuse'].includes(nameLow);
  if (isProtection) roles.push('protection');

  if (roles.length === 0) roles.push('synergy');
  return roles;
}

/**
 * Returns baseline count targets scaled for format & Commander bracket (B1–B5).
 */
export function getBaselineTargets(format = 'Commander', bracket = 3) {
  if (format !== 'Commander') {
    return {
      totalSize: 60,
      maxAvgMv: 2.8,
      maxGameChangers: null,
      buckets: [
        { id: 'lands', label: 'Lands', min: 22, max: 25, target: 24, tip: '24 lands hits land drops consistently in 60-card decks (20–22 for low-curve aggro).' },
        { id: 'removal', label: 'Interaction', min: 6, max: 12, target: 9, tip: 'Cheap removal, bounce, or counters to disrupt faster starts.' },
        { id: 'draw', label: 'Card Advantage', min: 4, max: 8, target: 6, tip: 'Cantrips or filtering so you never flood out or stall.' },
        { id: 'ramp', label: 'Ramp / Accel', min: 0, max: 6, target: 2, tip: 'Optional in aggro/control; aim for 4–8 in midrange ramp.' },
        { id: 'wipes', label: 'Sweepers', min: 0, max: 4, target: 2, tip: 'Mostly for control or sideboard against wide boards.' },
        { id: 'protection', label: 'Protection', min: 0, max: 4, target: 2, tip: 'Protects your combo or key threat from removal.' },
        { id: 'synergy', label: 'Core Engine', min: 18, max: 28, target: 22, tip: 'Your proactive threats, curve pieces, and win conditions.' },
      ],
    };
  }

  const b = Math.min(5, Math.max(1, Number(bracket) || 3));
  const table = {
    1: { lands: [37, 39, 38], ramp: [8, 10, 9], draw: [9, 11, 10], removal: [6, 8, 7], wipes: [2, 3, 2], protection: [1, 3, 2], synergy: [26, 32, 29], avgMv: 3.8, gc: 0 },
    2: { lands: [36, 38, 37], ramp: [10, 12, 10], draw: [10, 12, 11], removal: [8, 10, 9], wipes: [2, 3, 3], protection: [2, 4, 3], synergy: [23, 29, 26], avgMv: 3.4, gc: 0 },
    3: { lands: [35, 37, 36], ramp: [10, 12, 11], draw: [11, 13, 12], removal: [9, 12, 10], wipes: [2, 3, 3], protection: [3, 5, 4], synergy: [20, 26, 23], avgMv: 3.1, gc: 3 },
    4: { lands: [33, 35, 34], ramp: [12, 14, 13], draw: [12, 14, 13], removal: [11, 13, 12], wipes: [2, 3, 2], protection: [4, 6, 5], synergy: [17, 23, 20], avgMv: 2.8, gc: 10 },
    5: { lands: [28, 31, 30], ramp: [13, 16, 15], draw: [13, 16, 14], removal: [12, 16, 14], wipes: [1, 2, 1], protection: [4, 7, 6], synergy: [15, 22, 18], avgMv: 2.2, gc: 20 },
  }[b];

  const tips = {
    lands: 'Missing land drops is the #1 reason Commander decks lose early.',
    ramp: 'Prioritize 1–2 mana rocks, mana dorks, or land ramp so you double-spell by Turn 4.',
    draw: 'Steady card advantage keeps your hand stocked after trades and board wipes.',
    removal: 'Mix instant-speed creature, artifact, and enchantment answers.',
    wipes: '2–3 sweepers act as a reset button when an opponent pulls far ahead.',
    protection: 'Shields your commander and combo turn from spot removal.',
    synergy: 'Cards that directly trigger or pay off your commander’s main mechanic.',
  };

  return {
    totalSize: 100,
    maxAvgMv: table.avgMv,
    maxGameChangers: table.gc,
    buckets: ['lands', 'ramp', 'draw', 'removal', 'wipes', 'protection', 'synergy'].map((id) => ({
      id,
      label:
        id === 'lands'
          ? 'Lands'
          : id === 'ramp'
          ? 'Ramp / Fixing'
          : id === 'draw'
          ? 'Card Draw'
          : id === 'removal'
          ? 'Removal / Counter'
          : id === 'wipes'
          ? 'Board Wipes'
          : id === 'protection'
          ? 'Protection'
          : 'Core Synergy',
      min: table[id][0],
      max: table[id][1],
      target: table[id][2],
      tip: tips[id],
    })),
  };
}

/**
 * Extracts commander mechanics, dominant tribes, and gameplay themes.
 */
export function detectDeckArchetype(deck, getCard, overrideId = 'auto') {
  const mainCards = (deck?.cards || [])
    .filter((c) => c.board !== 'sideboard')
    .map((c) => ({ ...c, card: getCard ? getCard(c.name) : { name: c.name } }));
  const cmdrEntry = mainCards.find((c) => c.board === 'commander') || null;
  const cmdrCard = cmdrEntry?.card || null;
  const cmdrText = `${cmdrCard?.typeLine || ''} ${cmdrCard?.oracleText || ''}`.toLowerCase();
  const poolText = mainCards.map((c) => `${c.card?.typeLine || ''} ${c.card?.oracleText || ''}`.toLowerCase()).join(' \n ');

  const signals = [];
  const check = (key, label, rx, cmdrWeight = 4) => {
    const inCmdr = cmdrCard && rx.test(cmdrText);
    const count = mainCards.filter((c) => rx.test(`${c.card?.typeLine || ''} ${c.card?.oracleText || ''}`.toLowerCase())).length;
    const score = (inCmdr ? cmdrWeight : 0) + Math.min(8, count * 0.5);
    if (inCmdr || count >= 4) {
      signals.push({ id: key, label, score, fromCommander: Boolean(inCmdr), count });
    }
  };

  check('tokens', 'Tokens', /create (?:a|an|one|two|three|x|\d+) .*token|populate/, 5);
  check('spellslinger', 'Spellslinger / Flash', /instant or sorcery|cast your first spell|prowess|\bflash\b|storm|magecraft/, 5);
  check('aristocrats', 'Aristocrats / Sacrifice', /whenever (?:a|another) creature .* dies|sacrifice (?:a|another) creature|blood artist/, 5);
  check('graveyard', 'Graveyard / Reanimator', /from your graveyard|return target creature card from|reanimate|\bmill\b|delve|escape/, 5);
  check('counters', '+1/+1 Counters', /\+1\/\+1 counter|proliferate|modify|modified/, 5);
  check('artifacts', 'Artifacts & Treasures', /\bartifact\b.*\b(?:enters|dies|tap|sacrifice)\b|treasure token|affinity/, 4);
  check('enchantments', 'Enchantress / Auras', /\benchantment\b.*\b(?:cast|enters)\b|\bconstellation\b|\baura\b/, 5);
  check('voltron', 'Voltron / Equipment', /\bequip\b|equipped creature|aura attached/, 5);
  check('poison', 'Poison / Infect / Toxic', /\bpoison counter|\binfect\b|\btoxic\b/, 6);
  check('mill', 'Mill / Exile-Cast Theft', /each player mills|exile cards from the top|without paying their mana cost|can['’]t be blocked/, 5);
  check('ramp', 'Landfall / Big Mana', /\blandfall\b|whenever a land enters|search your library for .* land/, 4);

  // Detect dominant creature tribe (from commander typeLine/oracle first, then deck density)
  let detectedTribe = null;
  let tribeScore = 0;
  for (const tr of KNOWN_TRIBES) {
    const rx = new RegExp(`\\b${tr}\\b`);
    const cmdrHas = cmdrCard && rx.test(cmdrText);
    const deckCnt = mainCards
      .filter((c) => rx.test((c.card?.typeLine || '').toLowerCase()))
      .reduce((s, c) => s + (c.qty || 1), 0);
    const sc = (cmdrHas ? 4 : 0) + deckCnt;
    if (deckCnt >= 5 || (cmdrHas && deckCnt >= 3)) {
      if (sc > tribeScore) {
        tribeScore = sc;
        detectedTribe = tr;
      }
    }
  }
  if (detectedTribe) {
    const nice = detectedTribe[0].toUpperCase() + detectedTribe.slice(1);
    signals.push({ id: 'tribal', label: `${nice} Tribal`, tribe: detectedTribe, score: 3 + tribeScore * 0.4, fromCommander: new RegExp(`\\b${detectedTribe}\\b`).test(cmdrText), count: tribeScore });
  }

  signals.sort((a, b) => b.score - a.score);
  const chosenId = overrideId && overrideId !== 'auto' ? overrideId : signals[0]?.id || 'tokens';
  const primaryObj = COACH_ARCHETYPES.find((a) => a.id === chosenId) || { id: chosenId, label: signals[0]?.label || 'Midrange' };

  const strategyNotes = {
    tokens: 'Pair steady token generators with skullclamp-style card draw, anthem payoffs, and board-wipe protection.',
    spellslinger: 'Keep mana open at instant speed, stack low-MV cantrips, and protect your value engine.',
    aristocrats: 'Balance fodder makers, free sac outlets, and drain payoffs so every death converts into value.',
    tribal: `Support ${detectedTribe ? `${detectedTribe}s` : 'your tribe'} with lords, cost reduction, card draw on combat, and sweepers that favor you.`,
    ramp: 'Hit land drops, ramp Turns 1–3, and convert excess mana into massive card draw and resilient finishers.',
    graveyard: 'Fill your graveyard early, keep cheap reanimation targets ready, and pack protection against graveyard hate.',
    counters: 'Layer +1/+1 counter generators with proliferate/doublers and trample or protection so tall threats close games.',
    artifacts: 'Leverage cheap mana rocks and Treasure makers into artifact-ETB draw, recursion, and explosive turns.',
    enchantments: 'Stack enchantress draw engines early, mix defensive pillowfort pieces with aura/removal payoffs.',
    voltron: 'Favor cheap haste/protection equipment, low-MV tutors, and backup threats in case your commander gets taxed.',
    poison: 'Apply early poison safely via evasion or proliferate spells — 10 counters defeats a player regardless of life.',
    mill: 'Disrupt opponents while stealing/casting their spells off exile or graveyards, protected by cheap interaction.',
  };

  void poolText;
  return {
    id: chosenId,
    label: overrideId && overrideId !== 'auto' ? primaryObj.label : signals[0]?.label || `${deck?.format || 'Commander'} Midrange`,
    commanderName: cmdrCard?.name || null,
    detectedTribe,
    signals: signals.slice(0, 4),
    strategyNote: strategyNotes[chosenId] || 'Balance ramp, card draw, and interaction around your commander’s core game plan.',
  };
}

/**
 * Full live deck audit returning baseline bucket progress, Game Changer checks,
 * curve tips, live feedback on the most recently added card, and overall score.
 */
export function analyzeDeckWithCoach({
  deck,
  getCard,
  ownedMap = {},
  bracket = 3,
  archetypeOverride = 'auto',
  lastAddedCard = null,
}) {
  const format = deck?.format || 'Commander';
  const baseline = getBaselineTargets(format, bracket);
  const archetype = detectDeckArchetype(deck, getCard, archetypeOverride);

  const mainEntries = (deck?.cards || []).filter((c) => c.board !== 'sideboard');
  const totalMain = mainEntries.reduce((s, c) => s + (c.qty || 1), 0);

  const counts = { lands: 0, ramp: 0, draw: 0, removal: 0, wipes: 0, protection: 0, synergy: 0 };
  const gameChangersFound = [];
  let nonlandCount = 0;
  let mvSum = 0;
  let lowCurveCount = 0; // MV 0-2 nonlands

  for (const entry of mainEntries) {
    const qty = entry.qty || 1;
    const card = getCard ? getCard(entry.name) : { name: entry.name };
    const roles = classifyDeckRole(card);
    for (const r of roles) counts[r] = (counts[r] || 0) + qty;
    if (!roles.includes('lands')) {
      nonlandCount += qty;
      const cmc = Number(card?.cmc) || 0;
      mvSum += cmc * qty;
      if (cmc <= 2) lowCurveCount += qty;
    }
    if (GAME_CHANGERS.has(String(entry.name || '').toLowerCase())) {
      gameChangersFound.push(entry.name);
    }
  }

  const avgMv = nonlandCount > 0 ? +(mvSum / nonlandCount).toFixed(2) : 0;

  const bucketStats = baseline.buckets.map((b) => {
    const actual = counts[b.id] || 0;
    const status = actual < b.min ? 'low' : actual > b.max ? 'high' : 'good';
    const gap = actual < b.min ? b.min - actual : 0;
    return { ...b, actual, status, gap };
  });

  // Compute honest 0-100 readiness score
  let scorePts = 0;
  let maxPts = 0;
  for (const b of bucketStats) {
    maxPts += 15;
    if (b.status === 'good') scorePts += 15;
    else if (b.status === 'high') scorePts += 11;
    else scorePts += Math.max(2, Math.round(15 * (b.actual / Math.max(1, b.min))));
  }
  const readiness = Math.min(100, Math.round((scorePts / Math.max(1, maxPts)) * 100));

  // Prioritized coach advice
  const insights = [];
  const lowBuckets = bucketStats.filter((b) => b.status === 'low').sort((a, b) => b.gap - a.gap);
  for (const lb of lowBuckets.slice(0, 3)) {
    insights.push({
      tone: lb.id === 'lands' || lb.gap >= 4 ? 'warn' : 'tip',
      bucket: lb.id,
      title: `Short ${lb.gap}+ ${lb.label}`,
      text: `You have ${lb.actual} (aim for ${lb.min}–${lb.max}${format === 'Commander' ? ` in B${bracket}` : ''}). ${lb.tip}`,
    });
  }

  if (format === 'Commander' && baseline.maxGameChangers !== null) {
    if (gameChangersFound.length > baseline.maxGameChangers) {
      insights.push({
        tone: 'warn',
        bucket: 'removal',
        title: `${gameChangersFound.length} Game Changer${gameChangersFound.length > 1 ? 's' : ''} exceeds B${bracket} target (${baseline.maxGameChangers})`,
        text: `Found: ${gameChangersFound.slice(0, 4).join(', ')}${gameChangersFound.length > 4 ? '…' : ''}. Swap a few out or raise desired bracket.`,
      });
    } else if (bracket >= 4 && gameChangersFound.length === 0) {
      insights.push({
        tone: 'tip',
        bucket: 'ramp',
        title: `B${bracket} tables reward fast mana & efficient interaction`,
        text: 'Add low-cost tutors, free counters, or fast rocks if you want this list keeping pace with optimized pods.',
      });
    }
  }

  if (nonlandCount >= 12 && avgMv > baseline.maxAvgMv) {
    insights.push({
      tone: 'warn',
      bucket: 'ramp',
      title: `Avg MV ${avgMv} runs high${format === 'Commander' ? ` for B${bracket}` : ''} (target ≤ ${baseline.maxAvgMv})`,
      text: 'Swap 3–4 top-end cards (MV 5+) for 1–2 mana ramp, draw, or removal so you act earlier every game.',
    });
  }

  if (nonlandCount >= 15 && lowCurveCount < (format === 'Commander' ? 14 : 12)) {
    insights.push({
      tone: 'tip',
      bucket: 'ramp',
      title: `Light on early plays (${lowCurveCount} cards MV ≤ 2)`,
      text: 'More Turn 1–2 setup prevents falling behind faster decks.',
    });
  }

  if (insights.length === 0) {
    insights.push({
      tone: 'good',
      bucket: 'synergy',
      title: 'Well-balanced baseline!',
      text: `Your ratios match ${format === 'Commander' ? `Bracket ${bracket}` : format} targets cleanly. Time to fine-tune synergy and goldfish in Playtest.`,
    });
  }

  // Contextual reaction when user just added a card
  let lastAddedFeedback = null;
  if (lastAddedCard && deck?.cards?.some((c) => c.name === lastAddedCard)) {
    const addedObj = getCard ? getCard(lastAddedCard) : { name: lastAddedCard };
    const roles = classifyDeckRole(addedObj);
    const roleLabels = roles.map((r) => bucketStats.find((b) => b.id === r)?.label || r).join(' + ');
    const isGC = GAME_CHANGERS.has(lastAddedCard.toLowerCase());
    let note = `Covers ${roleLabels}`;
    let tone = 'good';
    if (isGC && format === 'Commander' && bracket <= 2) {
      note += ` · Heads-up: high-power staple above B${bracket} norm`;
      tone = 'warn';
    } else if (roles.includes('synergy') && archetype.signals[0]) {
      note += ` · Nice fit to check against ${archetype.label}`;
    } else {
      const matchB = bucketStats.find((b) => roles.includes(b.id) && b.actual <= b.max);
      if (matchB) note += ` (${matchB.actual}/${matchB.target} ${matchB.label})`;
    }
    lastAddedFeedback = { name: lastAddedCard, note, tone, roles };
  }

  const missingCount = mainEntries.reduce((s, c) => {
    if (c.proxy) return s;
    const owned = ownedMap[c.name] || 0;
    return s + Math.max(0, (c.qty || 1) - owned);
  }, 0);

  return {
    format,
    bracket,
    totalMain,
    targetSize: baseline.totalSize,
    avgMv,
    maxAvgMv: baseline.maxAvgMv,
    lowCurveCount,
    readiness,
    gameChangersFound,
    archetype,
    bucketStats,
    insights,
    lastAddedFeedback,
    missingCount,
  };
}

/**
 * Fetches legal, color-identity-safe Scryfall suggestions tuned to the
 * deck's commander mechanics, chosen power bracket, and missing bucket!
 */
export async function fetchCoachSuggestions({
  deck,
  archetype,
  bracket = 3,
  focusBucket = 'synergy', // 'synergy' | 'lands' | 'ramp' | 'draw' | 'removal' | 'wipes' | 'protection'
  getCard,
}) {
  const format = (deck?.format || 'Commander').toLowerCase();
  const existingNames = new Set((deck?.cards || []).map((c) => String(c.name || '').toLowerCase()));
  const ci = (deck?.colors || []).filter((c) => ['W', 'U', 'B', 'R', 'G'].includes(c)).join('').toLowerCase();
  const idPart = format === 'commander' ? (ci ? `id<=${ci}` : 'id<=c') : '';
  const fmtPart = `f:${format}`;
  const priceCap = bracket <= 2 ? 'usd<=8' : bracket === 3 ? 'usd<=30' : '';

  const themeQueries = {
    tokens: '(o:"create" o:"token" OR otag:token-doubler)',
    spellslinger: '(o:"whenever you cast" (o:instant OR o:sorcery) OR kw:prowess OR kw:flash)',
    aristocrats: '(o:"whenever" o:"dies" OR o:"sacrifice a creature:")',
    tribal: archetype?.detectedTribe ? `(t:${archetype.detectedTribe} OR o:"${archetype.detectedTribe}")` : 't:creature',
    ramp: '(o:"landfall" OR o:"search your library for" o:"land")',
    graveyard: '(o:"from your graveyard" OR o:"return target creature card")',
    counters: '(o:"+1/+1 counter" OR o:"proliferate")',
    artifacts: '(o:"treasure token" OR (o:"whenever" o:"artifact"))',
    enchantments: '(o:"whenever you cast an enchantment" OR o:"constellation" OR t:enchantment)',
    voltron: '(t:equipment OR t:aura o:"enchant creature")',
    poison: '(o:"poison counter" OR kw:infect OR kw:toxic OR o:"proliferate")',
    mill: '(o:"mills" OR o:"exile the top" o:"you may cast")',
  };

  const bucketQueries = {
    lands: 't:land -t:basic',
    ramp: '(otag:ramp OR o:"{T}: Add" OR o:"create a Treasure token") -t:land',
    draw: '(otag:card-advantage OR o:"draw two cards" OR o:"whenever you draw" OR o:"draw a card") -t:land',
    removal: '(otag:removal OR o:"counter target spell" OR o:"exile target creature" OR o:"destroy target") -t:land',
    wipes: '(otag:board-wipe OR o:"destroy all creatures" OR o:"all creatures get -") -t:land',
    protection: '(o:"gains hexproof" OR o:"gains indestructible" OR o:"phase out" OR o:"protection from") -t:land',
    synergy: themeQueries[archetype?.id] || 't:creature',
  };

  const qParts = [
    bucketQueries[focusBucket] || bucketQueries.synergy,
    fmtPart,
    idPart,
    priceCap,
    'game:paper',
  ].filter(Boolean);

  const q = qParts.join(' ');
  const runSearch = async (queryStr) => {
    const res = await fetch(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(queryStr)}&order=edhrec&unique=cards`
    );
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data || [])
      .map(normalizeScryfallCard)
      .filter((c) => !existingNames.has(c.name.toLowerCase()));
  };

  let hits = await runSearch(q);
  // Fallback without price cap if query returned too few matches (e.g., niche tribes / poison)
  if (hits.length < 4 && priceCap) {
    hits = await runSearch([bucketQueries[focusBucket] || bucketQueries.synergy, fmtPart, idPart, 'game:paper'].filter(Boolean).join(' '));
  }

  const labelMap = {
    lands: 'Mana Fixing',
    ramp: 'Ramp / Accel',
    draw: 'Card Draw',
    removal: 'Interaction',
    wipes: 'Board Wipe',
    protection: 'Protection',
    synergy: archetype?.label || 'Commander Synergy',
  };

  void getCard;
  return hits.slice(0, 12).map((card) => ({
    card,
    reason:
      focusBucket === 'synergy'
        ? `Matches ${labelMap.synergy}`
        : `Fills ${labelMap[focusBucket]} gap`,
    isGameChanger: GAME_CHANGERS.has(card.name.toLowerCase()),
  }));
}
