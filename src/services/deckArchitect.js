// Smart Deck Architect v2 — precision natural-language prompt parser, multi-pass
// Scryfall query engine (using verified otag: tags), and client-side oracle-text
// relevance scoring so generated decks genuinely follow the user's prompt.

import { normalizeScryfallCard } from './scryfall.js';
import { BASIC_LANDS, FORMAT_RULES } from '../data/seedData.js';

const COLOR_WORDS = {
  white: ['W'],
  blue: ['U'],
  black: ['B'],
  red: ['R'],
  green: ['G'],
  colorless: [],
  azorius: ['W', 'U'],
  dimir: ['U', 'B'],
  rakdos: ['B', 'R'],
  gruul: ['R', 'G'],
  selesnya: ['G', 'W'],
  orzhov: ['W', 'B'],
  izzet: ['U', 'R'],
  golgari: ['B', 'G'],
  boros: ['R', 'W'],
  simic: ['G', 'U'],
  esper: ['W', 'U', 'B'],
  grixis: ['U', 'B', 'R'],
  jund: ['B', 'R', 'G'],
  naya: ['R', 'G', 'W'],
  bant: ['G', 'W', 'U'],
  abzan: ['W', 'B', 'G'],
  jeskai: ['U', 'R', 'W'],
  sultai: ['B', 'G', 'U'],
  mardu: ['R', 'W', 'B'],
  temur: ['G', 'U', 'R'],
  wubrg: ['W', 'U', 'B', 'R', 'G'],
};

// Broad MTG creature & permanent types with sensible default colors
const TRIBES = [
  ['dragon', 'dragons', ['R', 'G']],
  ['angel', 'angels', ['W']],
  ['demon', 'demons', ['B', 'R']],
  ['devil', 'devils', ['R']],
  ['zombie', 'zombies', ['U', 'B']],
  ['vampire', 'vampires', ['B', 'R']],
  ['elf', 'elves', ['G']],
  ['goblin', 'goblins', ['R']],
  ['faerie', 'faeries', ['U', 'B']],
  ['squirrel', 'squirrels', ['B', 'G']],
  ['wizard', 'wizards', ['U', 'R']],
  ['sliver', 'slivers', ['W', 'U', 'B', 'R', 'G']],
  ['dinosaur', 'dinosaurs', ['R', 'G', 'W']],
  ['dino', 'dinos', ['R', 'G', 'W'], 'dinosaur'],
  ['cat', 'cats', ['G', 'W']],
  ['dog', 'dogs', ['R', 'W']],
  ['merfolk', 'merfolk', ['G', 'U']],
  ['pirate', 'pirates', ['U', 'B', 'R']],
  ['knight', 'knights', ['W', 'B', 'R']],
  ['spirit', 'spirits', ['W', 'U']],
  ['rat', 'rats', ['B']],
  ['eldrazi', 'eldrazi', ['G', 'U']],
  ['elemental', 'elementals', ['U', 'R', 'G']],
  ['hydra', 'hydras', ['G']],
  ['soldier', 'soldiers', ['W', 'U']],
  ['rabbit', 'rabbits', ['G', 'W']],
  ['frog', 'frogs', ['G', 'U']],
  ['otter', 'otters', ['U', 'R']],
  ['bird', 'birds', ['W', 'U']],
  ['bat', 'bats', ['W', 'B']],
  ['mouse', 'mice', ['R', 'W']],
  ['raccoon', 'raccoons', ['R', 'G']],
  ['lizard', 'lizards', ['B', 'R']],
  ['wolf', 'wolves', ['R', 'G']],
  ['werewolf', 'werewolves', ['R', 'G']],
  ['bear', 'bears', ['G']],
  ['beast', 'beasts', ['R', 'G']],
  ['treefolk', 'treefolk', ['W', 'B', 'G']],
  ['saproling', 'saprolings', ['G']],
  ['fungus', 'fungi', ['B', 'G']],
  ['insect', 'insects', ['B', 'G']],
  ['spider', 'spiders', ['B', 'G']],
  ['snake', 'snakes', ['G', 'U']],
  ['shark', 'sharks', ['U', 'R']],
  ['kraken', 'krakens', ['U', 'G']],
  ['leviathan', 'leviathans', ['U', 'G']],
  ['sphinx', 'sphinxes', ['W', 'U']],
  ['phoenix', 'phoenixes', ['R']],
  ['giant', 'giants', ['U', 'R']],
  ['dwarf', 'dwarves', ['R', 'W']],
  ['human', 'humans', ['W', 'G']],
  ['orc', 'orcs', ['B', 'R']],
  ['skeleton', 'skeletons', ['B']],
  ['rogue', 'rogues', ['U', 'B']],
  ['assassin', 'assassins', ['U', 'B']],
  ['ninja', 'ninjas', ['U', 'B']],
  ['samurai', 'samurai', ['R', 'W']],
  ['cleric', 'clerics', ['W', 'B']],
  ['shaman', 'shamans', ['R', 'G']],
  ['druid', 'druids', ['G']],
  ['warlock', 'warlocks', ['B', 'R']],
  ['horror', 'horrors', ['U', 'B']],
  ['phyrexian', 'phyrexians', ['W', 'U', 'B']],
  ['golem', 'golems', ['W', 'U']],
  ['thopter', 'thopters', ['U', 'R']],
  ['myr', 'myr', ['W', 'U']],
  ['wall', 'walls', ['W', 'U', 'G']],
  ['artifact', 'artifacts', ['U', 'R'], null, true],
  ['enchantment', 'enchantments', ['W', 'G'], null, true],
  ['planeswalker', 'planeswalkers', ['W', 'U', 'B', 'G'], null, true],
  ['saga', 'sagas', ['W', 'G'], null, true],
  ['shrine', 'shrines', ['W', 'U', 'B', 'R', 'G'], null, true],
  ['vehicle', 'vehicles', ['W', 'R'], null, true],
  ['aura', 'auras', ['W', 'G'], null, true],
  ['equipment', 'equipments', ['R', 'W'], null, true],
].map(([word, plural, defaultColors, canonical, isType]) => ({
  word,
  plural,
  canonical: canonical || word,
  defaultColors,
  isType: Boolean(isType),
}));

const THEMES = [
  {
    id: 'tokens',
    label: 'Tokens',
    regex: /\btoken(s)?\b|\bcreating\b|\bcreate\b|\bgo[- ]?wide\b|\bswarm\b|\bspawn\b/,
    query: 'o:create o:token',
    payoffQuery: '(otag:token-doubler OR o:"whenever a token" OR o:"for each token" OR o:"creature tokens you control")',
    test: (t) => (t.includes('create') && t.includes('token')) || t.includes('creature token') || t.includes('token copy') || t.includes('twice that many') && t.includes('token'),
    defaultColors: ['W', 'G'],
  },
  {
    id: 'treasure',
    label: 'Treasures',
    regex: /\btreasure(s)?\b/,
    query: 'o:"treasure token"',
    payoffQuery: '(o:"treasure" (o:"whenever" OR o:"sacrifice"))',
    test: (t) => t.includes('treasure'),
    defaultColors: ['R', 'B'],
  },
  {
    id: 'food',
    label: 'Food',
    regex: /\bfood\b/,
    query: 'o:"food token"',
    payoffQuery: 'o:"food"',
    test: (t) => t.includes('food'),
    defaultColors: ['B', 'G'],
  },
  {
    id: 'clue',
    label: 'Clues',
    regex: /\bclue(s)?\b|\binvestigate\b/,
    query: '(o:"clue token" OR o:investigate)',
    payoffQuery: 'o:"clue"',
    test: (t) => t.includes('clue') || t.includes('investigate'),
    defaultColors: ['W', 'U'],
  },
  {
    id: 'aristocrats',
    label: 'Aristocrats',
    regex: /\bsacrifice\b|\baristocrat(s)?\b|\bdies\b|\bsac\b/,
    query: '(o:"whenever another creature" o:dies OR o:"whenever a creature you control dies" OR o:"sacrifice a creature")',
    payoffQuery: 'o:"sacrifice a creature"',
    test: (t) => t.includes('dies') || t.includes('sacrifice a creature'),
    defaultColors: ['W', 'B'],
  },
  {
    id: 'graveyard',
    label: 'Graveyard',
    regex: /\bgraveyard\b|\breanimat\w*\b|\bself[- ]?mill\b|\bundead\b/,
    query: '(o:"from your graveyard" OR o:"return target creature card from a graveyard" OR o:"into your graveyard")',
    payoffQuery: 'o:"from your graveyard"',
    test: (t) => t.includes('graveyard') || t.includes('reanimate'),
    defaultColors: ['B', 'G'],
  },
  {
    id: 'mill',
    label: 'Mill',
    regex: /\bmill\b/,
    query: 'o:mill',
    payoffQuery: '(o:"cards in an opponent\'s graveyard" OR o:"mill")',
    test: (t) => t.includes('mill'),
    defaultColors: ['U', 'B'],
  },
  {
    id: 'lifegain',
    label: 'Lifegain',
    regex: /\blife[- ]?gain\b|\bgain life\b|\bheal\b|\blifelink\b/,
    query: '(o:"whenever you gain life" OR o:"you gain" o:"life" OR o:lifelink)',
    payoffQuery: 'o:"whenever you gain life"',
    test: (t) => t.includes('gain') && t.includes('life') || t.includes('lifelink'),
    defaultColors: ['W', 'B'],
  },
  {
    id: 'burn',
    label: 'Burn',
    regex: /\bburn\b|\bdamage\b|\bping\b/,
    query: '(o:"deals" o:"damage to" (o:"any target" OR o:"each opponent" OR o:"target player"))',
    payoffQuery: 'o:"noncombat damage"',
    test: (t) => t.includes('deals') && t.includes('damage'),
    defaultColors: ['R'],
  },
  {
    id: 'control',
    label: 'Control',
    regex: /\bcontrol\b|\bcounter(spell)?s?\b|\bpermission\b/,
    query: '(o:"counter target" OR o:"return target" o:"to its owner\'s hand")',
    payoffQuery: 'o:"counter target spell"',
    test: (t) => t.includes('counter target') || t.includes('flash'),
    defaultColors: ['U', 'B'],
  },
  {
    id: 'counters',
    label: '+1/+1 Counters',
    regex: /\+1\/\+1|\b(?:plus one|loyalty|charge|oil) counters?\b|\bcounters\b|\bproliferate\b|\bmodified\b/,
    query: '(o:"+1/+1 counter" OR o:proliferate)',
    payoffQuery: 'o:"proliferate"',
    test: (t) => t.includes('+1/+1 counter') || t.includes('proliferate'),
    defaultColors: ['G', 'W'],
  },
  {
    id: 'spellslinger',
    label: 'Spellslinger',
    regex: /\bspellslinger\b|\bstorm\b|\bcantrip(s)?\b|\bmagecraft\b|\bspells?\b/,
    query: '(o:"whenever you cast an instant or sorcery" OR o:magecraft OR o:prowess)',
    payoffQuery: 'o:"instant or sorcery"',
    test: (t) => t.includes('instant or sorcery') || t.includes('prowess') || t.includes('storm'),
    defaultColors: ['U', 'R'],
  },
  {
    id: 'blink',
    label: 'Blink / Flicker',
    regex: /\bblink\b|\bflicker\b/,
    query: '(o:"exile" o:"return it to the battlefield")',
    payoffQuery: '(o:"exile target creature" o:"return")',
    test: (t) => t.includes('exile') && t.includes('return') && t.includes('battlefield'),
    defaultColors: ['W', 'U'],
  },
  {
    id: 'ramp',
    label: 'Landfall / Ramp',
    regex: /\bramp\b|\bbig mana\b|\blandfall\b/,
    query: '(o:landfall OR o:"search your library for a" o:"land")',
    payoffQuery: 'o:"whenever a land you control enters"',
    test: (t) => t.includes('landfall') || t.includes('for a land') || t.includes('additional land'),
    defaultColors: ['G'],
  },
  {
    id: 'goad',
    label: 'Goad',
    regex: /\bgoad\b/,
    query: 'o:goad',
    payoffQuery: 'o:goad',
    test: (t) => t.includes('goad'),
    defaultColors: ['R', 'B'],
  },
  {
    id: 'clone',
    label: 'Clones / Copies',
    regex: /\bclone(s)?\b|\bcop(y|ies|ying)\b/,
    query: '(o:"token that\'s a copy" OR o:"as a copy of")',
    payoffQuery: 'o:"copy of"',
    test: (t) => t.includes('copy of') || t.includes('copy target'),
    defaultColors: ['U', 'R'],
  },
  {
    id: 'voltron',
    label: 'Equipment / Voltron',
    regex: /\bequip(ment)?\b|\baura(s)?\b|\bvoltron\b/,
    query: '(t:equipment OR o:"equipped creature" OR o:"enchanted creature")',
    payoffQuery: 'o:"whenever you attach"',
    test: (t) => t.includes('equip') || t.includes('enchanted creature') || t.includes('attached'),
    defaultColors: ['W', 'R'],
  },
  {
    id: 'draw',
    label: 'Card Draw',
    regex: /\bdraw\b|\bwheels?\b/,
    query: 'o:"whenever you draw"',
    payoffQuery: 'o:"each player discards their hand"',
    test: (t) => t.includes('whenever you draw') || t.includes('draw a card'),
    defaultColors: ['U', 'R'],
  },
  {
    id: 'discard',
    label: 'Discard',
    regex: /\bdiscard\b|\bmadness\b/,
    query: '(o:"whenever an opponent discards" OR o:madness OR o:"each opponent discards")',
    payoffQuery: 'o:"discards a card"',
    test: (t) => t.includes('discard') || t.includes('madness'),
    defaultColors: ['B', 'R'],
  },
  {
    id: 'infect',
    label: 'Infect / Toxic',
    regex: /\binfect\b|\btoxic\b|\bpoison\b/,
    query: '(o:infect OR o:toxic OR o:"poison counter")',
    payoffQuery: 'o:proliferate',
    test: (t) => t.includes('infect') || t.includes('toxic') || t.includes('poison'),
    defaultColors: ['G', 'B'],
  },
  {
    id: 'energy',
    label: 'Energy',
    regex: /\benergy\b/,
    query: 'o:"{E}"',
    payoffQuery: 'o:"{E}"',
    test: (t) => t.includes('{e}') || t.includes('energy'),
    defaultColors: ['U', 'R'],
  },
  {
    id: 'unblockable',
    label: 'Unblockable',
    regex: /\bunblockable\b|\bcan'?t be blocked\b|\bevasi(on|ve)\b|\bsneak\b/,
    query: '(o:"can\'t be blocked" OR o:ninjutsu OR o:shadow)',
    payoffQuery: 'o:"deals combat damage to a player"',
    test: (t) => t.includes("can't be blocked") || t.includes('ninjutsu') || t.includes('shadow'),
    defaultColors: ['U', 'B'],
  },
  {
    id: 'flying',
    label: 'Flying',
    regex: /\bflying\b|\bfliers\b|\bflyers\b|\bair\b/,
    query: '(o:"creatures with flying" OR (o:flying o:"whenever"))',
    payoffQuery: 'o:"with flying"',
    test: (t) => t.includes('flying'),
    defaultColors: ['W', 'U'],
  },
  {
    id: 'xspells',
    label: 'X-Spells',
    regex: /\bx[- ]?spells?\b|\bx cost\b/,
    query: 'm:{X}',
    payoffQuery: 'o:"{X}"',
    test: (t, m) => (m || '').includes('{X}') || t.includes('spend') && t.includes('x'),
    defaultColors: ['G', 'U'],
  },
  {
    id: 'superfriends',
    label: 'Superfriends',
    regex: /\bsuperfriends\b|\bplaneswalkers?\b/,
    query: '(t:planeswalker OR o:"loyalty counter" OR o:"proliferate")',
    payoffQuery: 'o:"planeswalker"',
    test: (t, _m, typeLine) => typeLine.includes('planeswalker') || t.includes('planeswalker') || t.includes('loyalty'),
    defaultColors: ['W', 'U', 'G'],
  },
  {
    id: 'enchantress',
    label: 'Enchantress',
    regex: /\benchantress\b|\benchantment(s)?\b|\bconstellation\b/,
    query: '(o:"whenever you cast an enchantment" OR o:constellation OR o:"enchantments you control")',
    payoffQuery: 'o:"enchantment enters"',
    test: (t, _m, typeLine) => typeLine.includes('enchantment') && (t.includes('enchantment') || t.includes('constellation')),
    defaultColors: ['W', 'G'],
  },
  {
    id: 'stax',
    label: 'Stax / Taxes',
    regex: /\bstax\b|\btax(es)?\b|\bprison\b/,
    query: '(o:"can\'t cast" OR o:"cost {1} more" OR o:"cost {2} more" OR o:"unless that player pays")',
    payoffQuery: 'o:"enters tapped"',
    test: (t) => t.includes("can't cast") || t.includes('more to cast') || t.includes('unless that player pays'),
    defaultColors: ['W', 'U'],
  },
  {
    id: 'monarch',
    label: 'Monarch',
    regex: /\bmonarch\b/,
    query: 'o:monarch',
    payoffQuery: 'o:monarch',
    test: (t) => t.includes('monarch'),
    defaultColors: ['W', 'B', 'R'],
  },
  {
    id: 'defenders',
    label: 'Defenders',
    regex: /\bdefender(s)?\b|\btoughness\b/,
    query: '(o:defender OR o:"assigns combat damage equal to its toughness")',
    payoffQuery: 'o:defender',
    test: (t) => t.includes('defender') || t.includes('toughness'),
    defaultColors: ['W', 'U', 'G'],
  },
  {
    id: 'cascade',
    label: 'Cascade',
    regex: /\bcascade\b|\bdiscover\b/,
    query: '(o:cascade OR o:discover)',
    payoffQuery: 'o:"from exile"',
    test: (t) => t.includes('cascade') || t.includes('discover'),
    defaultColors: ['R', 'G'],
  },
];

// Deduplicate themes by id just in case
const UNIQUE_THEMES = THEMES.filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i);

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'with', 'that', 'this', 'into', 'from',
  'deck', 'commander', 'edh', 'modern', 'standard', 'pioneer', 'build', 'make', 'me',
  'want', 'about', 'focused', 'around', 'using', 'based', 'cards', 'card', 'lots',
  'lot', 'many', 'more', 'good', 'best', 'fun', 'tribal', 'typals', 'typal', 'theme',
  'creating', 'creates', 'make', 'making', 'generate', 'generating', 'cheap', 'budget',
  'mono', 'color', 'colors', 'colored', 'five', 'all', 'my', 'on', 'in', 'to', 'by',
  'strong', 'casual', 'competitive', 'synergy', 'synergies', 'engine', 'strategy',
]);

export const BASIC_BY_COLOR = {
  W: 'Plains',
  U: 'Island',
  B: 'Swamp',
  R: 'Mountain',
  G: 'Forest',
};

export const EXAMPLE_PROMPTS = [
  { label: 'Dragons creating tokens', prompt: 'dragons creating tokens', format: 'Commander' },
  { label: 'Dimir faerie control', prompt: 'dimir faeries counter control', format: 'Commander' },
  { label: 'Selesnya lifegain angels', prompt: 'selesnya angels lifegain tokens', format: 'Commander' },
  { label: 'Golgari squirrel food', prompt: 'golgari squirrels creating food tokens', format: 'Commander' },
  { label: 'Black-white vampires lifegain', prompt: 'black white vampires lifegain', format: 'Commander' },
  { label: 'Izzet wizards spellslinger', prompt: 'izzet wizards spellslinger burn', format: 'Modern' },
  { label: 'Budget mono-red goblins', prompt: 'budget mono red goblins tokens', format: 'Standard' },
];

export function parseDeckPrompt(rawPrompt = '', overrideFormat = 'Commander', budgetMode = 'balanced') {
  const text = rawPrompt.toLowerCase().trim();
  const explicitColors = new Set();
  const matchedWords = new Set();

  for (const [word, cols] of Object.entries(COLOR_WORDS)) {
    const re = new RegExp(`\\b${word}\\b`, 'i');
    if (re.test(text)) {
      cols.forEach((c) => explicitColors.add(c));
      matchedWords.add(word);
    }
  }

  let tribe = null;
  for (const t of TRIBES) {
    const re = new RegExp(`\\b(${t.word}|${t.plural})\\b`, 'i');
    if (re.test(text)) {
      tribe = {
        key: t.canonical,
        plural: t.plural,
        label: t.canonical.replace(/^./, (m) => m.toUpperCase()),
        isType: t.isType,
        defaultColors: t.defaultColors,
      };
      matchedWords.add(t.word);
      matchedWords.add(t.plural);
      break;
    }
  }

  const matchedThemes = UNIQUE_THEMES.filter((th) => {
    const hit = th.regex.test(text);
    if (hit) {
      const m = text.match(th.regex);
      if (m?.[0]) matchedWords.add(m[0].toLowerCase().trim());
    }
    return hit;
  });

  // Extract any leftover meaningful free-text terms so unfamiliar prompts still search oracle text!
  const tokens = text
    .replace(/[^a-z0-9+/\- ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w) && !matchedWords.has(w));
  const extraKeywords = [...new Set(tokens)].slice(0, 3);

  const underM = text.match(/\bunder\s*\$?(\d+(?:\.\d+)?)\b/);
  const parsedUnderUsd = underM ? Math.max(1, parseFloat(underM[1])) : null;
  const isBudget = budgetMode === 'budget' || /\bbudget\b|\bcheap\b/.test(text) || (parsedUnderUsd !== null && parsedUnderUsd <= 15);
  const maxUsd =
    parsedUnderUsd !== null
      ? parsedUnderUsd
      : isBudget
      ? 6
      : budgetMode === 'balanced'
      ? 25
      : 9999;
  const wantsMono = /\bmono\b/i.test(text);
  const isColorlessExplicit = /\bcolorless\b/i.test(text);

  // Determine colors
  let colors = [...explicitColors];
  if (isColorlessExplicit && explicitColors.size === 0) {
    colors = [];
  } else if (colors.length === 0) {
    const inferred = new Set();
    if (tribe) tribe.defaultColors.forEach((c) => inferred.add(c));
    matchedThemes.slice(0, 2).forEach((th) => th.defaultColors.forEach((c) => inferred.add(c)));
    colors = [...inferred];
  }
  if (!isColorlessExplicit && explicitColors.size === 0 && colors.length > 3) {
    colors = colors.slice(0, 3);
  }
  if (!isColorlessExplicit && colors.length === 0) {
    colors = ['R', 'G'];
  }

  const titleParts = [];
  if (tribe) titleParts.push(tribe.label);
  if (matchedThemes[0]) titleParts.push(matchedThemes[0].label);
  if (titleParts.length === 0 && extraKeywords.length > 0) {
    titleParts.push(...extraKeywords.slice(0, 2).map((w) => w.charAt(0).toUpperCase() + w.slice(1)));
  }

  return {
    rawPrompt,
    format: overrideFormat,
    colors,
    wantsMono,
    tribe,
    themes: matchedThemes,
    extraKeywords,
    isBudget,
    maxUsd,
    suggestedName: titleParts.length > 0 ? titleParts.join(' & ') : 'Custom Brew',
    colorFilter: colors.length === 5 ? '' : `id<=${colors.join('').toLowerCase()}`,
  };
}

function getFormatQuery(format) {
  switch (format) {
    case 'Standard':
      return 'legal:standard';
    case 'Modern':
      return 'legal:modern';
    case 'Pioneer':
      return 'legal:pioneer';
    default:
      return 'legal:commander';
  }
}

// Polite rate-limited queue + query cache for Scryfall (prevents 429 rate-limits)
let lastScryfallCall = 0;
let scryfallQueue = Promise.resolve();
let lastRateLimitUntil = 0;
const QUERY_CACHE = new Map();

function fetchScryfallQuery(q, limit = 36) {
  const full = `${q} game:paper -is:funny`;
  const cacheKey = `${full}::${limit}`;
  if (QUERY_CACHE.has(cacheKey)) {
    return Promise.resolve(QUERY_CACHE.get(cacheKey));
  }

  const run = async () => {
    if (QUERY_CACHE.has(cacheKey)) return QUERY_CACHE.get(cacheKey);
    if (Date.now() < lastRateLimitUntil) {
      return [];
    }
    const elapsed = Date.now() - lastScryfallCall;
    if (elapsed < 160) {
      await new Promise((r) => setTimeout(r, 160 - elapsed));
    }
    lastScryfallCall = Date.now();
    const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(full)}&unique=cards&order=edhrec`;
    try {
      const res = await fetch(url);
      if (res.status === 429) {
        const retrySec = Math.min(60, parseInt(res.headers.get('retry-after') || '15', 10) || 15);
        lastRateLimitUntil = Date.now() + retrySec * 1000;
        const err = new Error(`RATE_LIMIT:${retrySec}`);
        err.code = 'RATE_LIMIT';
        err.retrySec = retrySec;
        throw err;
      }
      if (!res.ok) return [];
      const json = await res.json();
      const normalized = (json.data || []).slice(0, limit).map(normalizeScryfallCard);
      QUERY_CACHE.set(cacheKey, normalized);
      return normalized;
    } catch (err) {
      if (err?.code === 'RATE_LIMIT') throw err;
      return [];
    }
  };

  const p = scryfallQueue.then(run, run);
  scryfallQueue = p.catch(() => {});
  return p;
}

// Precision client-side scorer: checks the card's ACTUAL oracle text & type line
// against every requirement in the prompt and explains why the card fits.
function scoreCardForPrompt(card, parsed, edhRank = 0) {
  const oracle = (card.oracleText || '').toLowerCase();
  const typeLine = (card.typeLine || '').toLowerCase();
  const name = (card.name || '').toLowerCase();
  const mana = card.manaCost || '';

  let score = 0;
  const reasons = [];

  let matchedTribe = false;
  let matchedTribeInOracle = false;
  if (parsed.tribe) {
    const tk = parsed.tribe.key;
    if (typeLine.includes(tk)) {
      score += 22;
      matchedTribe = true;
    }
    if (oracle.includes(tk)) {
      score += 20;
      matchedTribeInOracle = true;
    }
    if (name.includes(tk)) {
      score += 6;
    }
  }

  let matchedThemeCount = 0;
  for (const th of parsed.themes) {
    if (th.test(oracle, mana, typeLine)) {
      score += 24;
      matchedThemeCount += 1;
      reasons.push(th.label);
    }
  }

  for (const kw of parsed.extraKeywords) {
    if (oracle.includes(kw) || typeLine.includes(kw)) {
      score += 18;
      reasons.push(kw.charAt(0).toUpperCase() + kw.slice(1));
    }
  }

  // Huge synergy bonus when a card matches BOTH tribe AND theme (e.g. Lathliss, Utvara, Miirym!)
  if (parsed.tribe && parsed.themes.length > 0) {
    if ((matchedTribe || matchedTribeInOracle) && matchedThemeCount > 0) {
      score += 42;
    }
    // Extra bonus for literal "create ... <tribe> token" cards
    if (oracle.includes('create') && oracle.includes('token') && oracle.includes(parsed.tribe.key)) {
      score += 28;
    }
  }

  if (matchedTribe && matchedTribeInOracle) {
    reasons.unshift(`${parsed.tribe.label} Payoff`);
  } else if (matchedTribe) {
    reasons.unshift(parsed.tribe.label);
  } else if (matchedTribeInOracle) {
    reasons.unshift(`${parsed.tribe.label} Synergy`);
  }

  // Tiny tie-breaker for popularity so better cards win ties WITHOUT overriding prompt relevance
  const rankBonus = Math.max(0, 6 - edhRank * 0.12);
  score += rankBonus;

  const isOnPrompt =
    matchedTribe ||
    matchedTribeInOracle ||
    matchedThemeCount > 0 ||
    reasons.length > 0;

  return {
    score,
    isOnPrompt,
    reason: reasons.slice(0, 2).join(' + ') || null,
  };
}

function buildCoreTribeThemeQuery(parsed, fmtQ, colorQ, budgetQ) {
  const queries = [];
  const t = parsed.tribe;
  const th = parsed.themes[0];
  const th2 = parsed.themes[1];

  if (t && th) {
    // 1. Literal token/mechanic creating that tribe (e.g. Utvara, Miirym, Lathliss, Ganax!)
    if (th.id === 'tokens') {
      queries.push(`${fmtQ} ${colorQ} o:create o:${t.key} o:token -t:land ${budgetQ}`);
    }
    // 2. Cards of the tribe that also do the theme (e.g. Goldspan Dragon, Ancient Copper, Old Gnawbone!)
    queries.push(`${fmtQ} ${colorQ} (t:${t.key} OR o:${t.key}) (${th.query}) -t:land ${budgetQ}`);
    // 3. Dedicated theme engines / doublers in colors
    queries.push(`${fmtQ} ${colorQ} ${th.payoffQuery} -t:land ${budgetQ}`);
    // 4. Broad tribe payoffs if still needing slots
    queries.push(`${fmtQ} ${colorQ} (t:${t.key} OR o:${t.key}) -t:land ${budgetQ}`);
  } else if (t) {
    queries.push(`${fmtQ} ${colorQ} o:${t.key} -t:land ${budgetQ}`);
    queries.push(`${fmtQ} ${colorQ} t:${t.key} -t:land ${budgetQ}`);
  } else if (th && th2) {
    queries.push(`${fmtQ} ${colorQ} (${th.query}) (${th2.query}) -t:land ${budgetQ}`);
    queries.push(`${fmtQ} ${colorQ} (${th.query}) -t:land ${budgetQ}`);
    queries.push(`${fmtQ} ${colorQ} (${th2.query}) -t:land ${budgetQ}`);
  } else if (th) {
    queries.push(`${fmtQ} ${colorQ} (${th.query}) -t:land ${budgetQ}`);
    queries.push(`${fmtQ} ${colorQ} ${th.payoffQuery} -t:land ${budgetQ}`);
  }

  // Always run oracle/type queries for any unrecognized free-text keywords!
  if (parsed.extraKeywords.length > 0) {
    const kwClause = parsed.extraKeywords.map((w) => `(o:"${w}" OR t:"${w}")`).join(' ');
    queries.push(`${fmtQ} ${colorQ} ${kwClause} -t:land ${budgetQ}`);
    if (parsed.extraKeywords.length > 1) {
      const kwOr = parsed.extraKeywords.map((w) => `(o:"${w}" OR t:"${w}")`).join(' OR ');
      queries.push(`${fmtQ} ${colorQ} (${kwOr}) -t:land ${budgetQ}`);
    }
  }

  return queries.map((q) => q.replace(/\s+/g, ' ').trim());
}

function isColorValid(card, allowedColors, isBudget, maxUsd) {
  if (!card?.name || BASIC_LANDS.has(card.name)) return false;
  const id = card.colorIdentity || [];
  if (!id.every((c) => allowedColors.includes(c))) return false;
  if (isBudget && card.usd && card.usd > maxUsd) return false;
  return true;
}

// Simple deterministic PRNG so each variation produces a distinct, reproducible mix
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function generateSmartDeck({
  prompt,
  format = 'Commander',
  budgetMode = 'balanced',
  strictness = 'strict', // 'strict' | 'balanced'
  preferOwned = false,
  ownedMap = {},
  variant = 0,
  excludeCommander = null,
  previousCardNames = [],
  onProgress,
}) {
  const rng = mulberry32(variant * 9973 + 42);
  const prevSet = new Set(previousCardNames || []);
  const jitter = (amount = 14) => (variant > 0 ? rng() * amount : 0);
  const parsed = parseDeckPrompt(prompt, format, budgetMode);
  const rules = FORMAT_RULES[format] || FORMAT_RULES.Commander;
  const fmtQ = getFormatQuery(format);
  const budgetQ = parsed.isBudget ? `usd<=${parsed.maxUsd}` : '';
  const initialColorQ = parsed.colorFilter;

  const discoveredMap = new Map();
  const track = (cards) => {
    for (const c of cards) {
      if (c?.name && !discoveredMap.has(c.name)) discoveredMap.set(c.name, c);
    }
  };

  onProgress?.('Parsing tribe, themes, and color identity…');

  let commander = null;
  let cmdrOptions = [];

  if (rules.hasCommander) {
    onProgress?.('Finding Commanders that match every requirement…');
    const cQueries = [];
    const t = parsed.tribe;
    const th = parsed.themes[0];
    const kwClause = parsed.extraKeywords.map((w) => `(o:"${w}" OR t:"${w}")`).join(' ');

    if (t && th) {
      if (th.id === 'tokens') {
        cQueries.push(`is:commander ${fmtQ} ${initialColorQ} o:create o:${t.key} o:token ${budgetQ}`);
      }
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} (t:${t.key} OR o:${t.key}) (${th.query}) ${budgetQ}`);
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} (t:${t.key} OR o:${t.key}) ${budgetQ}`);
    } else if (t) {
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} (t:${t.key} OR o:${t.key}) ${kwClause} ${budgetQ}`);
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} (t:${t.key} OR o:${t.key}) ${budgetQ}`);
    } else if (th) {
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} (${th.query}) ${kwClause} ${budgetQ}`);
    } else if (kwClause) {
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} ${kwClause} ${budgetQ}`);
    }

    if (cQueries.length === 0) {
      cQueries.push(`is:commander ${fmtQ} ${initialColorQ} ${budgetQ}`);
    }

    const cmdrBatches = [];
    for (const q of cQueries.slice(0, 2)) {
      cmdrBatches.push(await fetchScryfallQuery(q, 20));
    }
    const seen = new Set();
    const cmdrPool = [];
    for (const batch of cmdrBatches) {
      batch.forEach((c, idx) => {
        if (!seen.has(c.name)) {
          seen.add(c.name);
          const sc = scoreCardForPrompt(c, parsed, idx);
          const cCols = c.colorIdentity || [];
          const multiBonus = !parsed.wantsMono && cCols.length >= 2 ? 12 : 0;
          const colorMatchBonus = parsed.colors.filter((col) => cCols.includes(col)).length * 5;
          const ownBonus = preferOwned && (ownedMap[c.name] || 0) > 0 ? 6 : 0;
          cmdrPool.push({
            card: c,
            total: sc.score + multiBonus + colorMatchBonus + ownBonus,
            reason: sc.reason,
          });
        }
      });
    }

    cmdrPool.sort((a, b) => b.total - a.total);
    cmdrOptions = cmdrPool.slice(0, 6).map((x) => x.card);
    track(cmdrOptions);
    if (cmdrOptions.length > 0) {
      if (variant > 0) {
        // Rotate cleanly through the top synergistic commanders so each click feels fresh!
        const idx = variant % cmdrOptions.length;
        commander = cmdrOptions[idx];
        if (excludeCommander && commander.name === excludeCommander && cmdrOptions.length > 1) {
          commander = cmdrOptions[(idx + 1) % cmdrOptions.length];
        }
      } else {
        commander = cmdrOptions[0];
      }
    }
  }

  // Lock exact color identity to the chosen Commander (including Colorless commanders!)
  const finalColors = commander
    ? (commander.colorIdentity || [])
    : parsed.colors;
  const finalColorQ =
    finalColors.length === 0
      ? 'id=c'
      : finalColors.length === 5
      ? ''
      : `id<=${finalColors.join('').toLowerCase()}`;

  onProgress?.('Searching Scryfall for exact synergy engines…');

  // Build prioritized synergy core queries
  const coreQueries = buildCoreTribeThemeQuery(parsed, fmtQ, finalColorQ, budgetQ);

  // Run 2 surgical core queries + combined utility queries (keeps total deck generation ~6-7 calls!)
  const cappedCoreQueries = coreQueries.slice(0, 2);
  const coreResults = [];
  for (const q of cappedCoreQueries) {
    coreResults.push(await fetchScryfallQuery(q, 50));
  }

  onProgress?.('Pulling on-theme ramp, card advantage, and interaction…');

  const themeAnchorParts = [];
  if (parsed.tribe?.key) {
    themeAnchorParts.push(`(t:${parsed.tribe.key} OR o:${parsed.tribe.key})`);
  }
  const themeQueries = parsed.themes
    .slice(0, 2)
    .map((th) => th?.query)
    .filter(Boolean);
  if (themeQueries.length === 1) {
    themeAnchorParts.push(`(${themeQueries[0]})`);
  } else if (themeQueries.length > 1) {
    themeAnchorParts.push(`((${themeQueries[0]}) OR (${themeQueries[1]}))`);
  }
  const themeAnchor = themeAnchorParts.join(' ').trim();

  const [themeUtilityRaw, stapleRamp, stapleDraw, stapleRem, nonbasicLands] = [
    themeAnchor
      ? await fetchScryfallQuery(
          `${fmtQ} ${finalColorQ} ${themeAnchor} (otag:ramp OR otag:draw OR otag:removal OR otag:sweeper) ${budgetQ}`,
          40
        )
      : [],
    await fetchScryfallQuery(`${fmtQ} ${finalColorQ} (otag:ramp OR otag:mana-rock) cmc<=3 ${budgetQ}`, 16),
    await fetchScryfallQuery(`${fmtQ} ${finalColorQ} otag:draw cmc<=4 -t:land ${budgetQ}`, 16),
    await fetchScryfallQuery(`${fmtQ} ${finalColorQ} (otag:removal OR otag:sweeper) cmc<=4 -t:land ${budgetQ}`, 18),
    await fetchScryfallQuery(`${fmtQ} ${finalColorQ} t:land -t:basic ${budgetQ}`, 24),
  ];

  // Classify on-theme utility hits into ramp / draw / removal buckets locally in 0ms!
  const themeRamp = themeUtilityRaw.filter((c) => {
    const o = (c.oracleText || '').toLowerCase();
    return o.includes('add {') || o.includes('search your library for a') && o.includes('land') || o.includes('treasure token');
  });
  const themeDraw = themeUtilityRaw.filter((c) => {
    const o = (c.oracleText || '').toLowerCase();
    return o.includes('draw a card') || o.includes('draw two') || o.includes('draw cards');
  });
  const themeRem = themeUtilityRaw.filter((c) => {
    const o = (c.oracleText || '').toLowerCase();
    return o.includes('destroy target') || o.includes('exile target') || o.includes('deals ') && o.includes('damage') || o.includes('counter target');
  });

  // Score and deduplicate ALL synergy core candidates!
  const coreSeen = new Set();
  const scoredCore = [];
  for (const batch of coreResults) {
    batch.forEach((c, idx) => {
      if (coreSeen.has(c.name)) return;
      coreSeen.add(c.name);
      if (!isColorValid(c, finalColors, parsed.isBudget, parsed.maxUsd)) return;
      const sc = scoreCardForPrompt(c, parsed, idx);
      const ownBonus = preferOwned && (ownedMap[c.name] || 0) > 0 ? 10 : 0;
      // On regenerate, gently nudge cards from the previous roll down so fresh on-prompt options surface
      const repeatPenalty = variant > 0 && prevSet.has(c.name) ? -14 : 0;
      scoredCore.push({
        card: c,
        ...sc,
        totalScore: sc.score + ownBonus + repeatPenalty + jitter(16),
      });
    });
  }
  scoredCore.sort((a, b) => b.totalScore - a.totalScore);

  track([
    ...scoredCore.map((x) => x.card),
    ...themeRamp,
    ...themeDraw,
    ...themeRem,
    ...stapleRamp,
    ...stapleDraw,
    ...stapleRem,
    ...nonbasicLands,
  ]);

  onProgress?.('Balancing curve, ownership, and mana base…');

  const isCommander = rules.hasCommander;
  const targetMain = rules.mainSize;
  const copyLimit = rules.singleton ? 1 : 4;
  const pickedNames = new Set();
  const deckEntries = [];
  const roleMap = {};
  const reasonMap = {};
  let onPromptCount = 0;
  let nonlandTotal = 0;

  if (commander) {
    pickedNames.add(commander.name);
    deckEntries.push({ name: commander.name, qty: 1, board: 'commander', proxy: false });
    roleMap[commander.name] = 'Commander';
    const cs = scoreCardForPrompt(commander, parsed, 0);
    reasonMap[commander.name] = cs.reason || 'Commander Match';
    onPromptCount += 1;
    nonlandTotal += 1;
  }

  const addEntry = (card, qty, role, defaultReason, isMatch = false) => {
    if (!card?.name || pickedNames.has(card.name)) return 0;
    if (!isColorValid(card, finalColors, parsed.isBudget, parsed.maxUsd)) return 0;
    pickedNames.add(card.name);
    deckEntries.push({ name: card.name, qty, board: 'main', proxy: false });
    roleMap[card.name] = role;
    reasonMap[card.name] = defaultReason;
    if (role !== 'Mana Base') {
      nonlandTotal += qty;
      if (isMatch) onPromptCount += qty;
    }
    return qty;
  };

  const countNow = () => deckEntries.reduce((s, c) => s + c.qty, 0);

    const pickUtility = (themePool, staplePool, targetQty, role, label) => {
    let added = 0;
    const shuffleByVariant = (arr) => {
      if (variant === 0) return arr;
      return [...arr].sort((a, b) => {
        const pa = (prevSet.has(a.name) ? -1 : 0) + rng() * 1.4;
        const pb = (prevSet.has(b.name) ? -1 : 0) + rng() * 1.4;
        return pb - pa;
      });
    };
    // Always prioritize ON-THEME utility first!
    for (const c of shuffleByVariant(themePool)) {
      if (added >= targetQty) break;
      if (pickedNames.has(c.name)) continue;
      const sc = scoreCardForPrompt(c, parsed, 0);
      const q = Math.min(copyLimit, targetQty - added);
      added += addEntry(c, q, role, sc.reason ? `${sc.reason} · ${label}` : `Themed ${label}`, sc.isOnPrompt);
    }
    // Fill any leftover slots with verified otag: staples
    const sortedStaples = preferOwned
      ? [...staplePool].sort((a, b) => ((ownedMap[b.name] || 0) > 0 ? 1 : 0) - ((ownedMap[a.name] || 0) > 0 ? 1 : 0))
      : shuffleByVariant(staplePool);
    for (const c of sortedStaples) {
      if (added >= targetQty) break;
      if (pickedNames.has(c.name)) continue;
      const q = Math.min(copyLimit, targetQty - added);
      added += addEntry(c, q, role, `${label} Staple`, false);
    }
    return added;
  };

  if (isCommander) {
    // Strict Theme puts 44 on-prompt cards first; Balanced uses classic 33/10/10/11 split
    const coreTarget = strictness === 'strict' ? 44 : 33;
    const rampTarget = strictness === 'strict' ? 7 : 10;
    const drawTarget = strictness === 'strict' ? 6 : 10;
    const remTarget = strictness === 'strict' ? 6 : 11;

    // 1. Add highest-scored exact-prompt synergy cards!
    let coreAdded = 0;
    for (const item of scoredCore) {
      if (coreAdded >= coreTarget) break;
      // In strict mode, only pull cards that actually matched the prompt unless pool runs thin
      if (strictness === 'strict' && !item.isOnPrompt && scoredCore.filter((x) => x.isOnPrompt).length >= coreTarget) {
        continue;
      }
      coreAdded += addEntry(
        item.card,
        1,
        'Synergy Core',
        item.reason || 'Synergy Match',
        item.isOnPrompt
      );
    }

    // 2. Add in-theme ramp/draw/removal FIRST, then verified otag staples
    pickUtility(themeRamp, stapleRamp, rampTarget, 'Ramp & Fixing', 'Ramp');
    pickUtility(themeDraw, stapleDraw, drawTarget, 'Card Advantage', 'Draw');
    pickUtility(themeRem, stapleRem, remTarget, 'Interaction', 'Removal');

    // 3. Top off nonlands up to 64 with any remaining high-scoring core matches
    const needNonland = Math.max(0, 64 - countNow());
    if (needNonland > 0) {
      let extra = 0;
      for (const item of scoredCore) {
        if (extra >= needNonland) break;
        extra += addEntry(item.card, 1, 'Synergy Core', item.reason || 'Synergy Match', item.isOnPrompt);
      }
    }

    // 4. Add nonbasic lands (up to 16)
    let landsAdded = 0;
    const landPool = variant > 0
      ? [...nonbasicLands].sort(() => rng() - 0.5)
      : nonbasicLands;
    for (const l of landPool) {
      if (landsAdded >= 16 || countNow() >= targetMain) break;
      landsAdded += addEntry(l, 1, 'Mana Base', 'Fixing Land', false);
    }
  } else {
    // 60-card Modern/Standard blueprint
    const coreTarget = strictness === 'strict' ? 30 : 24;
    let coreAdded = 0;
    for (const item of scoredCore) {
      if (coreAdded >= coreTarget) break;
      const qty = Math.min(item.score >= 40 ? 4 : 3, copyLimit, coreTarget - coreAdded);
      coreAdded += addEntry(item.card, qty, 'Synergy Core', item.reason || 'Synergy Match', item.isOnPrompt);
    }
    pickUtility(themeRem, stapleRem, Math.max(0, 32 - countNow()), 'Interaction', 'Removal');
    pickUtility(themeDraw, stapleDraw, Math.max(0, 36 - countNow()), 'Card Advantage', 'Draw');

    let landsAdded = 0;
    for (const l of nonbasicLands) {
      if (landsAdded >= 10 || countNow() >= targetMain) break;
      const qty = Math.min(2, copyLimit, targetMain - countNow());
      landsAdded += addEntry(l, qty, 'Mana Base', 'Fixing Land', false);
    }
  }

  // Fill exact remaining slots with mana-pip-weighted Basic Lands (or Wastes for colorless!)
  const basicsNeeded = Math.max(0, targetMain - countNow());
  if (basicsNeeded > 0) {
    const pipWeights = { W: 0, U: 0, B: 0, R: 0, G: 0 };
    for (const entry of deckEntries) {
      const card = discoveredMap.get(entry.name);
      if (!card) continue;
      const pipMatches = String(card.manaCost || '').match(/\{([WUBRG])(?:\}|\/)/gi) || [];
      if (pipMatches.length > 0) {
        for (const pm of pipMatches) {
          const sym = pm.replace(/[{}]/g, '').charAt(0).toUpperCase();
          if (pipWeights[sym] !== undefined) pipWeights[sym] += entry.qty;
        }
      } else {
        for (const c of card.colors || []) {
          if (pipWeights[c] !== undefined) pipWeights[c] += entry.qty;
        }
      }
    }
    const activeCols = finalColors.filter((c) => BASIC_BY_COLOR[c]);
    if (activeCols.length === 0) {
      deckEntries.push({ name: 'Wastes', qty: basicsNeeded, board: 'main', proxy: false });
      roleMap.Wastes = 'Mana Base';
      reasonMap.Wastes = 'Basic Land';
    } else {
      const totalW = activeCols.reduce((s, c) => s + (pipWeights[c] || 1), 0) || activeCols.length;
      let assigned = 0;
      activeCols.forEach((col, i) => {
        const share =
          i === activeCols.length - 1
            ? basicsNeeded - assigned
            : Math.max(1, Math.round(((pipWeights[col] || 1) / totalW) * basicsNeeded));
        const finalShare = Math.max(0, Math.min(share, basicsNeeded - assigned));
        if (finalShare > 0) {
          const landName = BASIC_BY_COLOR[col];
          deckEntries.push({ name: landName, qty: finalShare, board: 'main', proxy: false });
          roleMap[landName] = 'Mana Base';
          reasonMap[landName] = 'Basic Land';
          assigned += finalShare;
        }
      });
    }
  }

  const totalCards = deckEntries.reduce((s, c) => s + c.qty, 0);
  const ownedCards = deckEntries.reduce((s, c) => s + Math.min(ownedMap[c.name] || 0, c.qty), 0);
  const relevancePct = nonlandTotal > 0 ? Math.round((onPromptCount / nonlandTotal) * 100) : 0;

  return {
    id: `brew-${Date.now()}`,
    name: parsed.suggestedName,
    subtitle: [
      parsed.tribe?.label,
      ...parsed.themes.slice(0, 2).map((t) => t.label),
      parsed.isBudget ? 'Budget' : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'Prompt-matched synergy deck',
    format,
    commander: commander?.name || null,
    coverCard: commander?.name || deckEntries[0]?.name || null,
    colors: finalColors,
    cards: deckEntries,
    roleMap,
    reasonMap,
    relevancePct,
    variant,
    commanderOptions: cmdrOptions,
    discoveredCards: [...discoveredMap.values()],
    parsed,
    totalCards,
    ownedCards,
    isLiveScryfall: discoveredMap.size > 0,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}
